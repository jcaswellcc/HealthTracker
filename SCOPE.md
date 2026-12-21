# Family Health Tracker — Scope (Build 2)

**Build:** 2 · **Date:** 2026-12-20 · **Mockups:** https://claude.ai/artifact/JPTZy1XoMmchpxVdrSVduL

A shared, real-time app where a family logs health events for each member. Every event is saved together with the outdoor weather and the indoor conditions at that time and place. Data from one member or the whole family can be sent to AI to look for patterns.

## Platform and stack

| Layer | Choice |
|---|---|
| App | PWA (installable on Android and iOS home screens), one codebase |
| Data | Firebase Firestore. The cloud copy is the source of truth, with an offline cache and real-time listeners |
| Auth | Firebase Auth, Google sign-in |
| Hosting | Firebase Hosting |
| Server jobs | Cloud Functions: hourly weather logging, nightly backup, AI calls |
| Backup | Nightly JSON export to Google Drive / Cloud Storage |
| AI | Cloud Function calls the Claude API (key kept server-side); other models can be added later |

## Screens (see mockups)

1. **Family home:** sync status, outdoor and indoor conditions, quick-log bar with voice, the active illness and who it has spread to, member cards, AI button.
2. **Member timeline:** illness episodes holding their events, filters, "last given" medication, doctor summary button, photo attachments.
3. **Add health event:** voice fill-in, who (one or more people), type, symptoms, severity 1–5, where, part of an illness, caught from, context tags, time, temperature, notes, photo or doctor's note. Outdoor and indoor conditions attach automatically.
4. **Family calendar:** month grid with a coloured dot per member, shading for the worst severity that day, a legend, a member filter and day details. Year and compare-years views.
5. **Weather log:** daily low–high chart with event markers and shaded days where the pressure swung fast, plus a daily list including indoor humidity.
6. **AI analysis:** who and which period, a data-sufficiency check, data sources to compare against, a free-text question, and findings with strength, evidence compared against healthy days, and links to the matching days.
7. **Doctor summary:** per person and period: current illness, temperature readings, medications given, other events. Save as PDF or share.
8. **Family & privacy:** members, roles and who can see their events, AI privacy switches, Home Assistant connection, weather places, sync and backup status, export, invite code.

## Features in scope

- Quick-log one-tap buttons, "same as last time", voice entry
- Illness **episodes** (start, end, resolve) and **caught-from** links between members
- Location per event (home, school, daycare, work, travel) used to fetch weather for the right place
- Context tags: poor sleep, sick contact, new food, outing, stressful day, pets
- Photo and document attachments
- **Home Assistant** indoor data (temperature, humidity, CO₂, PM2.5) logged hourly and attached to events
- Medication log with "last given"
- Severity shading on the calendar; pressure-swing shading on the weather chart
- AI: compare against healthy days, show the evidence, warn when there's too little data, free-text questions
- Doctor summary PDF
- Per-member visibility; names swapped for Member A–D before AI; ask before each send
- Sync status indicator, nightly backup, full data export

## Out of scope (for now)

- Reminders and notifications of any kind (left out on purpose)
- Native app-store builds
- Reading SMS or other phone data

## Data model (Firestore)

```
families/{familyId}
  name, members: [uid...], inviteCode, places: [{name, lat, lon}]
families/{familyId}/people/{personId}
  name, colour, role (admin | member | managed), visibleTo: [uid...]
families/{familyId}/episodes/{episodeId}
  title, people: [personId], start, end?, spreadChain: [{personId, from?, date}]
families/{familyId}/events/{eventId}
  personIds: [], type, symptoms: [], severity 1-5, at, place, episodeId?,
  caughtFrom?, tags: [], tempC?, notes, attachments: [],
  medication?: {name, given: true},
  conditions: {outdoor: {...}, indoor: {...}}   # snapshot at save time
  createdBy, updatedAt
families/{familyId}/weather/{place}_{yyyymmddhh}
  tempC, feelsC, humidity, pressureHpa, pressureTrend, windKmh, aqi, pollen, conditions
families/{familyId}/indoor/{yyyymmddhh}
  tempC, humidity, co2ppm, pm25
families/{familyId}/analyses/{analysisId}
  scope, period, sources: [], question?, findings: [...], createdAt
```

Security rules: only UIDs in `families/{id}.members` can read or write; events can only be read by the people listed in that person's `visibleTo`.

## Data sources

- Weather, air quality, pollen: Environment Canada and/or Open-Meteo
- Respiratory virus activity: Public Health Ontario
- Indoor: Home Assistant REST/WebSocket API (long-lived token stored as a Firebase secret)

## Build plan

1. Project setup: Firebase project, PWA shell, auth, family and invite flow, security rules
2. Events: add/edit/timeline, episodes, quick log, offline cache and sync status
3. Conditions: hourly weather and Home Assistant logging functions; attach conditions to events
4. Views: calendar and weather log
5. Doctor summary PDF, attachments, export and backup
6. AI analysis function and screen
7. Voice entry, polish, accessibility pass
