# Blandified

Those greedy mobile apps were pissing me off, so I made this.

**Blandified** is one minimalist, 100% offline-first iOS Progressive Web App (PWA) that holds a collection of learning games. Zero ads, zero paywalls, zero "Rate App" popups, zero external CDN dependencies.

- **Live iPhone PWA:** https://sscoob.github.io/Blandified/
- **Install on iPhone:** Open the link in Safari → Share → **Add to Home Screen**

## Games

### Atlas: world flags and geography
- 195 sovereign countries + 35 optional territories with crisp local SVG flags (`flag-icons`) and 50m vector maps (`world-atlas` + `d3-geo`).
- 10 modes per pack (Level 1–3, 6 continents, All Flags, Weak Spots): 4 Countries, 4 Flags, Six Choices, 1-minute blitzes, Map Identify, Locate on Map, Capitals, swipeable Flashcards and a searchable Reference Atlas.

### Chemical Elements
- All 118 elements with symbol, atomic number, IUPAC standard atomic weight, category, period, group and state at room temperature.
- Modes: 4 Names, 4 Symbols, Six, 1-minute Names and Symbols, Atomic Numbers, Numbers to Elements, **Locate on the Periodic Table**, Flashcards and an interactive Periodic Table.

### Famous Monuments
- 70+ landmarks from every continent with real photos, country, location, build date and a short fact.
- Modes: 4 Names, 4 Photos, Six, Which Country?, 1 Minute, Flashcards and a searchable Gallery.

### Car Logos
- 58 car, truck and motorcycle brands with country of origin, founding year and parent company.
- Modes: 4 Brands, 4 Logos, Six, Country of Origin, 1 Minute, Flashcards and a searchable brand list.

Every game has Weak Spots (missed items are drilled first), mastery tracking, stars and best scores. Pause any round (auto-pauses when switching apps), drill missed items without affecting pack records, browse references with search and Previous/Next paging, start a fresh round in your last mode from the home screen, or share your score after a quiz.

## Offline and progress
A Workbox service worker precaches the whole app, every flag, monument photo and logo. Progress lives in IndexedDB with JSON export/import and optional private GitHub Gist backup.

## Credits
- Monument photos: Wikimedia Commons contributors under free licenses (author and license listed in the Gallery and in `src/data/monument-credits.json`).
- Brand logos: [Simple Icons](https://simpleicons.org) (CC0). Trademarks belong to their owners and are shown only to identify each brand.
- Flags: [flag-icons](https://github.com/lipis/flag-icons) (MIT). Maps: [world-atlas](https://github.com/topojson/world-atlas) (Natural Earth, public domain).

## Development

```bash
npm install
npm run dev
npm test
npm run build
npm run verify
npm run smoke
```

`node scripts/fetch-monuments.mjs` re-downloads monument photos and credits (only needed when adding monuments).
