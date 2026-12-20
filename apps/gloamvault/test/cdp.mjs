// Minimal Chrome DevTools Protocol driver for Gloamvault's smoke test.
// Zero dependencies: Node 22 ships a global WebSocket, and Chrome is driven
// over its DevTools protocol (launched with --remote-debugging-port).

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import path from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const CHROME_PATH =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// ---------------------------------------------------------------------------
// Static file server (python3 http.server, same command as the README)
// ---------------------------------------------------------------------------

async function freePort() {
  const srv = net.createServer();
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

export async function startServer(distDir, { log = () => {} } = {}) {
  const port = await freePort();
  const proc = spawn(
    "python3",
    [
      "-m",
      "http.server",
      String(port),
      "--directory",
      distDir,
      "--bind",
      "127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) break;
    try {
      const res = await fetch(`${base}/gloamvault/index.html`);
      if (res.ok) {
        log(`static server: ${base} (python3 -m http.server ${port} --directory ${distDir})`);
        return { proc, port, base };
      }
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  proc.kill("SIGKILL");
  throw new Error(`static server failed to start for ${distDir}`);
}

// ---------------------------------------------------------------------------
// Chrome + DevTools connection
// ---------------------------------------------------------------------------

export async function launchChrome({ profileDir, headless = true, log = () => {} }) {
  rmSync(profileDir, { recursive: true, force: true });
  mkdirSync(profileDir, { recursive: true });

  const args = [
    headless ? "--headless=new" : "--start-maximized",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-extensions",
    "--disable-sync",
    "--mute-audio",
    "--hide-scrollbars",
    "--window-size=1280,800",
    "about:blank",
  ];
  if (process.env.CHROME_FLAGS) args.unshift(...process.env.CHROME_FLAGS.split(" "));

  const proc = spawn(CHROME_PATH, args, { stdio: "ignore" });
  const portFile = path.join(profileDir, "DevToolsActivePort");

  let raw = "";
  for (let i = 0; i < 200; i++) {
    if (proc.exitCode !== null) {
      throw new Error(`Chrome exited early with code ${proc.exitCode}`);
    }
    if (existsSync(portFile)) {
      raw = readFileSync(portFile, "utf8");
      if (raw.trim()) break;
    }
    await sleep(50);
  }
  if (!raw.trim()) {
    proc.kill("SIGKILL");
    throw new Error(`Chrome did not open a DevTools port (looked in ${portFile})`);
  }
  const port = Number(raw.split("\n")[0]);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === "page");
  if (!page) {
    proc.kill("SIGKILL");
    throw new Error("Chrome has no page target to drive");
  }
  log(`chrome: ${headless ? "headless" : "headed"} on port ${port}`);
  return { proc, port, wsUrl: page.webSocketDebuggerUrl };
}

export async function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener(
      "error",
      () => reject(new Error(`could not connect to ${wsUrl}`)),
      { once: true },
    );
  });
  return new CDP(ws);
}

export class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.errors = [];
    this.consoleLog = [];
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else entry.resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method)?.delete(fn);
  }

  waitFor(method, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`timed out waiting for ${method}`));
      }, timeout);
      const off = this.on(method, (params) => {
        clearTimeout(timer);
        off();
        resolve(params);
      });
    });
  }

  async enable() {
    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Log.enable");

    this.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
      const text =
        exceptionDetails.exception?.description ??
        exceptionDetails.text ??
        "uncaught exception";
      this.errors.push(`page error: ${text}`);
    });
    this.on("Runtime.consoleAPICalled", (event) => {
      const text = event.args
        .map((a) => a.value ?? a.description ?? a.unserializableValue ?? a.type)
        .join(" ");
      this.consoleLog.push(`[console.${event.type}] ${text}`);
      if (event.type === "error") this.errors.push(`console error: ${text}`);
      if (event.type === "assert") this.errors.push(`console assert: ${text}`);
    });
    this.on("Log.entryAdded", ({ entry }) => {
      this.consoleLog.push(`[log.${entry.level}] ${entry.text}`);
      if (entry.level === "error") this.errors.push(`log error: ${entry.text}`);
    });
  }

  async navigate(url, timeout = 30000) {
    const loaded = this.waitFor("Page.loadEventFired", timeout);
    const res = await this.send("Page.navigate", { url });
    if (res.errorText) throw new Error(`navigation failed: ${res.errorText}`);
    await loaded;
  }

  async reload() {
    const loaded = this.waitFor("Page.loadEventFired", 30000);
    await this.send("Page.reload");
    await loaded;
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (res.exceptionDetails) {
      const ex = res.exceptionDetails;
      throw new Error(
        `page evaluate failed: ${ex.exception?.description ?? ex.text}\n  ${expression.slice(0, 400)}`,
      );
    }
    return res.result.value;
  }

  // Poll a page expression until it returns truthy, or time out.
  async waitUntil(expression, { timeout = 15000, interval = 100, label = expression } = {}) {
    const deadline = Date.now() + timeout;
    let last;
    while (Date.now() < deadline) {
      last = await this.evaluate(expression);
      if (last) return last;
      await sleep(interval);
    }
    throw new Error(`timed out after ${timeout}ms waiting for: ${label} (last: ${JSON.stringify(last)})`);
  }

  async click(selector) {
    const box = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    if (!box) throw new Error(`click: ${selector} not found or not visible`);
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: box.x,
      y: box.y,
      button: "left",
      clickCount: 1,
    });
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: box.x,
      y: box.y,
      button: "left",
      clickCount: 1,
    });
    await sleep(60);
  }

  keyEvent(type, { key, code, vk, text }) {
    return this.send("Input.dispatchKeyEvent", {
      type,
      key,
      code,
      windowsVirtualKeyCode: vk,
      nativeVirtualKeyCode: vk,
      ...(text ? { text } : {}),
    });
  }

  async keyDown(name) {
    await this.keyEvent("keyDown", KEY_DEFS[name]);
  }

  async keyUp(name) {
    await this.keyEvent("keyUp", KEY_DEFS[name]);
  }

  async press(name, hold = 60) {
    await this.keyDown(name);
    await sleep(hold);
    await this.keyUp(name);
    await sleep(60);
  }

  async screenshot(file) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    const { writeFileSync, mkdirSync } = await import("node:fs");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(data, "base64"));
    return file;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* already closed */
    }
  }
}

const KEY_DEFS = {
  Escape: { key: "Escape", code: "Escape", vk: 27 },
  KeyP: { key: "p", code: "KeyP", vk: 80, text: "p" },
  KeyW: { key: "w", code: "KeyW", vk: 87, text: "w" },
  KeyA: { key: "a", code: "KeyA", vk: 65, text: "a" },
  KeyS: { key: "s", code: "KeyS", vk: 83, text: "s" },
  KeyD: { key: "d", code: "KeyD", vk: 68, text: "d" },
  KeyE: { key: "e", code: "KeyE", vk: 69, text: "e" },
  Space: { key: " ", code: "Space", vk: 32, text: " " },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", vk: 38 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", vk: 40 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
};
