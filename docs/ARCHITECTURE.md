# COURTS app structure (rewrite, Dec 2026)

Static, no build step. Open `index.html`. Spec: `docs/PRD.md`.

- `index.html` – shell (header, map + sheet, tab bar).
- `src/config.js` – owner config (publishable keys only; demo camera venues).
- `src/data/venues.js` – venue list (real venues only; OpenStreetMap import comes next).
- `src/data/demo-frames.js` – recorded Roboflow detections for the demo video check-in.
- `src/js/core.js` – helpers, status model (gradient), state, toast/modal, icons.
- `src/js/sources.js` – where a venue's level comes from: shared check-ins (Supabase), else labelled demo camera, else none.
- `src/js/map.js` – Leaflet map, pins, filters, bottom sheet.
- `src/js/views.js` – list, court page, forecast, alerts, profile, navigation.
- `src/js/checkin.js` – manual check-in and Roboflow 360° video count.
- `src/js/app.js` – events and boot.
- `showcase.html` – every screen side by side (uses `?demo=` links).

Old code (v1 backend, 2.0 prototype) is in git history; the v1 backend files at the repo root are untouched.
