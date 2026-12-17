# ruivo-apps

Small static browser apps served at **https://apps.ruivo.dev**.

Pure HTML/CSS/JS — no dependencies, no backend, no secrets.

## Structure

```
portal/              home page at / (built and served from dist/)
apps/<slug>/         a self-contained app, served at /<slug>/
scripts/build.sh     copies portal/ + apps/*/ into dist/
.github/workflows/   GitHub Actions workflow that deploys dist/ to GitHub Pages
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
3. Commit and push. GitHub Actions rebuilds and deploys `dist/` automatically.

Use relative asset paths (`styles.css`, not `/styles.css`) inside each app so
they resolve under `/<slug>/`.

## Deployment

- **Host:** GitHub Pages via `.github/workflows/pages.yml`.
- **Source:** every push to `main` runs `bash scripts/build.sh` and deploys
  `dist/` using GitHub's built-in `GITHUB_TOKEN` — no stored secrets.
- **Custom domain:** `apps.ruivo.dev` via repository Pages settings.
- **DNS:** Cloudflare zone `ruivo.dev`, record `apps` CNAME → `ruivo-dev.github.io`
  (DNS-only / grey cloud).

Runtime secrets for future APIs will live on the host running them, never in
this repo or in GitHub Actions.
