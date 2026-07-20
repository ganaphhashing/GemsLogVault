# GemsLogVault — Migration Blueprint

_Last updated: 5 May 2026 · Session Round 18_

This document is a self-contained handoff guide for anyone (human or AI) taking ownership of the **GemsLogVault** codebase — whether migrating to a new Expo account, forking, or continuing development after a long pause. Read it end-to-end **before** touching code.

---

## 1. PRD & Vision

### 1.1 Core Purpose

GemsLogVault is a **local-first, offline-only, cross-domain daily-tracking app** built with React Native + Expo. It unifies three classes of trackable "commitments" — called **Gems** — into a single mental model:

| Gem Type | What It Tracks | Example |
|---|---|---|
| **Financial** | Recurring expenses / credits with a unit price & quantity | "Milk 2 Ltr — ₹60 × 2 daily" |
| **Measurement** | Numeric readings with 1 or 2 optional channels | "Cleaning log — 30 minutes daily" |
| **Step Tracker** | Auto-logged pedometer count via `expo-sensors` | "10,000 steps daily" |

Gems are organised into **Houses** (up to 50 gems per house, hard-capped by design). Everything the user logs — status (Done / Missed / No-Log), amount, notes, credits, penalties — becomes an immutable append-in-place row in `gem_logs`.

### 1.2 Target User

- **Personal-productivity power users** who want one app for money + habits + biometrics without cloud sync, subscriptions, or ads.
- **Privacy-first users** who reject cloud storage. All data lives in on-device SQLite, encrypted-at-rest via `expo-secure-store` for sensitive keys.
- **Multi-lingual users** — 15 languages ship in the box (en, hi, mr, bn, ta, te, es, fr, de, pt, ru, ja, ko, zh, ar). RTL supported for Arabic.

### 1.3 What Makes This App Different

1. **Block-Based Wallet Ledger with HMAC-SHA256** — every DB signing operation writes an integrity hash chain. Corrupt or tampered DBs are detectable at load time.
2. **Rolling-Wipe Scheduler** — Early / Normal gem cards fade out on a schedule so the user is nudged to log without stale visual clutter.
3. **Bar Wallet System** — a soft currency (`wallet.balance`) that the user "spends" to unlock premium features (creating a house, adding a gem beyond the free tier, etc.). Refills are earned by logging streaks.
4. **Dual-mode House Report** — one date-range picker filters the entire report; a single day shows itemised user notes, a multi-day range shows Total/Avg/Median aggregates.
5. **PDF-parity Reports** — the same period filter drives on-screen and exported PDF output.

---

## 2. Technical Architecture

### 2.1 Tech Stack

| Layer | Choice | Version (as of 5 May 2026) |
|---|---|---|
| Runtime | Expo SDK | **54.0.34** |
| Router | expo-router | 6.0.22 |
| Language | TypeScript | strict mode |
| React | React | 19.1.0 |
| React Native | React Native | 0.81.5 |
| Local DB | expo-sqlite | 16.0.10 (native only) |
| Encrypted store | expo-secure-store | 15.0.8 |
| Hashing | expo-crypto | 15.0.9 (HMAC-SHA256 chain) |
| Sensors | expo-sensors | 15.0.8 (Pedometer) |
| Notifications | expo-notifications | 0.32.17 |
| Background tasks | expo-task-manager + expo-background-fetch | 14.x |
| PDF | expo-print + expo-sharing | 15.x / 14.x |
| Charts | react-native-svg | 15.12.1 (custom SVG charts) |
| i18n | i18next + react-i18next | 25.x / 16.x |
| Safe area | react-native-safe-area-context | 5.6.0 |
| Async storage | @react-native-async-storage/async-storage | 2.2.0 |
| Dates | date-fns | 4.1.0 |
| Build | EAS (Expo Application Services) | account `saurabhstuvw` |

**Backend:** none. There is a placeholder FastAPI stub at `/app/backend` that only exists so the Emergent preview platform has *something* to boot. The mobile app never calls it.

### 2.2 App Metadata

```json
{
  "name": "GemsLogVault",
  "slug": "gemslogvault",
  "version": "1.0.0",
  "android.package": "com.ganaphhashing.gemslogvault",
  "ios.bundleIdentifier": "com.ganaphhashing.gemslogvault",
  "userInterfaceStyle": "automatic"
}
```

The Android package name uses the `com.ganaphhashing.*` namespace — this is a **breaking identifier** for Play Store. When migrating to a new EAS account, keep this identifier unless you plan to publish as a new listing.

### 2.3 Directory Structure

```
/app
├── frontend/                        # React Native + Expo app (the whole product)
│   ├── app/                         # expo-router file-based routes
│   │   ├── _layout.tsx              # Root layout: SafeAreaProvider, Theme, i18n init, splash
│   │   ├── +html.tsx                # Web-mode HTML shell
│   │   ├── (tabs)/                  # Tab-navigator group
│   │   │   ├── _layout.tsx          # Tab bar config (Houses / Bar Wallet / Settings)
│   │   │   ├── index.tsx            # HOME — Houses list + Gem cards + Quick-Log Modal
│   │   │   ├── wallet.tsx           # Bar Wallet — balance, purchase history
│   │   │   └── settings.tsx         # Settings — language, legal, backup, DB integrity
│   │   ├── house/[houseId]/
│   │   │   └── report.tsx           # House-level MASTER-FILTERED report + PDF export
│   │   ├── gem/[gemId].tsx          # Gem detail — 4 tabs: Actions / Analytics / Intent / Logs
│   │   ├── about.tsx                # About / credits page
│   │   └── index.tsx                # Root redirect
│   ├── components/
│   │   ├── LegalConsentModal.tsx    # First-run consent gate
│   │   ├── WelcomeSplash.tsx        # First-run onboarding
│   │   ├── charts/                  # Custom SVG chart primitives
│   │   ├── debug/                   # Dev-only diagnostic overlays
│   │   ├── gem/
│   │   │   ├── ActionHeader.tsx     # Gem-page top bar with edit/delete
│   │   │   ├── CalendarAudit.tsx    # Month calendar + Quick-Log modal for a gem
│   │   │   ├── FinancialAnalytics.tsx  # Charts + running balance for financial gems
│   │   │   ├── FrequencySelector.tsx    # Daily/Weekly/Custom picker
│   │   │   └── OriginalIntent.tsx   # Read-only view of the gem's original plan
│   │   ├── modals/
│   │   │   └── LogEntryModal.tsx    # Full-detail log-entry modal (from ledger row)
│   │   └── ui/                      # shadcn-style base primitives (Button, Sheet, etc.)
│   ├── services/                    # ALL DB/side-effect logic lives here
│   │   ├── database.ts              # Cross-platform re-export stub
│   │   ├── database.native.ts       # ★ Real SQLite implementation (Android/iOS)
│   │   ├── database.web.ts          # Stub for web preview (mostly no-ops)
│   │   ├── alarmService.ts          # Notification scheduling for gems
│   │   ├── overdueNotification.ts   # Nudges when a gem is overdue
│   │   ├── backgroundStepTask.ts    # Pedometer background hook
│   │   ├── stepTrackerService.ts    # Step aggregation + auto-log logic
│   │   ├── batteryService.ts        # Battery-optimisation whitelist prompts
│   │   ├── crypto.ts                # HMAC-SHA256 chain over the DB
│   │   ├── backup.ts                # Encrypted local backup export/import
│   │   ├── gemExport.ts             # Single-gem CSV/JSON export
│   │   └── pdfExport.ts             # ★ House-level PDF renderer (period-aware)
│   ├── store/
│   │   └── AppContext.tsx           # ★ Global app state (React Context)
│   ├── hooks/
│   │   ├── useLanguage.ts           # Current locale + set-locale
│   │   └── useThemeColors.ts        # Dark/light theme tokens
│   ├── i18n/
│   │   ├── index.ts                 # i18next init + language resource registration
│   │   └── locales/                 # 15 locale .ts files, each exports a nested key tree
│   │       ├── en.ts (source of truth)
│   │       ├── hi.ts, mr.ts, bn.ts, ta.ts, te.ts   (India)
│   │       ├── es.ts, fr.ts, de.ts, pt.ts, ru.ts   (EU + LatAm)
│   │       ├── ja.ts, ko.ts, zh.ts                 (East Asia)
│   │       └── ar.ts                                (RTL)
│   ├── assets/                      # icons, splash, sounds
│   ├── app.json                     # Expo config
│   ├── eas.json                     # EAS build profiles (development / preview / production)
│   ├── .env                         # Emergent preview infra vars only — no secrets
│   ├── package.json
│   └── tsconfig.json
├── backend/                         # ⚠️  UNUSED placeholder FastAPI. Ignore.
├── memory/
│   ├── PRD.md                       # Living product requirements + full changelog
│   └── test_credentials.md          # Empty — the app has no auth
└── MIGRATION_GUIDE.md               # ← This file
```

**Rule of thumb:** any file outside `/app/frontend` is Emergent-platform scaffolding and can be deleted after migration.

### 2.4 Database Schema

Everything is SQLite (`expo-sqlite`), single DB file `gemslogvault.db`, WAL mode + foreign keys ON. Schema is bootstrapped in `services/database.native.ts::initDB()` with idempotent `CREATE TABLE IF NOT EXISTS` + a long list of `ALTER TABLE ADD COLUMN` migrations (each wrapped in try/catch so re-running is safe).

#### Table: `wallet` (singleton row)
```sql
id INTEGER PK DEFAULT 1
balance INTEGER NOT NULL DEFAULT 50   -- current bar-wallet balance
reserved INTEGER NOT NULL DEFAULT 0   -- reserved for pending unlocks
```

#### Table: `houses`
```sql
id INTEGER PK
name TEXT NOT NULL
theme_index INTEGER NOT NULL DEFAULT 0   -- 0..N indexes into THEMES array
description TEXT NOT NULL DEFAULT ''
created_at INTEGER NOT NULL              -- Unix ms
```

#### Table: `gems` (the heart of the app)
```sql
id INTEGER PK AUTOINCREMENT
house_id INTEGER NOT NULL FK → houses.id
gem_index INTEGER NOT NULL               -- 1..50 display index within house
name TEXT NOT NULL
description TEXT NOT NULL DEFAULT ''
status TEXT NOT NULL DEFAULT 'draft'     -- 'draft' | 'active' | 'archived'
amount REAL NOT NULL DEFAULT 0           -- unit price (financial gems)
frequency TEXT NOT NULL DEFAULT 'monthly'-- 'daily'|'weekly'|'select_days'|'monthly'|'custom_days'
frequency_details TEXT DEFAULT ''        -- for select_days: '0,1,2' etc.
frequency_type TEXT DEFAULT 'month'
custom_interval_days INTEGER DEFAULT 14
is_frequency_on INTEGER DEFAULT 1
start_date TEXT DEFAULT ''
start_time TEXT DEFAULT '09:00'
notes TEXT DEFAULT ''
legacy_balance REAL DEFAULT 0            -- opening carry-forward (debit)
legacy_credit_balance REAL DEFAULT 0     -- opening carry-forward (credit)
quantity REAL DEFAULT 1.0                -- planned quantity per event
unit_label TEXT DEFAULT ''
penalty_amount REAL DEFAULT 0            -- default penalty per miss
penalty_quantity REAL DEFAULT 0
is_alarm_on INTEGER DEFAULT 0
alarm_sound_index INTEGER DEFAULT 1
is_pinned INTEGER DEFAULT 0
sort_order INTEGER DEFAULT 0
edit_count INTEGER DEFAULT 0
is_trend_on INTEGER DEFAULT 1
gem_uuid TEXT DEFAULT ''                 -- stable UUID for notification key
is_financial INTEGER DEFAULT 1           -- 1 = financial, 0 = measurement
ch1_enabled INTEGER DEFAULT 0            -- channel 1 (measurement)
ch1_label TEXT DEFAULT ''
ch1_target INTEGER DEFAULT 0
ch2_enabled INTEGER DEFAULT 0
ch2_label TEXT DEFAULT ''
ch2_target INTEGER DEFAULT 0
skip_weekdays TEXT DEFAULT '[]'          -- JSON array
skip_occurrences TEXT DEFAULT '{}'       -- JSON map
is_step_tracker INTEGER DEFAULT 0        -- 1 → auto-logged via Pedometer
step_start_timestamp TEXT DEFAULT ''
committed_at INTEGER
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL
```

#### Table: `gem_logs` (append-in-place ledger; the ONLY log store)
```sql
id INTEGER PK AUTOINCREMENT
gem_id INTEGER NOT NULL FK → gems.id ON DELETE CASCADE
log_date TEXT NOT NULL                   -- 'YYYY-MM-DD' local date
log_type TEXT DEFAULT 'status'           -- 'status' | 'credit' | 'system'
log_status TEXT DEFAULT 'completed'      -- 'completed' | 'missed' | 'cleared' | 'system'
amount REAL DEFAULT 0                    -- ★ SEE CRITICAL NOTE BELOW ★
quantity REAL DEFAULT 0
val1 INTEGER DEFAULT 0                   -- measurement channel 1 reading
val2 INTEGER DEFAULT 0                   -- measurement channel 2 reading
credit_amount REAL DEFAULT 0
penalty_amount REAL DEFAULT 0
penalty_quantity REAL DEFAULT 0
adjustment REAL DEFAULT 0
balance_snapshot REAL DEFAULT 0          -- cached running debit balance
credit_snapshot REAL DEFAULT 0           -- cached running credit balance
notes TEXT DEFAULT ''                    -- ★ user's typed note; NEVER hardcode ★
created_at INTEGER NOT NULL
```

⚠️ **CRITICAL DB CONTRACTS — do not break these:**

1. **`gem_logs.amount` stores the TOTAL for the row, i.e. `unit_price × quantity`, not the unit price.** All downstream aggregators (reports, PDF, analytics) sum `amount` directly. When you display the Amount input field to the user during **edit**, you MUST reconstruct `unit_price = amount / quantity` — otherwise the row inflates on every re-save (60 → 120 → 240 → …). This was fixed in Round 17 for both `CalendarAudit.tsx` and `LogEntryModal.tsx`. Look for the comment "reconstruct unit price".

2. **`gem_logs.notes` MUST always be the user's typed input, verbatim.** Never write hardcoded placeholders like `'No Reading Logged'` — that was Round 18's fix. The **display layer** falls back to the localized `t('ca.no_reading_logged')` only when `notes.trim() === ''`.

3. **All dates use LOCAL timezone**, formatted `YYYY-MM-DD`. Never call `.toISOString().slice(0, 10)` because that gives UTC and shifts date by ±1 for many timezones. Use `getFullYear/getMonth+1/getDate`.

#### Table: `audit_log` (immutable event trail)
```sql
id INTEGER PK AUTOINCREMENT
gem_id INTEGER NOT NULL
action TEXT NOT NULL                     -- 'create'|'edit'|'delete'|'log'|'unlock'|...
details TEXT DEFAULT ''                  -- JSON blob for detail payload
timestamp INTEGER NOT NULL
```

#### Table: `metadata` (KV store for singleton state)
```sql
key TEXT PK
value TEXT NOT NULL
```
Known keys used: `db_signed_at`, `hmac_chain_head`, `legal_consent`, `first_launch_at`, `wallet_last_recharge`, `step_task_registered`.

#### Table: `bar_purchases` / `bar_forfeited`
Bar-wallet ledger — every debit (unlock) and forfeit (expired reserve) is recorded here for auditability.

### 2.5 Key Algorithms

#### 2.5.1 HMAC-SHA256 Integrity Chain (`services/crypto.ts`)
On every DB write burst, the app computes:
```
H_n = HMAC-SHA256(secret, H_(n-1) || serialize(latest_state))
```
`secret` is stored in `expo-secure-store` (hardware-backed keychain when available). `H_n` is written to `metadata.hmac_chain_head`. On app boot, we recompute and compare to detect tampering. If mismatched, we surface a red banner in Settings ("DB Integrity Warning") but never lock the user out — they can still export and re-sign.

#### 2.5.2 Rolling-Wipe Scheduler (`app/(tabs)/index.tsx`)
Gem cards on the home screen have three visual states:
| State | Trigger | Visual |
|---|---|---|
| **Early** | ≥ 6h before due-time | Full colour, "Hold to Log" ready |
| **Normal** | Between −2h and +2h of due-time | Highlighted with accent glow |
| **Overdue / Wipe** | > 6h after due-time without a log | Faded → after 24h, hidden until next cycle |
A `setInterval(60_000)` re-computes buckets each minute using `timeNow` state, keeping the UI reactive without full re-fetches.

#### 2.5.3 Financial Summary — Brought Forward + Period Aggregation (`app/house/[houseId]/report.tsx`)
Given user-selected `[fromDate, toDate]`:
- **Brought Forward** = `Σ pre-fromDate credits + legacy_credit_balance − Σ pre-fromDate (debits + missed penalties + legacy_balance)`
- **Period stats** = filter `allLogs[gem.id]` to `[fromDate, toDate]`, then compute Total / Avg / Median for Amount, Quantity, Ch1, Ch2. Aggregate Credits, Penalty, Net Balance.
- **Net Balance** = `BF + (Credits − Debits − Penalty)`
- Zero-data integrity: if no logs in range, everything except BF returns 0.
- Single-day vs multi-day is decided by `fromDate === toDate` → renders `MasterRow` or `AggregateRow` respectively.

#### 2.5.4 Bar Wallet Purchase Flow (`services/database.native.ts`)
```
canUnlock(gemCost) = wallet.balance − wallet.reserved ≥ gemCost
reserve(cost) = wallet.reserved += cost   // 2-phase: reserve before create
commit(gemId, cost) = wallet.balance −= cost; wallet.reserved −= cost; log bar_purchases
release(cost) = wallet.reserved −= cost   // on create-abort
```
Refills come from streak milestones (7/14/30/60/90-day runs → +5/+10/+20/+40/+80).

#### 2.5.5 Pedometer Background Task (`services/backgroundStepTask.ts`)
Registers a `TaskManager.defineTask("STEP_SYNC_TASK", …)` that fires every ~15 min via `expo-background-fetch`. Reads `Pedometer.getStepCountAsync(startOfDay, now)` and upserts a `log_type='system', log_status='completed'` row for the step-tracker gem. All step gems must have `is_step_tracker=1`.

---

## 3. Logic & State

### 3.1 Data Flow — Local-First, No Sync

```
┌────────────────────────────────────────────────────────────┐
│                     UI (Screens, Modals)                    │
│     — read via `useContext(AppContext)` + local fetches     │
└──────────────┬──────────────────────────▲──────────────────┘
               │                          │
               ▼                          │
┌────────────────────────────────────────────────────────────┐
│              AppContext (store/AppContext.tsx)              │
│  • wallet balance   • houses list   • current locale        │
│  • selected house   • theme mode    • legal consent state   │
└──────────────┬──────────────────────────▲──────────────────┘
               │                          │
               ▼                          │
┌────────────────────────────────────────────────────────────┐
│         services/database.native.ts  (single source)        │
│  • CRUD functions per table                                 │
│  • upsertGemLog() / upsertCreditLog() are the write paths   │
│  • getLogsForGem(), getLogsForRange() are the read paths    │
└──────────────┬──────────────────────────▲──────────────────┘
               │                          │
               ▼                          │
                    SQLite (expo-sqlite, WAL mode)
```

**There is no sync.** No backend. No cloud. Backup is manual: `services/backup.ts` exports an encrypted JSON blob the user can email/save to Drive, and imports it back.

### 3.2 Screen-to-Screen State

- **Global-ish state** (wallet balance, house list, current house, locale, theme, legal consent) lives in `AppContext`.
- **Screen-local state** (list of gems in the current house, current day's logs, modal-open flags) is fetched per-screen via `useEffect(() => { load() }, [houseIdNum])` and re-fetched on focus via `useFocusEffect` from `expo-router`.
- After any mutation (log save, gem create/edit), the calling screen typically calls its `loadData()` again. There is no reactive query cache — this is intentional to keep the codebase simple, at the cost of some extra reads.

### 3.3 State Flow Example — "User logs a financial gem via Quick-Log"

```
1. User holds the checkbox on a gem card (app/(tabs)/index.tsx)
2. handlePenPress(gem) → opens Quick-Log modal, seeds qlAmount from gem.amount
3. User taps "DONE" → handleQuickLogSave()
4. total = round(amount × qty)
5. upsertGemLog(gem.id, todayStr, total, notes, 'completed', qty, …)   ── SQLite write
6. upsertCreditLog(...) if credit ≠ 0                                   ── SQLite write
7. cancelGemNotification(gem_uuid) + scheduleGemNotification(gem, ...)   ── reschedule alarm
8. signDB() → HMAC chain updated                                        ── crypto.ts
9. Modal closes; loadHouses() re-runs to refresh gem-card counters
10. If today == due-date, gem card flips from "Early" to "Done" bucket
```

### 3.4 Notification / Alarm Loop

- Every gem with `is_alarm_on=1` schedules a **repeating** local notification on `start_time` using `expo-notifications`.
- On boot (`app/_layout.tsx`), we iterate active gems and re-schedule everything — Android often drops notifications after reboot.
- After each log, the notification for TODAY is cancelled and TOMORROW's is scheduled.
- Battery-optimisation nudges (via `batteryService.ts`) prompt the user to whitelist the app on Xiaomi / OnePlus / Samsung once per install.

---

## 4. UI/UX Guide

### 4.1 Design System

- **Colour tokens** live in `hooks/useThemeColors.ts` → `colors.bg.primary/secondary/tertiary/card`, `colors.text.primary/secondary/tertiary`, `colors.border.subtle`, etc. Dark and light variants; system default via `userInterfaceStyle: "automatic"`.
- **House themes** — each house has a `theme_index` that picks an `accent` colour from a `THEMES` array (`app/house/[houseId]/report.tsx` and others import this). Common accents: coral red, evergreen, teal, gold, violet, etc.
- **Type scale** — H1 20-22px 800wt, H2 15-16px 700wt, body 13-14px 500wt, meta 10-11px tertiary.
- **Corner radius** — 20-24px on modal sheets, 10-14px on cards, 6-10px on pills.
- **Spacing rhythm** — 4/6/8/10/12/16/20/24 (multiples of 2).
- **Icons** — `@expo/vector-icons` (Feather + MaterialCommunityIcons). No emoji.

### 4.2 Navigation Flow

```
Root Redirect (app/index.tsx)
      │
      ▼
 Legal Consent Modal? ──yes──► LegalConsentModal (blocking)
      │ no
      ▼
 First launch? ──yes──► WelcomeSplash → onboarding → Home
      │ no
      ▼
 (tabs)/index.tsx ─── Home / Houses tab (default)
      │
      ├─► house/[houseId]/report.tsx  ── the master House Report + PDF
      │       └─► exportHouseUnifiedPDF(houseId, fromDate?, toDate?)
      │
      ├─► gem/[gemId].tsx  ── 4-tab detail:
      │       ├── Actions (log, edit, archive, delete, clone)
      │       ├── Analytics (charts, running balance, streak)
      │       ├── Intent (read-only original config)
      │       └── Logs & History (CalendarAudit + full ledger)
      │
      └─► + Gem button  ── new-gem wizard (frequency, target, penalty, notify)

Bar Wallet tab (tabs)/wallet.tsx  ── balance, unlock history, refills
Settings tab   (tabs)/settings.tsx  ── language, theme, backup, DB integrity
```

### 4.3 Key Components

| Component | File | Purpose |
|---|---|---|
| Gem card | `app/(tabs)/index.tsx` | Home row with theme accent + hold-to-log |
| CalendarAudit | `components/gem/CalendarAudit.tsx` | Month grid + Quick-Log modal from a day cell |
| LogEntryModal | `components/modals/LogEntryModal.tsx` | Full-detail edit from a ledger row |
| MiniMonthPicker | inline in `report.tsx` | 7-col Sun-first grid, ‹/› nav, min/max-clamped |
| MasterRow | inline in `report.tsx` | Single-day report row |
| AggregateRow | inline in `report.tsx` | Multi-day report row with Total/Avg/Median |
| FrequencySelector | `components/gem/FrequencySelector.tsx` | daily / weekly / select_days / custom_days |
| FinancialAnalytics | `components/gem/FinancialAnalytics.tsx` | Running-balance chart + streak stats |
| OriginalIntent | `components/gem/OriginalIntent.tsx` | Read-only "what you promised" view |
| WelcomeSplash | `components/WelcomeSplash.tsx` | First-run onboarding |
| LegalConsentModal | `components/LegalConsentModal.tsx` | Blocking consent gate on first install |

### 4.4 Localisation Rules

- Every user-visible string goes through `t('namespace.key')`.
- The 4 top-level namespaces are:
  - `gn` — global / nav / generic
  - `ca` — calendar-audit + log-modal
  - `rp` — reports + PDF
  - `dp` — dashboard/plan/settings
- Fallback language is **`en`**. `defaultValue` in `t()` is used only during development; production requires the key to exist in all 15 locales. There is a repeatable Python script at `/tmp/add_agg_keys.py` (used in Round 18) that appends new keys across all locales — reuse the pattern when adding.
- RTL: `i18n/index.ts` calls `I18nManager.forceRTL(...)` for Arabic. Requires app restart to flip layout — we prompt the user with an `Alert` explaining this.

### 4.5 Modal Nav-Bar Overlap Recipe (Android edge-to-edge quirk)

**Problem:** On Android edge-to-edge mode, `useSafeAreaInsets()` returns `bottom: 0` inside a `<Modal>`. Buttons sit under the gesture-nav bar.

**Solution** (applied in `LogEntryModal.tsx`, `CalendarAudit.tsx`, and `(tabs)/index.tsx` quick-log + sort modals):
```tsx
const [keyboardVisible, setKeyboardVisible] = useState(false);
useEffect(() => {
  const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
  const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
  return () => { show.remove(); hide.remove(); };
}, []);
const modalBottomLift = keyboardVisible
  ? Math.max(insets.bottom, 16)
  : Math.max(insets.bottom + 16, 64);
// Apply modalBottomLift as paddingBottom on the modal sheet's inner View
```
When keyboard is open, `KeyboardAvoidingView` handles lifting. When closed, we force 64dp so Save/Cancel always clear the gesture-nav bar. **Do not remove this workaround** until Expo/React Native fixes the insets bug in Modal.

---

## 5. Migrating to a New EAS Account

### 5.1 Step-by-step

1. Create a new Expo account and organisation.
2. Log in: `npx eas-cli login` on your local machine.
3. Open `/app/frontend/app.json`:
   - Change `"owner"` to your new account username (currently `saurabhstuvw`).
   - Change `"extra.eas.projectId"` — delete it, then run `eas init` inside the frontend folder to generate a fresh one.
4. Open `/app/frontend/eas.json`:
   - The three build profiles (`development`, `preview`, `production`) should work as-is. Adjust `resourceClass` if your new plan differs.
5. Set up Android credentials: `eas credentials` → generate a fresh keystore. **Save the keystore backup** — losing it means you cannot update the existing Play Store listing.
6. If reusing the same Play Store listing:
   - Keep `android.package = "com.ganaphhashing.gemslogvault"`.
   - Upload the same keystore to the new EAS account (transfer via `eas credentials`).
7. If starting a fresh listing:
   - Change `android.package` and `ios.bundleIdentifier` to your new namespace.
   - Bump `version` back to `1.0.0`.
8. Build: `eas build --profile production --platform android` (or `--platform all`).
9. Submit: `eas submit --profile production --platform android`.

### 5.2 What NOT to change during migration

- `/app/frontend/services/database.native.ts` — DB schema is production. All the `ALTER TABLE ADD COLUMN` migrations must remain in-place; they are idempotent and preserve backwards compatibility for existing users' data.
- The i18next namespace tree structure — screens hard-code the paths.
- The `gem_logs.amount = unit × qty` contract described in §2.4.
- The Android package name if updating the same listing.

### 5.3 Required Env Vars

`/app/frontend/.env` (Emergent preview only — safe to delete after migration):
```
EXPO_TUNNEL_SUBDOMAIN=gems-vault-preview
EXPO_PACKAGER_HOSTNAME=https://gems-vault-preview.preview.emergentagent.com
EXPO_PUBLIC_BACKEND_URL=https://gems-vault-preview.preview.emergentagent.com
EXPO_USE_FAST_RESOLVER="1"
METRO_CACHE_ROOT=/app/frontend/.metro-cache
```
None of these are secrets. In your new environment you don't need any of them unless you're using a similar tunnel-based preview.

### 5.4 Secrets & Credentials

**Nothing in the codebase is a secret.** The app has no server, no API keys, no OAuth. The only "secret" is the HMAC-SHA256 key generated on first launch and stored in `expo-secure-store` on the device — that's per-install, not per-project.

The EAS token used during Emergent sessions is disposable — generate a fresh one from your new account's Access Tokens page.

---

## 6. Future Roadmap

### 6.1 P1 — Known Bugs Not Yet Fixed

| # | Bug | Location | Notes |
|---|---|---|---|
| 1 | Full multi-day tabular PDF | `services/pdfExport.ts` | Currently PDF uses single-day-style HTML layout even in multi-day mode. Should mirror the `AggregateRow` component with HTML `<table>` per gem. |
| 2 | Pre-existing TypeScript type errors | `components/gem/CalendarAudit.tsx` | `LogStatus` union misses `'cleared'` in 3 comparison spots. Non-blocking. |
| 3 | Modal-lift hook duplication | 3 files | Same keyboard-listener + insets logic copied across `LogEntryModal.tsx`, `CalendarAudit.tsx`, `(tabs)/index.tsx`. Extract to `useModalKeyboardLift()`. |
| 4 | Deprecated `shadow*` style warnings | Various | Expo SDK 54 recommends `boxShadow`. Purely cosmetic warning. |
| 5 | Web-mode `database.ts` / `.web.ts` export parity | `services/database.*` | Round 17 revealed a `getMeta` missing from the web stub → runtime crash on web preview only. Add a TS assert or unit test to enforce that native and web/stub exports stay in sync. |

### 6.2 P2 — Requested Features (backlog)

- **Mini sparkline charts** on each gem's `AggregateRow` (7/30-day trend) — proposed in Round 18.
- **Compare-to-previous-period toggle** in Financial Summary — proposed in Round 17.
- **Tappable Brought Forward breakdown** — tap the BF cell → mini-list of which gems contribute most. Proposed in Round 17.
- **CSV export per gem** — partial code in `services/gemExport.ts`, needs UI wiring in the gem detail Actions tab.
- **Cloud-sync toggle (opt-in)** — user demand exists, but the local-first ethos means this should be an OFF-by-default toggle in Settings, syncing to the user's Google Drive `AppData` folder (not our servers).
- **Widget for Home Screen** — Android app widget showing today's due gems.
- **Onboarding walkthrough polish** — the current WelcomeSplash is functional but not delightful.

### 6.3 P3 — Nice-to-Haves

- Refactor `report.tsx` (~800 LoC) into smaller files: `MasterRow.tsx`, `AggregateRow.tsx`, `MiniMonthPicker.tsx`.
- Move i18n locale files to JSON (currently `.ts` — they parse with `eval()` in the sync test scripts).
- Add a `useHouseReport(houseId, fromDate, toDate)` custom hook that returns `{ periodData, finSummary, doneCount, missedCount, ... }` so the report screen becomes pure JSX.
- End-to-end test suite with Detox or Maestro.

### 6.4 Completed Milestones (context for continuity)

Rounds 1–13 (before Feb 2026): initial MVP, 15-language localisation, Bar Wallet system, gem/house data model, HMAC integrity, PDF export, notifications.

Round 14 (Apr 2026): Sort-Modal "Perfect Layout Recipe" applied to LogEntryModal.
Round 15 (Apr 2026): New brand icon + splash chromatic rim fix + Financial Summary block added to report.
Round 16 (May 2026): Modal nav-bar-overlap fix (LogEntryModal + QuickLog + CalendarAudit), MiniMonthPicker inline calendar, unit-price-vs-total data corruption fix on edit.
Round 17 (May 2026): Recursive amount inflation bug in CalendarAudit fixed. Period-scoped House Report (full-page filter). Brought Forward in Financial Summary. All 15 locales updated for financial-summary keys.
Round 18 (May 2026, this session): Measurement "Missed" notes preserved verbatim. Timezone bug on `today` fixed. Dual-mode Report (MasterRow single-day / AggregateRow multi-day). Penalty cell + updated Net Balance formula. PDF export accepts `fromDate/toDate`. 9 new localisation keys × 15 locales ≈ 135 new translations. EAS preview build queued (`d041aa2a-c173-4fda-a271-0213f711085b`).

---

## 7. Quick Reference — "How do I …?"

| Task | Where to look |
|---|---|
| Add a new field to a gem | `services/database.native.ts` (`ALTER TABLE gems ADD COLUMN …` + `Gem` type), then edit new-gem wizard in `app/(tabs)/index.tsx` |
| Add a new field to a log | `services/database.native.ts` (`gem_logs` migration + `GemLog` type + `upsertGemLog`), then edit save handlers in `CalendarAudit.tsx` + `LogEntryModal.tsx` + `(tabs)/index.tsx` |
| Add a new locale | Copy `i18n/locales/en.ts` → `xx.ts`, translate all keys, register in `i18n/index.ts` |
| Add a new i18n key | Add to `en.ts` (source of truth), then run a script like `/tmp/add_agg_keys.py` to fan out to all 14 other locales |
| Add a new report metric | Extend `finSummary` useMemo in `app/house/[houseId]/report.tsx`, add a `FinStatCell`, mirror in `AggregateRow` + `pdfExport.ts` |
| Add a new gem type (beyond financial/measurement/step) | Extend the `is_financial` / `is_step_tracker` flags into a proper enum column, update every branch in `CalendarAudit.tsx` + `report.tsx` + `pdfExport.ts` |
| Trigger a new EAS build | `EXPO_TOKEN=xxx eas build --profile preview --platform android --non-interactive --no-wait` (from `/app/frontend`) |
| Debug the app locally in Expo Go | `cd frontend && yarn start --tunnel` — if the ngrok URL fails on the user's phone, they need mobile data or a VPN (ngrok is blocked on many Indian carriers) |
| Verify the DB migration works | Delete the app's data on a test device (or use a fresh install), launch — every `ALTER TABLE` is wrapped in try/catch so migration is idempotent |
| Add a new background task | See `services/backgroundStepTask.ts` as the template. Register in `app/_layout.tsx` on boot. |

---

## 8. Contact & Handoff

**Prior maintainer:** Emergent AI agent (E1), sessions handed off via `/app/memory/PRD.md` + `/app/memory/test_credentials.md` (empty — no auth).

**Prior EAS account:** `saurabhstuvw` on expo.dev (personal account, credits tracked per-month).

**Any long-form design discussion, screenshots, or user-facing decisions** live in `/app/memory/PRD.md` — read the changelog section from Round 14 onward for the most recent decisions.

Good luck with the migration. The codebase is small, opinionated, and boring on purpose — every abstraction is there because it was earned by a bug. Don't refactor speculatively; ship features and let refactoring follow evidence.

_— End of Migration Blueprint —_
