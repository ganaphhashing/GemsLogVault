# GemsLogVault

**Local-first, offline-only, cross-domain daily-tracking app** built with React Native + Expo. Unifies your finances, measurements, and step count into a single mental model — no cloud, no accounts, no ads.

![Platform](https://img.shields.io/badge/platform-Android%20%7C%20iOS-blue)
![Expo](https://img.shields.io/badge/Expo%20SDK-54-000020)
![License](https://img.shields.io/badge/license-Proprietary-lightgrey)
![Languages](https://img.shields.io/badge/i18n-15%20languages-green)

---

## What it does

GemsLogVault is one app for three things you already track separately:

- 💸 **Financial gems** — daily/weekly/monthly recurring expenses with unit price × quantity ("Milk 2 Ltr — ₹60 × 2 daily")
- 📏 **Measurement gems** — numeric readings with 1 or 2 channels ("Cleaning log — 30 min daily")
- 👟 **Step gems** — auto-logged via the phone's pedometer, no manual entry

Every gem lives inside a **House** (up to 50 gems per house). Log a status (Done / Missed / No-Log) with an optional note, amount, quantity, or credit, and the app builds a full ledger — with a Brought-Forward balance, penalty tracking, execution %, and Total/Average/Median statistics over any period you pick.

Export the whole house as a PDF report, filtered to any date range up to 2 years back.

**All data stays on your device** in a SQLite database with an HMAC-SHA256 integrity chain. There is no backend server, no login, no sync — you own your data end-to-end.

---

## Screenshots

_(Add screenshots to `docs/screenshots/` and reference them here before publishing)_

| Home | House Report | Log Entry |
|:---:|:---:|:---:|
| _coming soon_ | _coming soon_ | _coming soon_ |

---

## Features

- 🏠 **Multiple Houses** — group gems by household, project, or personal category
- 🌍 **15 languages** — en, hi, mr, bn, ta, te, es, fr, de, pt, ru, ja, ko, zh, ar (RTL)
- 📊 **Dual-mode Report** — single-day view with itemised notes, or multi-day view with Total/Avg/Median aggregates
- 💰 **Bar Wallet** — soft-currency economy for unlocking premium slots; earn refills through logging streaks
- 🔐 **HMAC-SHA256 DB integrity** — hardware-backed secret in `expo-secure-store` signs every write; tampering is detectable
- 🔔 **Local notifications** — daily reminders per gem with per-house alarm sounds
- 👣 **Background step tracking** — via `expo-sensors` Pedometer + `expo-background-fetch`, auto-logs while your phone sits in your pocket
- 📱 **Android edge-to-edge** — full-bleed dark/light theme, gesture-nav safe
- 🧾 **PDF export** — one-tap house report matching whatever period you have selected on screen
- 💾 **Encrypted backup/restore** — export the whole DB as an encrypted blob, email it to yourself, restore on a new device
- ⚡ **No permissions asked upfront** — notifications, sensors, and battery-optimisation whitelist are prompted only when you enable the feature that needs them

---

## Tech Stack

| Layer | Tech |
|---|---|
| Framework | React Native 0.81 + Expo SDK 54 |
| Router | expo-router (file-based, v6) |
| Language | TypeScript (strict) |
| Local DB | expo-sqlite (WAL mode, foreign keys on) |
| Encrypted store | expo-secure-store |
| Hashing | expo-crypto (HMAC-SHA256 chain) |
| Sensors | expo-sensors (Pedometer) |
| Background tasks | expo-task-manager + expo-background-fetch |
| Notifications | expo-notifications |
| PDF | expo-print + expo-sharing |
| Charts | react-native-svg (custom) |
| i18n | i18next + react-i18next |
| Build & OTA | EAS (Expo Application Services) |

No backend server, no cloud database, no third-party analytics.

---

## Getting Started

### Prerequisites

- Node.js **≥ 18**
- **Yarn** (npm causes breaking changes with Expo — always use Yarn)
- An Android device / emulator, or iOS Simulator (macOS only)
- Optional for release builds: an **Expo account** at [expo.dev](https://expo.dev)

### Install & run locally

```bash
# 1. Clone
git clone https://github.com/<your-account>/gemslogvault.git
cd gemslogvault

# 2. Copy env template (optional — only if using a hosted Metro tunnel)
cp .env.example frontend/.env

# 3. Install
cd frontend
yarn install

# 4. Start Metro
yarn start
```

Then either:

- Press `a` to open in Android emulator, `i` for iOS Simulator, or
- Scan the QR code with **Expo Go** on your physical device

### Building a release APK / AAB with EAS

```bash
cd frontend
npx eas-cli login
npx eas-cli build --profile preview --platform android      # signed APK for internal testing
npx eas-cli build --profile production --platform android   # AAB for Play Store
npx eas-cli submit --profile production --platform android  # upload to Play Console
```

Adjust `frontend/app.json` (`owner`, `android.package`, `ios.bundleIdentifier`) to match your Expo account before your first build. See [`MIGRATION_GUIDE.md`](./MIGRATION_GUIDE.md) §5 for a full account-migration recipe.

---

## Project Structure (short version)

```
gemslogvault/
├── frontend/                    ← the entire app
│   ├── app/                     ← expo-router routes
│   │   ├── (tabs)/              ← Houses / Wallet / Settings tabs
│   │   ├── house/[houseId]/     ← per-house report screen
│   │   └── gem/[gemId].tsx      ← per-gem detail (4 sub-tabs)
│   ├── components/              ← reusable UI (charts, gem, modals, ui)
│   ├── services/                ← ALL side-effects: SQLite, crypto, PDF, backup, alarms
│   ├── store/                   ← React Context global state
│   ├── i18n/locales/            ← 15 language files
│   └── assets/                  ← icons, splash, sounds
├── backend/                     ← ⚠️ unused placeholder — safe to delete
├── memory/                      ← agent handoff notes (PRD.md, test_credentials.md)
├── MIGRATION_GUIDE.md           ← ★ full deep-dive for anyone taking over the codebase
├── .env.example                 ← env template (nothing secret)
└── README.md                    ← this file
```

Full structure with descriptions is in [`MIGRATION_GUIDE.md`](./MIGRATION_GUIDE.md) §2.3.

---

## Contributing

Before opening a PR, please read [`MIGRATION_GUIDE.md`](./MIGRATION_GUIDE.md) — it captures the non-obvious contracts of the codebase:

1. **`gem_logs.amount` stores the TOTAL** (unit × quantity), never the unit price. When you populate the Amount field during **edit**, reconstruct `unit = total / quantity`. Otherwise the value inflates on every re-save.
2. **`gem_logs.notes` MUST be the user's typed input verbatim.** Never write hardcoded placeholders (e.g. `"No Reading Logged"`). The display layer handles empty-state fallback.
3. **Dates use LOCAL timezone**, formatted `YYYY-MM-DD`. Never `.toISOString().slice(0, 10)` — that gives UTC and shifts by ±1 day.
4. Any new i18n key added to `en.ts` must be fanned out to all 14 other locale files in the same PR.
5. The Android modal nav-bar-overlap workaround (`bottomLift` state + Keyboard listeners) is in three modal files and must stay until Expo/RN fixes the safe-area-in-Modal quirk.

Guidelines:
- Use **Yarn**, not npm.
- Prefer editing existing files over creating new ones.
- Keep components under 150 lines where practical.
- Match the existing code style — 2-space indent, single quotes.
- Test on **a real Android device** before shipping — the emulator hides several timing/notification bugs.

---

## Roadmap

Current focus is stabilisation and Play Store launch. See [`MIGRATION_GUIDE.md`](./MIGRATION_GUIDE.md) §6 for the full backlog. Highlights:

- ⏳ **Multi-day tabular PDF** (mirror `AggregateRow` in HTML tables)
- ⏳ **Mini sparkline charts** per gem for trend-at-a-glance
- ⏳ **Compare-to-previous-period toggle** in the Financial Summary
- ⏳ **Home Screen widget** (Android) showing today's due gems
- ⏳ **Opt-in Google Drive AppData sync** (never our servers)

---

## Privacy

- **Zero telemetry.** The app makes no outbound network requests except the ones you explicitly trigger (e.g. sharing a PDF via the system share sheet).
- **No accounts.** No sign-up, no email, no phone number.
- **On-device only.** Your gem data lives in a single SQLite file at the OS-managed app-private directory. Nothing leaves your device.
- **Backups are opt-in and encrypted.** The manual backup file uses AES-GCM with a passphrase you choose.

See the Legal Consent screen on first launch for the exact wording. All translated to 15 languages.

---

## License

Proprietary. Copyright © 2026. All rights reserved.

_This is a personal project. If you want to fork or reuse portions, open an issue first — most non-commercial requests will be granted._

---

## Acknowledgements

- Built on the shoulders of the [Expo](https://expo.dev) team.
- Iconography from [Feather Icons](https://feathericons.com) via `@expo/vector-icons`.
- Translations reviewed round-by-round; contributions welcome for regional dialects.

---

## Handoff / Support

Migrating this project to a new account or maintainer? Read [`MIGRATION_GUIDE.md`](./MIGRATION_GUIDE.md) — it's a self-contained 8-section blueprint covering PRD, architecture, DB schema, state flow, UI system, migration steps, roadmap, and a "How do I…?" cheat sheet.

Historical decisions and per-round changelog are in `memory/PRD.md`.

**Happy tracking.**
