# airside

A flight radar, flight status tracker, fare scout and passenger companion that runs entirely in your browser. There's no backend: optional API keys are saved in your browser's local storage, and every tab works out of the box in **Demo Mode** with realistic data.

**Live app:** https://m4roon3d.github.io/airside/

| Tab | What it does |
| --- | --- |
| **Radar** | 3D globe (globe.gl) with great-circle arcs, or a 2D dark tactical map (d3-geo on canvas). Aircraft for the visible area, a telemetry card (callsign, altitude, ground speed, heading, vertical rate) and a jump to Status. Manual refresh or 30-second polling. |
| **Status** | Search a flight number (`AI 505`, `6E 2134`, `BA 118`) and date for terminals, gates and scheduled versus estimated times. The **AI Delay Copilot** works out which passenger-rights rules apply (DGCA India, EU261, UK261, US DOT) and drafts a claim email, with Gemini or offline. Lookups are cached for 10 minutes. |
| **Airports** | Live departures and arrivals boards for any airport (BLR by default): scheduled and new times, terminal, gate or belt, and status. A delay meter (on-time share, average delay, cancellations) and the weather right now (Open-Meteo; the Android app also shows the airport's METAR from aviationweather.gov, which doesn't answer web pages). Tap a flight to open it in Status. |
| **Fare Scout** | One natural-language box (*"BLR to Tokyo in October, max 1 stop, under ₹65,000, no overnight layovers"*). Parsed by Gemini or a local parser, then live fares (SerpApi) or estimated trade-offs, with one-click Google Flights and Skyscanner links and a door-to-door time calculator. |
| **Seat Planner** | 100% offline. Great-circle path, a window-seat sun advisor (left A or right F, for the sunrise or sunset or to avoid glare) from solar azimuth along the route, and a flight timer with origin and destination clocks. 105 built-in airports. |

### Also new in 1.1

- **Flight alerts:** tap *Follow* on any flight in Status for notifications on delays, gate and terminal changes, boarding (a reminder at the usual boarding time), take-off and landing with the bag belt. Checks are spread out to save lookups: every 12 h until a day out, every 3 h on the day, every 30 min in the last hours, every 15 min around boarding, then stop after landing. Followed flights stop checking on their own once the monthly lookup budget in Settings (150 by default) is used.
- **Where's my plane:** in Status, airside finds the aircraft due to fly your flight, the leg it's flying first (AeroDataBox, by registration) and where it is now (ADSB.lol, no key; in the Android app only, since ADSB.lol doesn't answer web pages), and works out how late your flight is likely to be after the turnaround, often before the airline says so.
- **What's overhead:** on the radar, tap *What's overhead?*, share your location once, and airside draws your sky (the centre is straight up) with the aircraft within 90 km. On a phone with a compass it names the plane you're pointing at. Location is asked for only when you open it, and isn't stored.
- **Fare drop alerts:** in Fare Scout, *Watch for price drops* checks the route daily (or every 2 days, or weekly) and tells you when the cheapest fare falls by 4% or more, or under your budget. A meter shows SerpApi searches used this month; automatic checks stop at 200 to keep 50 for your own searches. Fare Scout keeps each live answer for 6 hours, so reopening the tab doesn't spend a search.
- **Alerts panel:** the bell in the header lists followed flights, fare watches, this month's allowance and recent alerts, with a test button.

Alerts on the website arrive while airside is open in a tab (browser notifications, if you allow them). The Android app also checks in the background about every 15 minutes (Android sets the exact timing), using the [Capacitor Background Runner](https://capacitorjs.com/docs/apis/background-runner); `scripts/build-runner.mjs` builds its script from `src/lib/watchcore.js` and `src/runner/glue.js`. Every new feature works in Demo Mode: demo follows and watches play out a short sequence of alerts every couple of minutes.

## Run it locally

Needs Node 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # parser, sun maths, rules and callsign tests
npm run build      # production build in dist/
npm run preview    # serve the build at http://localhost:4173
```

## Deploy

**GitHub Pages:** pushing to `main` runs `.github/workflows/pages.yml`, which tests, builds and publishes `dist/`. In the repo, set Settings → Pages → Source to **GitHub Actions** once. The build uses relative paths (`base: './'`), so it works from any sub-path.

**Vercel:** import the repo, pick the **Vite** preset (build `npm run build`, output `dist`). No environment variables are needed.

## Android app

`.github/workflows/android.yml` wraps the same build in a [Capacitor](https://capacitorjs.com/) Android app on every push to `main` and publishes `airside.apk` as a GitHub release (Releases → latest). Each build installs over the previous one.

The app does more than the website: Capacitor sends requests through the phone's own network stack, so **SerpApi works without a proxy**, OpenSky sign-in works, and **AviationStack's free (http) plan works** (cleartext is allowed for that one host only).

Build it yourself (Node 24, JDK 21, Android SDK):

```bash
npm install && npm run build
npx cap sync android
cd android && ./gradlew :app:assembleRelease   # or open the android/ folder in Android Studio
```

Signing: by default the workflow keeps a signing key in the Actions cache. GitHub drops caches unused for 7 days, after which the next build would need a fresh install. To pin the key, add the repo secrets `ANDROID_KEYSTORE_BASE64` (a base64 `.jks` with alias `airside`) and `ANDROID_KEYSTORE_PASSWORD`.

## API keys (all optional)

Open the gear icon → **Settings · API keys**. Each section has a **How to get this key** guide with the free plan's limits. Keys are kept in `localStorage` and only sent to the service they belong to.

| Feature | Service | Works from the browser? | Without it |
| --- | --- | --- | --- |
| Live positions | [OpenSky Network](https://opensky-network.org/) (anonymous, or OAuth2 client ID and secret) | **Android app only** for now: OpenSky only allows its own website to read its data from a browser (checked Dec 2026), and its OAuth server refuses browsers too. Anonymous access is 400 credits a day. | Falls back to ADSB.lol, then demo traffic |
| Live positions | [ADSB.lol](https://api.adsb.lol/docs) (no key) | **Android app only**: ADSB.lol doesn't send CORS headers, so browsers block it (checked Dec 2026). Searches up to 250 nm around the map centre | Demo traffic |
| Flight status | [AeroDataBox on RapidAPI](https://rapidapi.com/aedbx-aedbx/api/aerodatabox) | Yes, over https with your RapidAPI key | Demo flights |
| Flight status | [AviationStack](https://aviationstack.com/) | **Free plan is http-only**, which browsers block on https sites like GitHub Pages. Needs a paid plan. | Demo flights |
| Live fares | [SerpApi](https://serpapi.com/) Google Flights engine | **No**: SerpApi doesn't send CORS headers. Deploy `proxy/serpapi-worker.js` (a 20-line Cloudflare Worker) and paste its URL as the Proxy URL, e.g. `https://airside-proxy.you.workers.dev/?url={url}` | Estimates plus Google Flights and Skyscanner links |
| Weather | [Open-Meteo](https://open-meteo.com/) (no key) and [aviationweather.gov](https://aviationweather.gov/data/api/) METARs | Direct calls | Demo weather |
| AI copilot | [Gemini API](https://aistudio.google.com/apikey) | Yes. Default model `gemini-flash-latest`, editable | Local parser and rule-based email templates |

Never commit keys: airside has none in its code, and you shouldn't add any.

## Demo Mode

Each tab falls back on its own: the radar simulates about 600 flights worldwide (dense over India) moving along great circles, Status has hand-made flights that show each rule set (`AI 505` DGCA delay, `BA 118` UK261, `LH 754` EU261, `AI 101` DGCA and US DOT, `QP 1123` cancellation) and generates plausible ones for any other flight number, and Fare Scout estimates fares from distance, season and typical hub routings. The header badge says **DEMO MODE**, **ESTIMATES**, **LIVE** or **OFFLINE MATH** for the tab you're on.

## Accuracy notes

- The compensation rules are summaries to help draft a claim, not legal advice. Airlines don't owe EU261 or UK261 compensation for extraordinary circumstances, and DGCA has no cash payout for delays.
- Fare estimates aren't prices. Use the deep links or live fares before booking.
- Flight times in the Seat Planner are estimated from distance (editable). The sun maths uses the NOAA solar position algorithm along the great-circle path.

## Project layout

```
src/
  App.jsx                 shell, tabs, header badge, settings drawer
  tabs/                   RadarTab, StatusTab, FareTab, SeatTab
  components/             WorldMap2D (canvas + d3-geo), Globe3D (globe.gl), SettingsDrawer, ui
  lib/
    airports.js           105 airports with lat/lon/IATA/ICAO/time zone
    airlines.js           IATA/ICAO codes, callsign → flight number
    radar.js              OpenSky, ADSB.lol, demo traffic, dead reckoning
    status.js             AeroDataBox, AviationStack, demo flights, 10-minute cache
    rules.js              DGCA / EU261 / UK261 / US DOT assessment and email draft
    fares.js              natural-language parser, estimates, deep links, SerpApi
    sunplan.js, geo.js    great-circle and solar maths
    gemini.js, storage.js BYOK Gemini calls, localStorage settings and cache
public/sw.js              offline cache for the app shell
proxy/serpapi-worker.js   optional CORS proxy for SerpApi
```

Map outlines come from [Natural Earth](https://www.naturalearthdata.com/) via `world-atlas`; no map tiles are loaded.
