# ruivo-apps

Small static browser apps served at **https://apps.ruivo.dev**.

Pure HTML/CSS/JS — no dependencies, no backend, no secrets.

## Structure

```
portal/              home page at / (built and served from dist/)
apps/<slug>/         a self-contained app, served at /<slug>/
scripts/build.sh     copies portal/ + apps/*/ into dist/
```

Every app is a folder under `apps/` with its own `index.html` and assets, using
relative paths so it works at `/<slug>/`.

## Local preview

```sh
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080
```

## Add a new app

1. Create `apps/<slug>/index.html` (plus any CSS/JS assets).
2. Add a card in `portal/index.html` linking to `/<slug>/`.
3. Commit and push. Cloudflare Pages rebuilds `dist/` automatically.

Use relative asset paths (`styles.css`, not `/styles.css`) inside each app so
they resolve under `/<slug>/`.

## One-time Cloudflare Pages setup

1. Create an empty GitHub repo, e.g. `ruivo-dev/ruivo-apps`.
2. Push this repo to it.
3. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** →
   **Connect to Git** → authorize GitHub → select the repo.
4. Build settings:
   - Build command: `bash scripts/build.sh`
   - Build output directory: `dist`
5. After the first deploy: **Custom domains** → add `apps.ruivo.dev`.
   - If Cloudflare does not create the DNS record automatically, add:
     `CNAME`, name `apps`, target `ruivo-apps.pages.dev`, proxied.

No Cloudflare API token or application secrets are stored in this repo. Runtime
secrets for future APIs will live on the host running them, never here.
