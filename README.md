# HealthTracker · Build 3

A shared family health tracker. Log health events for each family member; the outdoor weather (and indoor air from Home Assistant) is saved with every event, and you can look for patterns with AI.

- Scope: [SCOPE.md](SCOPE.md) (Build 3)
- Mockups: https://claude.ai/artifact/JPTZy1XoMmchpxVdrSVduL
- Stack: installable web app (PWA, no build step) + Firebase (Auth, Firestore, Hosting, Cloud Functions)

## Two modes

| | Demo mode | Cloud mode |
|---|---|---|
| When | `js/config.js` has no `apiKey` | Firebase config pasted into `js/config.js` |
| Data lives | This device only (IndexedDB) | Firestore, with an offline copy on each phone |
| Sharing | No | Everyone in the family, live |
| Backups | Manual download only | Live cloud copy + nightly server backup (optional) |

The app's offline cache (service worker) holds **only the app's own files**, never your records, so clearing or updating it can't erase data.

## Try it locally

```bash
cd healthtracker
python3 -m http.server 8080
# open http://localhost:8080 — runs in demo mode
```

## Set up the cloud (about 20 minutes)

1. **Create a Firebase project** at https://console.firebase.google.com (Google Analytics not needed).
2. **Add a web app:** Project settings → Your apps → `</>` Web. Copy the `firebaseConfig` values into `js/config.js`.
3. **Turn on Google sign-in:** Build → Authentication → Get started → Sign-in method → Google → Enable.
4. **Create the database:** Build → Firestore Database → Create database → *Production mode*. Location `northamerica-northeast1` (Montréal) keeps the data in Canada.
5. **Deploy the app and the security rules:**
   ```bash
   npm install -g firebase-tools
   firebase login
   cp .firebaserc.example .firebaserc     # then put your project id in it
   firebase deploy --only firestore:rules,hosting
   ```
   The app is now at `https://<project-id>.web.app`.
6. **Install it on each phone:** open that address.
   - Android (Chrome): ⋮ menu → *Install app*.
   - iPhone (Safari): Share → *Add to Home Screen*.

   Sign in with Google → *Create family* (first person) → add family members and home. Everyone else signs in and chooses *Join family* with the invite code from Settings.

### Nightly server backup (optional)

Needs the Firebase **Blaze** (pay-as-you-go) plan because it uses Cloud Functions and Cloud Storage. At family scale this normally stays within the free allowances; Google bills in USD.

```bash
# Build → Storage → Get started (same region as Firestore)
cd functions && npm install && cd ..
firebase deploy --only functions
```

Every night at 3:00 AM Toronto time, each family is written to `gs://<bucket>/backups/<familyId>/<date>.json`, read back to check it, and recorded in the app. It keeps 30 daily copies plus the 1st of each month for 12 months. You can also download your own copy any time from **Settings → Backup & import**.

> Why Cloud Storage and not Google Drive? A server job can't write into a personal Google Drive folder without someone's sign-in, so the server copy goes to Cloud Storage and your manual downloads can be saved to Drive.

## Home Assistant (indoor air)

Settings → Home Assistant. The URL and token are stored **on that phone only**.

1. In Home Assistant: your profile → Security → *Long-lived access tokens* → Create.
2. Home Assistant must be reachable over **HTTPS** from the phone (e.g. Nabu Casa or your reverse proxy). An `https://` app can't call an `http://` address.
3. Allow the app's address in `configuration.yaml`, then restart Home Assistant:
   ```yaml
   http:
     cors_allowed_origins:
       - https://<project-id>.web.app
   ```
4. Enter the entity ids for temperature, humidity, CO₂ and PM2.5 (any can be left blank) → *Save & test*.

## Weather data

Outdoor weather, air quality and pollen come from [Open-Meteo](https://open-meteo.com) (free, no key). Each event saves a snapshot of the conditions for its place and time; back-dated and imported events get historical weather.

## Build plan status

| Step | Status |
|---|---|
| 1. Setup: PWA, sign-in, family + invite, security rules | ✅ Done (per-person visibility comes later) |
| 2. Events: add/edit/delete, illnesses, quick log, voice, offline + sync status | ✅ Done |
| 3. Conditions: outdoor weather + HA indoor attached to events | ✅ Done in the app · ⏳ hourly server logging later |
| 4. Calendar (month/year, severity shading) and weather log | ✅ Done |
| 5. Backup & restore, export, doctor summary | ✅ Download backup, CSV, PDF, restore-merge · ✅ nightly function written (deploy to enable) · ⏳ "Back up now" button, passphrase |
| 6. Import | ✅ CSV with review, name matching, °F→°C, duplicates, past weather, undo · ⏳ AI notes/photo and HA history |
| 7. AI analysis | ✅ Anonymized export for Claude (copy, or download a file for All time) · ⏳ built-in analysis function |
| 8. Polish & accessibility | ⏳ |

## Files

```
index.html, manifest.webmanifest, sw.js, icons/   app shell
css/app.css                                       styles
js/config.js                                      Firebase config + build number
js/app.js                                         boot, sign-in, family setup, routing
js/store.js                                       live data, saving, export/import
js/backend-firebase.js, js/backend-local.js       cloud and demo storage
js/weather.js                                     Open-Meteo + Home Assistant
js/views/*.js                                     screens
firestore.rules, firebase.json                    Firebase config
functions/index.js                                nightly backup + "back up now"
tests/e2e.py                                      end-to-end test (Playwright, demo mode)
```
