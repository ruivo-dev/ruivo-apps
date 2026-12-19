# Vendored fonts

Self-hosted Latin subsets, served from this folder so the app makes no
external requests. Each family is licensed under the SIL Open Font License
1.1; the licence text ships next to the files as `OFL-*.txt`.

| File | Family | Use |
|---|---|---|
| `instrument-serif-400.woff2`, `instrument-serif-400-italic.woff2` | Instrument Serif | titles, headings, relic names |
| `instrument-sans.woff2` (variable 400-700) | Instrument Sans | body copy and controls |
| `jetbrains-mono.woff2` (variable 400-700) | JetBrains Mono | HUD micro-labels and numbers |
| `silkscreen-400.woff2`, `silkscreen-700.woff2` | Silkscreen | tiny in-game labels and keycaps |

Source: Google Fonts (`fonts.google.com`), subset to Latin at build time.
