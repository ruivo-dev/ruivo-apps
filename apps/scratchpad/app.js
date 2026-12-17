(() => {
  const STORAGE_KEY = "ruivo.scratchpad";
  const note = document.getElementById("note");
  const saveState = document.getElementById("save-state");
  const counts = document.getElementById("counts");
  const copyBtn = document.getElementById("copy-btn");
  const downloadBtn = document.getElementById("download-btn");
  const clearBtn = document.getElementById("clear-btn");

  let saveTimer = null;

  function updateCounts() {
    const text = note.value;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    counts.textContent = `${words} word${words === 1 ? "" : "s"} · ${text.length} character${text.length === 1 ? "" : "s"}`;
  }

  function setState(label, saved) {
    saveState.textContent = label;
    saveState.classList.toggle("saved", Boolean(saved));
  }

  function saveNow() {
    clearTimeout(saveTimer);
    try {
      if (note.value) {
        localStorage.setItem(STORAGE_KEY, note.value);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
      setState("Saved", true);
    } catch {
      setState("Storage unavailable", false);
    }
  }

  function scheduleSave() {
    setState("Saving…", false);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }

  function load() {
    try {
      note.value = localStorage.getItem(STORAGE_KEY) || "";
      setState(note.value ? "Saved" : "Ready", Boolean(note.value));
    } catch {
      setState("Storage unavailable", false);
    }
    updateCounts();
  }

  async function copyText() {
    if (!note.value) return;
    try {
      await navigator.clipboard.writeText(note.value);
      setState("Copied", true);
    } catch {
      note.select();
      try {
        document.execCommand("copy");
        setState("Copied", true);
      } catch {
        setState("Copy failed", false);
      }
    }
    setTimeout(() => setState(note.value ? "Saved" : "Ready", Boolean(note.value)), 1400);
  }

  function downloadText() {
    const blob = new Blob([note.value], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `scratchpad-${stamp}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function clearNote() {
    if (!note.value) return;
    if (!window.confirm("Clear the scratchpad? This can't be undone.")) return;
    note.value = "";
    updateCounts();
    saveNow();
    note.focus();
  }

  note.addEventListener("input", () => {
    updateCounts();
    scheduleSave();
  });

  note.addEventListener("blur", () => {
    if (saveTimer) saveNow();
  });

  window.addEventListener("beforeunload", () => {
    if (saveTimer) saveNow();
  });

  copyBtn.addEventListener("click", copyText);
  downloadBtn.addEventListener("click", downloadText);
  clearBtn.addEventListener("click", clearNote);

  load();
})();
