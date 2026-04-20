# GemsLogVault — Technical Blueprint
**Generated:** February 2026  
**Version:** Production-Ready (Post P1 Refactor)  
**Platform:** React Native (Expo SDK 54) — Android-first, iOS & Web compatible

---

## 1. Overview

GemsLogVault is a personal finance and habit tracking mobile application. Each tracked commitment is called a **Gem** and is organised into **Houses** (groups). The app runs entirely offline — all data is stored on-device using SQLite. There is no backend server for user data. Financial flow is managed through a **Block-Based Bar Wallet Ledger** enforcing First-Purchased-First-Consumed (FPFC) logic with 3-year block expiry and per-block cryptographic integrity hashes.

---

## 2. Technology Stack

| Layer | Technology | Version |
|---|---|---|
| UI Framework | React Native (Expo) | expo 54.0.33 / react 19.1.0 |
| Navigation | expo-router (file-based) | ~6.0.22 |
| Local Database | expo-sqlite | ~16.0.10 |
| Encryption | crypto-js (AES-256, HMAC-SHA256) | ^4.2.0 |
| Localisation | i18next + react-i18next | ^25.8.14 / ^16.5.6 |
| PDF Export | expo-print | ~15.0.8 |
| Sensors | expo-sensors (Pedometer) | ~15.0.8 |
| Notifications | expo-notifications | ~0.32.16 |
| Background Tasks | expo-task-manager + expo-background-fetch | ~14.0.9 |
| Animations | React Native Animated API | built-in |
| Date Utilities | date-fns | ^4.1.0 |
| File I/O | expo-file-system + expo-sharing + expo-document-picker | latest SDK 54 |
| Secure Storage | expo-secure-store | ~15.0.8 |
| Haptics | expo-haptics | ~15.0.8 |
| Icons | @expo/vector-icons (Feather) | ^15.0.3 |

---

## 3. Architecture

### 3.1 Directory Structure

```
/app/frontend/
├── app/                          # expo-router file-based navigation
│   ├── _layout.tsx               # Root layout (providers, splash, consent)
│   ├── index.tsx                 # Entry redirect to (tabs)
│   ├── +html.tsx                 # Web HTML template
│   ├── about.tsx                 # About / credits screen
│   ├── (tabs)/
│   │   ├── _layout.tsx           # Bottom tab navigator config
│   │   ├── index.tsx             # Home screen (Houses, Gems, QuickLog) [1838 lines]
│   │   ├── settings.tsx          # Settings (theme, language, backup/restore)
│   │   └── wallet.tsx            # Bar Wallet Ledger screen
│   ├── gem/
│   │   ├── new.tsx               # Create / Clone Gem form [1258 lines]
│   │   ├── review.tsx            # Pre-creation review screen
│   │   └── [gemId].tsx           # Gem detail (CalendarAudit, Analytics, ActionHeader)
│   └── house/
│       └── [houseId]/
│           └── report.tsx        # Single-house PDF export screen
│
├── components/
│   ├── LegalConsentModal.tsx     # First-launch legal consent
│   ├── WelcomeSplash.tsx         # Animated onboarding splash
│   ├── charts/
│   │   ├── MeasurementChart.tsx  # Line chart for measurement gems
│   │   └── SparklineChart.tsx    # Mini sparkline in Gem cards
│   ├── debug/
│   │   └── SecurityAuditScreen.tsx  # Hidden debug panel (signature audit, dry-run backup)
│   ├── gem/
│   │   ├── ActionHeader.tsx      # Play / Pause / Stop hold-button controls
│   │   ├── CalendarAudit.tsx     # Calendar grid + running balance + credit reconciliation
│   │   ├── FinancialAnalytics.tsx  # Balance Calculation, stats table
│   │   ├── FrequencySelector.tsx # [EXTRACTED] Frequency type chips + Active Days & Exceptions
│   │   └── OriginalIntent.tsx    # Gem intent visualizer (target vs. actual)
│   ├── modals/
│   │   └── LogEntryModal.tsx     # Full log entry modal (QuickLog, notes, amounts)
│   └── ui/
│       ├── BarMeter.tsx          # Wallet balance meter widget
│       ├── ConfirmModal.tsx      # Reusable confirmation dialog
│       ├── EmptyHouseIcon.tsx    # Empty state illustration (native)
│       ├── EmptyHouseIcon.web.tsx  # Empty state illustration (web)
│       ├── GradientCard.tsx      # Themed gradient card container
│       ├── HoldButton.tsx        # Long-press action button
│       └── HomeHeader.tsx        # [EXTRACTED] App header with BarMeter + Master Report
│
├── services/
│   ├── alarmService.ts           # Notification scheduling (expo-notifications)
│   ├── backup.ts                 # AES-256 export, HMAC dry-run verification, wallet wipe
│   ├── crypto.ts                 # Encryption / decryption primitives
│   ├── database.native.ts        # All SQLite queries (native platform)
│   ├── database.ts               # Platform bridge (routes to native or web)
│   ├── database.web.ts           # SQLite web stub / localStorage fallback
│   ├── gemExport.ts              # Individual Gem PDF generation (localised)
│   ├── overdueNotification.ts    # Overdue detection service (deprecated)
│   ├── pdfExport.ts              # House and Master Report PDF generation
│   └── stepTrackerService.ts     # Android Pedometer integration + background task
│
├── constants/
│   ├── Colors.ts                 # Theme colour palettes
│   ├── FrequencyTypes.ts         # FREQ_OPTIONS definitions + FrequencyType union
│   └── Themes.ts                 # THEMES array (gradients, accent colours)
│
├── hooks/
│   ├── useLanguage.ts            # i18next language switcher hook
│   └── useThemeColors.ts         # Theme-aware colour accessor hook
│
├── store/
│   └── AppContext.tsx            # Global state (wallet, houses, gems, PendingGemData)
│
├── utils/
│   ├── currency.ts               # Rounding, masking, limit checks (MAX 1×10⁹)
│   ├── overdueUtils.ts           # Overdue period calculation helpers
│   ├── periodUtils.ts            # Period bounds, event windows, display dates
│   └── scheduleUtils.ts          # Start weekday, schedule-aware helpers
│
└── i18n/
    ├── index.ts                  # i18next initialisation
    └── locales/
        ├── en.ts                 # English (reference locale)
        ├── hi.ts ar.ts es.ts fr.ts
        ├── zh.ts bn.ts pt.ts ru.ts
        ├── de.ts ja.ts ko.ts
        ├── te.ts ta.ts mr.ts     # 15 locales total
```

---

## 4. Database Schema (SQLite — `gems_master.db`)

### 4.1 Core Tables

#### `houses`
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | 1–15 |
| name | TEXT | |
| description | TEXT | |
| theme_index | INTEGER | Index into THEMES array |
| created_at | TEXT | ISO timestamp |

#### `gems`
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| house_id | INTEGER FK | References houses(id) |
| gem_index | INTEGER | Sort order within house |
| name | TEXT | |
| description | TEXT | Combined description + notes (max 300 chars) |
| amount | REAL | Per-period monetary value |
| quantity | INTEGER | Multiplier |
| penalty | REAL | Missed-period deduction |
| status | TEXT | 'active' / 'paused' / 'stopped' |
| frequency_type | TEXT | 'day','week','fortnight','month','quarter','half-year','year','two-years','custom' |
| is_frequency_on | INTEGER | 0/1 |
| custom_interval_days | INTEGER | Used when frequency_type='custom' |
| skip_weekdays | TEXT | JSON array of integers [0–6] |
| skip_occurrences | TEXT | JSON object {wd: [occ_nums]} |
| start_date | TEXT | YYYY-MM-DD |
| start_time | TEXT | HH:MM (24h) |
| is_alarm_on | INTEGER | 0/1 |
| alarm_sound | TEXT | |
| alarm_uuid | TEXT | expo-notifications identifier |
| is_step_tracker | INTEGER | 0/1 — Android pedometer mode |
| legacy_balance | REAL | Migrated balance from pre-ledger version |
| notes | TEXT | Legacy field (empty in new Gems — merged into description) |
| ch1_enabled | INTEGER | Measurement channel 1 |
| ch1_label | TEXT | |
| ch1_target | REAL | |
| ch2_enabled | INTEGER | Measurement channel 2 |
| ch2_label | TEXT | |
| ch2_target | REAL | |
| pinned | INTEGER | 0/1 |
| sort_order | INTEGER | Manual drag-sort order |
| created_at | TEXT | |

#### `gem_logs`
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| gem_id | INTEGER FK | |
| log_date | TEXT | YYYY-MM-DD |
| status | TEXT | 'completed','missed','skipped','credit','system' |
| amount | REAL | Actual amount logged |
| ch1_value | REAL | |
| ch2_value | REAL | |
| notes | TEXT | |
| created_at | TEXT | |

#### `credit_logs`
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| gem_id | INTEGER FK | |
| credit_date | TEXT | YYYY-MM-DD |
| amount | REAL | |
| notes | TEXT | |
| created_at | TEXT | |

### 4.2 Block-Based Bar Wallet Ledger

#### `bar_purchases`
| Column | Type | Notes |
|---|---|---|
| purchase_id | INTEGER PK | |
| block_size | INTEGER | Number of Bars purchased |
| remaining_bars | INTEGER | Current remaining in this block (FPFC) |
| purchase_timestamp | TEXT | ISO timestamp |
| expiry_date | TEXT | purchase + 3 years |
| integrity_hash | TEXT | HMAC-SHA256(purchase_id + block_size + purchase_timestamp + expiry_date) |

#### `bar_forfeited`
| Column | Type | Notes |
|---|---|---|
| log_id | INTEGER PK | |
| purchase_id | INTEGER FK | |
| amount | INTEGER | Bars forfeited |
| forfeit_timestamp | TEXT | |
| reason | TEXT | 'expiry' / 'manual_wipe' |

#### `wallet` (single-row)
| Column | Type | Notes |
|---|---|---|
| balance | INTEGER | Total available bars (computed from bar_purchases.remaining_bars) |
| reserved | INTEGER | Bars committed to active gems |

#### `step_logs`
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| gem_id | INTEGER FK | |
| log_date | TEXT | YYYY-MM-DD |
| steps | INTEGER | Daily step count from pedometer |
| time_minutes | REAL | Active time in minutes |
| created_at | TEXT | |

---

## 5. Key Subsystems

### 5.1 Block-Based Ledger (FPFC + Expiry)
- **File:** `services/database.native.ts`
- **Logic:** Bar deductions always consume from the **oldest non-expired block first** (FPFC).
- **Expiry:** Any block older than 3 years from `purchase_timestamp` is forfeited during the next reconciliation and recorded in `bar_forfeited` with `reason='expiry'`.
- **Integrity:** Each block carries `integrity_hash = HMAC-SHA256(block_fields, APP_HMAC_KEY)`. The Security Audit screen verifies all block hashes and flags any tampered records.

### 5.2 Secure Backup & Dry-Run Verification
- **File:** `services/backup.ts` + `services/crypto.ts`
- **Format:** `.glv` file — AES-256 encrypted JSON payload.
- **Wallet Wipe:** Before exporting, all Bar Wallet blocks are purged to 0 (recorded as `reason='manual_wipe'` in `bar_forfeited`).
- **Dry-Run:** After writing the file, the export function immediately re-reads and decrypts the file, computes HMAC-SHA256 of the payload, and compares it to a stored pre-encryption checksum. Export is only declared successful if the hashes match.

### 5.3 Android Step Tracker Integration
- **File:** `services/stepTrackerService.ts`
- **Sensor:** `expo-sensors` `Pedometer.watchStepCount()` for foreground live counting.
- **Background Task:** `expo-task-manager` + `expo-background-fetch` (`GEM_STEP_DAILY_COMMIT`) for background accumulation.
- **Sensor-Time Integrity:** Steps only accumulate from the Gem's configured `start_date` and `start_time` onwards. Past-date start configurations are rejected for step tracker gems.
- **Stopped Gems:** When a gem is stopped (`status='stopped'`), the pedometer subscription is immediately cancelled via `stopStepSubscription(gemId)`.

### 5.4 Localisation (i18next — 15 Languages)
- **Languages:** English (en), Hindi (hi), Chinese (zh), Spanish (es), Arabic (ar), French (fr), Bengali (bn), Portuguese (pt), Russian (ru), German (de), Japanese (ja), Korean (ko), Telugu (te), Tamil (ta), Marathi (mr)
- **All UI strings** use `t()` calls — zero hardcoded English text in components.
- **PDF Reports** use `i18n.t()` for all headers, dates, and the mandatory Legal Disclaimer footnote.
- **RTL Support:** `I18nManager.isRTL` is respected for toggle switch thumb positions (Arabic).

### 5.5 PDF Export System
- **Files:** `services/pdfExport.ts`, `services/gemExport.ts`
- **Engine:** `expo-print` (HTML → native PDF).
- **Reports generated:**
  - **Gem Report** — individual Gem history with localised dates and Legal Disclaimer.
  - **House Report** — all Gems in a House with running balances.
  - **Master Report** — all Houses, all Gems, wallet summary + Legal Disclaimer.
- **Legal Disclaimer footnote** (`rp.report_disclaimer` key) appears on ALL report types.

### 5.6 Frequency & Schedule Engine
- **File:** `utils/periodUtils.ts` + `utils/scheduleUtils.ts`
- **Types:** Daily, Weekly, Fortnightly, Monthly, Quarterly, Half-Yearly, Yearly, Two-Yearly, Custom (1–365 days).
- **Skip Logic:** Daily gems support per-weekday on/off toggles and per-weekday occurrence skipping (1st–5th week occurrence). Weekly gems support per-occurrence skipping on the anchor weekday.
- **Validation:** At least 1 active occurrence must remain across all active weekdays (enforced by `FrequencySelector` component).
- **Period Bounds:** `getPeriodBounds()` computes the current period start/end for any frequency, accounting for skip rules and custom intervals.

---

## 6. Component Responsibilities

| Component | Responsibility | Lines |
|---|---|---|
| `index.tsx` | Home screen: Houses, Gem cards, QuickLog modal, universal search, sort | 1838 |
| `new.tsx` | Create / Clone Gem: all form fields, validation, step tracker setup | 1258 |
| `CalendarAudit.tsx` | Analytics tab: calendar grid, running balance, credit reconciliation | ~1400 |
| `FrequencySelector.tsx` | Frequency type chips + custom interval + Active Days & Exceptions | 331 |
| `HomeHeader.tsx` | App header: title, Master Report button, BarMeter, integrity warning | 81 |
| `ActionHeader.tsx` | Play/Pause/Stop hold-buttons with "Hold to Edit/Resume" localisation | ~150 |
| `OriginalIntent.tsx` | Original intent visualizer (target vs actual progress gauge) | ~200 |
| `FinancialAnalytics.tsx` | Balance Calculation table, lifetime stats, charts | ~400 |
| `LogEntryModal.tsx` | Full log entry modal: amounts, channels, notes, credit entry | ~300 |
| `SecurityAuditScreen.tsx` | Hidden debug panel: block signature audit, backup dry-run | ~250 |

---

## 7. State Management

### 7.1 Global State (`store/AppContext.tsx`)
| State | Type | Description |
|---|---|---|
| `wallet` | `{ balance, reserved }` | Live bar wallet totals |
| `houses` | `House[]` | All houses for current user |
| `gems` | `Gem[]` | All gems across all houses |
| `selectedHouseId` | `number \| null` | Active house tab |
| `dbIntegrity` | `boolean` | Result of last HMAC integrity check |
| `loading` | `boolean` | Initial DB load flag |
| `pendingGemData` | `PendingGemData \| null` | Form data passed from `new.tsx` → `review.tsx` |

### 7.2 Local State (key screens)
- `index.tsx`: `periodStatuses`, `displayStatuses`, `stepCounts`, `sortField/Dir`, `gemEditMode`, `isSearchFocused`, `globalGems`
- `new.tsx`: All gem form fields (15+ state variables), delegating frequency/skip state down to `FrequencySelector`

---

## 8. Security Model

| Concern | Implementation |
|---|---|
| Backup file encryption | AES-256-CBC via `crypto-js` |
| Backup integrity | HMAC-SHA256 dry-run post-export verification |
| Ledger tamper detection | Per-block HMAC-SHA256 integrity hash |
| Wallet wipe on backup | All bar blocks purged before export (recorded in `bar_forfeited`) |
| Sensitive keys | `APP_HMAC_KEY` stored in `expo-secure-store` |
| Production logging | Zero `console.log/warn/error` calls in production code |

---

## 9. Localisation Key Namespaces

| Prefix | Screen / Component |
|---|---|
| `gn.*` | Create New Gem (`new.tsx`) |
| `dp.*` | Home Dashboard (`index.tsx`) |
| `gs.*` | Gem Settings / Detail (`[gemId].tsx`) |
| `ca.*` | Calendar Audit / Step Tracker |
| `fa.*` | Financial Analytics |
| `rp.*` | PDF Report strings |
| `sp.*` | Settings Page |
| `nav.*` | Bottom Tab Navigator labels |
| `gr.*` | Gem Review screen |
| `ah.*` | Action Header |
| `bk.*` | Backup / Restore |
| `wl.*` | Wallet screen |

---

## 10. Production Readiness Status

| Item | Status |
|---|---|
| `console.log/warn` stripped | ✅ Complete |
| `babel-plugin-transform-remove-console` in devDeps | ✅ Present |
| FrequencySelector extracted | ✅ `/components/gem/FrequencySelector.tsx` |
| HomeHeader (Wallet) extracted | ✅ `/components/ui/HomeHeader.tsx` |
| All 15 locales maintained | ✅ Parallel updates applied throughout |
| Legal Disclaimer on all PDFs | ✅ All 3 report types |
| HMAC dry-run on backup | ✅ Implemented |
| Wallet purge on backup | ✅ Implemented |
| Android permissions | ⚠️ Verify `ACTIVITY_RECOGNITION` in `app.json` on device |
| Production APK build | ⏳ Pending (`eas build --platform android`) |

---

## 11. Known Limitations / Future Work

| Item | Priority | Notes |
|---|---|---|
| "Send Gem" via Messaging | P2 | Share Gem snapshot JSON for import by another user |
| Quick Date Presets | P2 | Preset bar on custom date range modal |
| `CalendarAudit.tsx` decomposition | P3 | ~1400 lines; candidates: CalendarGrid, RunningBalanceTable, LegendRow |
| iOS build & testing | P2 | App currently Android-first; iOS not tested end-to-end |
| EAS Build pipeline | P1 | `eas.json` config needed for CI/CD |

---

*This blueprint was auto-generated from the live codebase. Last updated: February 2026.*
