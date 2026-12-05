# Blandified — Atlas

Those greedy mobile apps were pissing me off, so I made this.

**Atlas** is a minimalist, 100% offline-first iOS Progressive Web App (PWA) for mastering all **195 world country flags, capitals, and geography** (plus 35 optional territories). Zero ads, zero paywalls, zero "Rate App" popups, zero external CDN dependencies.

- **Live iPhone PWA:** https://sscoob.github.io/Blandified/
- **Install on iPhone:** Open the link in Safari → Share → **Add to Home Screen**

## Features

- **195 Sovereign Countries + 35 Optional Territories** bundled locally with crisp 4:3 SVG flags (`flag-icons`) and 50m vector map geometry (`world-atlas` + `d3-geo`).
- **10 Mastery Modes per Pack** (Level 1–3, all 6 Continents, All Flags, Weak Spots):
  - 4 Countries, 4 Flags, Six Choices
  - 1 Min: Countries & 1 Min: Flags speed blitzes
  - Map Identify & pinch-zoomable Locate on Map (with tappable circular markers for microstates and small islands)
  - Capitals Quiz (Country ↔ Capital)
  - Swipeable Flashcards (Flag or Map front)
  - Searchable Reference Atlas with regional map sheets
- **Offline & Persistent:** Workbox service worker precaches the entire app, all 230 flag SVGs, and map TopoJSON. Progress persists in IndexedDB with JSON export/import and optional Private GitHub Gist backup.

## Development

```bash
npm install
npm run dev
npm run build
npm run verify
```
