# COURTS — PRD (working draft v0.3)

Owner: Pac (Pierre-Alban Catogni) + Claude, building together. Earlier team PRD (Cade Jackman, Emeline Emerson, Pac) is superseded by this doc.
Prototype: https://pac-99.github.io/COURTS/ · All-screens view: https://pac-99.github.io/COURTS/showcase.html · Repo: https://github.com/pac-99/courts (GitHub Pages from `main`)
Backend: Supabase project "courts" (us-west-1), table `checkins`, row-level security on.

## 1. Purpose
Answer one question in under five seconds: **"Is there a pickleball court free near me right now?"**
Goal of this phase: the best possible working prototype, not a class deliverable. Pickleball only.

## 2. Users
1. **Casual players** deciding where to go now. Need: open or busy, expected wait, nearest alternative.
2. **Regulars and clubs** planning sessions. Need: busy hours by day, forecast, alerts when a court frees up.

Not in scope now: court operators/admin tools, other sports.

## 3. Geography and venue data
As many US cities as possible, priority California and Utah. No invented venues.
Decision: venue list comes from **OpenStreetMap** (`sport=pickleball`, free, no key). Pulling it needs network access to `overpass-api.de` from the build session (Pac is enabling it; not working yet). Until imported, the demo holds only 2 San Francisco venues.

## 4. Where court status comes from, and how it is shown
**Venue status uses a green-to-red gradient:** Open (green), Busy (amber), Full (red), No data (grey). Check-in levels are 5 steps on the same gradient (Empty, Light, Moderate, Busy, Full).
**Per-court tiles on the court page are binary:** each court is Open (green) or Busy (red). Red/green-only applies to those tiles, not to the rest of the app.

| Court type | Source | How |
|---|---|---|
| Has a camera | Computer vision (Roboflow) | Count players in the frame, divide by courts × 4 to get occupancy. |
| No camera | Player check-ins (shared) | Player sets the level manually, or uploads a 360° video that Roboflow counts. |

Camera status for now: no real camera sites yet. The camera owner will provide the feed once a site exists. Until then the camera path is demo and must be labelled "demo".

Rules:
- Cameras exist only to give a live busy level. No video, player boxes or movement infographic shown to users.
- Every status shows its source and age. Anything not live is labelled.
- Never show demo numbers without a label.

## 5. Core features
- **Map + list:** gradient pins, bottom sheet, search, Any/Open/Busy/Full filter, Saved and Nearby.
- **Court page:** big status, per-court tiles, "Courts free N/M", busy hours, forecast, amenities, directions.
- **Check-in:** manual level, or Roboflow 360° video count. Points.
- **Alerts:** notify when a saved court goes from Busy or Full to Open.
- **You:** stats, weekly chart, trophies.
- Design: Apple × Strava, white and blue, phone layout everywhere.

## 6. Principles
- Simple and minimalist.
- No credentials visible to players. Roboflow secret key stays server-side; only publishable keys in the browser.
- Honest labelling of demo vs live data.
- No horizontal scroll.

## 7. Current state (honest)
Live:
- Shared check-ins: every check-in is saved to Supabase and read back by everyone (refresh every 20 s, last 48 h). Anonymous, no sign-in. Anonymous insert and read verified in the database; browser flow verified with the network mocked, not yet with a real submission.
- Seeded fake community reports are switched off, so courts with no check-ins show "No reports yet".
Not real yet:
- Vision AI numbers come from 2 recorded demo frames, not a camera.
- Roboflow check-in runs in demo mode until a publishable `rf_` key is set in `v2-config.js`; a live browser call is untested.
- Only 2 venues (San Francisco) until the OSM import.
- Anyone can insert check-ins (no anti-spam yet).
- Weather and map tiles unverified from the build sandbox.
Known bugs: court page scroll can cut off the first court tile under the sheet's top edge.

## 8. Open questions
1. OSM import: all of California and Utah first? Dedupe, and drop entries with no name.
2. Anti-spam for fake check-ins (rate limit per device, location verification).
3. Alerts: real push notifications or in-app only?
4. Roboflow: production model and who holds the secret key (needs a server-side proxy).
5. Success metric (e.g. status correct vs reality at N courts).

## 9. Next steps
1. Import real California and Utah venues from OpenStreetMap.
2. Label demo data on Vision AI; fix the court-page cut-off.
3. Add the Roboflow key and test a real video count.
4. Basic anti-spam on check-ins.
