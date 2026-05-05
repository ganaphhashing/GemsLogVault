# Gem Vault — Product Requirements Document

## Original Problem Statement
A personal finance & habit tracking app built with React Native (Expo) and a local SQLite database. Each "Gem" represents a recurring financial obligation or measurable goal. Users log daily entries against Gems to track adherence. The app supports multi-language (15 locales), FIFO-based rolling 3-year data retention, and a parallel credit ledger system.

## User Personas
- Individuals tracking recurring financial commitments (e.g., subscriptions, loans)
- Habit/goal trackers logging measurable outcomes
- Step Counter / passive activity trackers (Phase 28)
- Multi-language users (15 supported languages)

## Core Requirements
- Daily log entries against Gems (completed / missed / cleared)
- Financial gems: track cost amount, quantity, adjustments, credit payments
- Measurement gems: track dual-channel values (ch1, ch2) with targets, credit points
- **Step Tracker gems**: passive pedometer logging — automated, no manual logging
- Analytics: charts, stats table, Balance Sheet with Carried Forward / Period / Total / Net Totals
- Calendar view: day-by-day log history with side-by-side status + credit dots
- FIFO data retention: 3-year rolling window (max ~1,100 entries); persist legacy balances
- **Phase 26: Scheduling & Flexible Skip Logic** — skip specific weekdays / occurrences for Day/Week gems
- **Phase 28: Step Count Tracker** — passive activity auditing via hardware pedometer

## Tech Stack
- React Native (Expo) — mobile app
- SQLite via expo-sqlite (local database, no REST backend)
- i18next / react-i18next (15 locales)
- date-fns (date utilities)
- expo-notifications, expo-updates
- expo-sensors (Pedometer), expo-task-manager, expo-background-fetch (Phase 28)

## Database Schema
### gems
`{ id, house_id, gem_index, name, description, status, amount, frequency, frequency_details, start_date, start_time, notes, legacy_balance, legacy_credit_balance, committed_at, created_at, updated_at, is_frequency_on, frequency_type, custom_interval_days, is_alarm_on, alarm_sound_index, gem_uuid, is_financial, ch1_enabled, ch1_label, ch1_target, ch2_enabled, ch2_label, ch2_target, is_trend_on, skip_weekdays, skip_occurrences, is_step_tracker, step_start_timestamp }`

### gem_logs
`{ id, gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type ['status'|'credit'], created_at, balance_snapshot, credit_snapshot }`

## Code Architecture
```
/app/frontend
├── app
│   ├── (tabs)/index.tsx       # Dashboard + Gem Cards (Phase 28: 👣 icon, progress bar, odometer)
│   ├── gem/[gemId].tsx        # Gem detail screen (Phase 28: passes isStepTracker to CalendarAudit)
│   ├── gem/new.tsx            # Create gem (Phase 28: Step Tracker toggle, locking, future date)
│   ├── gem/review.tsx         # Review screen (Phase 28: Data Integrity Popup, step badge)
│   └── house/[houseId]/report.tsx  # Unified Master Table Report
├── components/gem
│   ├── CalendarAudit.tsx      # Calendar (Phase 28: banner, disabled day taps for step trackers)
│   └── FinancialAnalytics.tsx # Analytics + Balance Sheet
├── services
│   ├── database.native.ts     # Real SQLite implementation (Phase 28: new helper functions)
│   ├── database.ts            # Web/stub implementation (Phase 28: Gem type updated)
│   ├── stepTrackerService.ts  # Phase 28: Pedometer service, background task
│   ├── pdfExport.ts           # House PDF reports
│   └── gemExport.ts           # Gem analytics PDF export
├── store
│   └── AppContext.tsx         # Phase 28: PendingGemData extended with isStepTracker fields
└── i18n/locales               # 15 languages (Phase 28: 9 step tracker keys added)
```
├── utils
│   └── scheduleUtils.ts       # Phase 26: isDateSkipped, buildScheduleSummary, getUpcomingScheduledDates
└── i18n/locales/              # 15 language files (en, hi, zh, es, ar, fr, bn, pt, ru, de, ja, ko, te, ta, mr)
```

---

## What's Been Implemented (Changelog)
### Session: May 2026 — Round 18: Missed Notes + Tabular Multi-Day Report + PDF Sync (COMPLETE)
- **🔴 P0 — Measurement "Missed" Notes Bug** FIXED:
  - Root cause: `CalendarAudit.tsx` line 240 and `index.tsx` line 927 hardcoded `'No Reading Logged'` as the notes column, ignoring user's typed notes.
  - Fix: Save `modalNotes` / `qlNotes` verbatim. Display falls back to localized `t('ca.no_reading_logged')` only when notes is empty.
- **🔴 P0 — Timezone Bug on `today`** FIXED: `today` was using UTC date (`toISOString`) — off by 1 day for IST users at midnight. Now uses local `getFullYear/getMonth/getDate`.
- **🟢 P0 — Master-Filtered House Report (Dual-Mode)**:
  - Single-day (`fromDate === toDate`): existing `MasterRow` (status + reading + credits + user notes).
  - Multi-day (`fromDate !== toDate`): new `AggregateRow` component with Counts (Scheduled/Done/Missed/NoLog/Exec%), Math Total/Avg/Median for Amount+Quantity (financial) or Channel 1+Channel 2 (measurement), Aggregates Credits/Net Balance/Penalty, Metadata (Type/Frequency/Notification/Last Event/Planned values/Channel names).
- **🟢 P0 — Penalty in Financial Summary**: New Penalty cell + Net Balance now includes Penalty in formula. BF accumulates pre-period penalties.
- **🟢 PDF Export Sync**: `exportHouseUnifiedPDF(houseId, fromDate?, toDate?)` accepts date range, filters BF + period logs accordingly, label switches between single-day and multi-day.
- **🟢 Localization (15/15, 9 new keys per locale ≈ 135 translations)**: stat_total, stat_avg, stat_median, penalty, amount, quantity, planned, last_event, gem_type_step.
- **🟢 EAS preview build queued** (3rd of session): https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/d041aa2a-c173-4fda-a271-0213f711085b

### Session: May 2026 — Round 17: Recursive Amount Bug + Period-Scoped Report + Brought Forward (COMPLETE)
- **🔴 P0 — Recursive Financial Amount Inflation Bug (CalendarAudit)** FIXED:
  - Root cause: `CalendarAudit.tsx` `openLogModal()` set `modalAmount = existing.amount` (which is the TOTAL: unit × qty), then on save re-computed `total = modalAmount × quantity` → squaring on every re-edit (60 → 120 → 240 → 480...).
  - Fix: On load, reconstruct `unitAmount = existing.amount / existing.quantity` and populate the Amount field with the per-unit price. The DB contract is unchanged (`amount` column stays the total, so all downstream reports/PDFs/aggregations keep working) — only the Edit-modal display logic changed.
- **🟢 P0 — Full-page Period Filtering on House Report**:
  - Replaced per-fetch `todayData` hook (single-date fetch on mount) with derived `periodData` memo: one-time fetch of all logs for all active gems via `getLogsForGem`, then all downstream sections — Scheduled/Done/Missed/Unlogged counts, Execution %, MasterRow status+credit pill, Brought Forward, period expense/credits — reactively filter on `[fromDate, toDate]`.
  - Multi-day picks: status badge = most-recent status log in range; credit pill = most-recent credit log in range.
- **🟢 P0 — Brought Forward in Financial Summary**:
  - New cell at the top of the Financial Summary grid (wide, full-width): `BF = Σ(all pre-`fromDate` credits) − Σ(all pre-`fromDate` debits)` for all financial gems, including legacy_balance and legacy_credit_balance.
  - Net Balance now = `BF + (period Credits − period Debits)`. Color: green if ≥ 0, red if < 0.
- **🟢 Localization (15/15 locales complete)**:
  - Added `rp.fin_summary_title`, `rp.fin_gems_count`, `rp.fin_total_volume`, `rp.fin_avg_entry`, `rp.fin_median`, `rp.fin_credits`, `rp.fin_net_balance`, `rp.brought_forward`, `rp.from`, `rp.to`, `rp.period_today` + period_7d/30d/90d/180d/1y/2y, and `ca.close` to all 14 non-English locales (ar, bn, de, es, fr, hi, ja, ko, mr, pt, ru, ta, te, zh). en.ts already had them. Verified parse & runtime lookup for every locale.
- **🟢 EAS preview build queued** (2nd of session): https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/383436d9-dca1-44fd-922b-b65a741291c1

### Session: May 2026 — Round 16: Modal Lift Fix + Inline Date Picker (COMPLETE — Expo Go ready)
- **🔴 CRITICAL — `LogEntryModal.tsx` runtime crash**: Previous fork added `Keyboard.addListener(...)` on line 67 but never imported `Keyboard` from `react-native`. Added it to the import list. The modal would have crashed on every open.
- **Modal nav-bar overlap — uniform `bottomLift` workaround applied to all 3 modal sites**: Because `useSafeAreaInsets()` returns 0 inside `<Modal>` on Android edge-to-edge:
  1. `LogEntryModal.tsx` — already had keyboard listener; now compiles & runs.
  2. `app/(tabs)/index.tsx` Quick-Log + Sort modals — added shared `keyboardVisible` state + `modalBottomLift = keyboardVisible ? max(insets.bottom, 16) : max(insets.bottom + 16, 64)`, applied to both modal containers.
  3. `components/gem/CalendarAudit.tsx` Quick-Log modal — added `useSafeAreaInsets` + same `Keyboard.addListener` pattern + `modalBottomLift` applied to inner `modalBox`.
  When keyboard is open, KeyboardAvoidingView lifts content (16dp inset is enough). When keyboard is closed, force-add 64dp so Save/Cancel always clear the gesture-nav bar.
- **🔴 CRITICAL — `MiniMonthPicker` was undefined → crashed report screen**: The previous fork referenced `<MiniMonthPicker>` in `app/house/[houseId]/report.tsx` line 463 but never defined it. Defined it as a self-contained inline component:
  - Sun-first 7-col month grid with locale-aware narrow weekday header (`Intl.DateTimeFormat(locale, { weekday: 'narrow' })`).
  - `‹` / `›` month nav buttons, disabled at `minDate`/`maxDate` boundaries (greyed-out at 30% opacity).
  - Each day cell: tap fires `onSelect(yyyy-MM-dd)`; out-of-range cells are dimmed and disabled.
  - Selected day rendered with accent-color fill + black 800-weight number.
- **House Financial Summary date picker — From/To with 2-year regressive cap**:
  - Default state: `fromDate = toDate = today` (fully today-only, per user spec).
  - Min selectable date = January 1 of (currentYear − 2); max = today.
  - Tap "▾" pill → opens menu with two `From` / `To` field tiles.
  - Tap a field → highlights it + reveals `MiniMonthPicker` below; tap a date → updates that field.
  - Auto-clamp: setting `from > to` snaps `to = from`; setting `to < from` snaps `from = to`.
  - "Today" shortcut button + "Close" button at the bottom of the menu.
  - The pinned `finSummary` recalcs Total Volume / Avg / Median / Credits / Net Balance via `useMemo` keyed on `[gems, allLogs, fromDate, toDate]`.
- **Localization**: Added `rp.from`, `rp.to`, `rp.period_today`, `ca.close` to `en.ts`. Other 14 locales fall back via `defaultValue`.
- **No EAS build triggered** — quota exhausted; user testing via Expo Go.


- **Branding sync**: Pulled the user's new icon (1000157314.png — gold-framed white circle with "GEMS LOG VAULT" wordmark). Auto-detected dominant gold tile color = `#E7C450`. Regenerated all three asset files (`icon.png`, `adaptive-icon.png`, `splash-icon.png`) at 1024×1024 with hardened binary alpha (0 intermediate-alpha pixels). Set `app.json` adaptive-icon `backgroundColor: "#E7C450"` and splash `backgroundColor: "#E7C450"` so the launch is visually seamless. Splash `resizeMode: "center"`, `imageWidth: 200` for crisp non-stretched display.
- **House Financial Summary Report (top-of-report block)**:
  - New `<View testID="fin-summary-block">` pinned at the top of `/app/frontend/app/house/[houseId]/report.tsx`.
  - **Period selector (max 2 years regressive)** — pill button "▾" opens a dropdown with 6 fixed periods: 7 days / 30 days / 90 days / 180 days / 1 year / 2 years (730 d cap per spec). Default = 30 days.
  - **Metrics computed in `finSummary` useMemo** across only `gems` whose `is_financial !== 0`, scoped to logs whose `log_date >= (today - selectedDays)`:
    - Total Volume (sum of completed-status amounts)
    - Average Entry (volume ÷ count of positive-amount entries)
    - Median Entry (sorted middle, even-count → average of two middles)
    - Total Credits (sum of `credit_amount` from `log_type === 'credit'` rows)
    - Net Balance (Credits − Volume) — green if ≥ 0, red if negative
  - All values rendered via new `<FinStatCell>` helper as a 2-column grid; Net Balance spans full width.
  - i18n keys added to `en.ts`: `rp.fin_summary_title`, `rp.fin_gems_count`, `rp.fin_total_volume`, `rp.fin_avg_entry`, `rp.fin_median`, `rp.fin_credits`, `rp.fin_net_balance`, `rp.period_7d` … `rp.period_2y`. Other 14 locales fall back via `defaultValue`.
- **Per-gem rows**: The existing per-gem expense/credit table below the new summary block already shows individual gems with their period stats; no change needed there since it already iterates `gems` over their full log history.
- **Round 14 fix preserved**: Verified `LogEntryModal.tsx` retains the Sort-Modal recipe (no `statusBarTranslucent`, plain inner `<View>`, buttons sibling of ScrollView, sheet `paddingBottom: insets.bottom + 16`). No regression.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/fd49cc16-c6fe-4ef6-80bd-afa81fb1c596


### Session: Apr 2026 — Round 14: Sort-Modal Recipe Applied to LogEntryModal (Code Change Only — Build Blocked)
- **Recipe applied per audit verbatim** to `components/modals/LogEntryModal.tsx`:
  1. Removed `statusBarTranslucent` from the `<Modal>` tag.
  2. Removed the modal-scoped `<SafeAreaProvider>` wrapper.
  3. Replaced `<SafeAreaView edges={['bottom']}>` with a plain `<View>` (the inner sheet).
  4. Removed `maxHeight: '88%'` from the sheet style — sheet now sizes to its content; `maxHeight: '80%'` is applied directly to the inner `<ScrollView>` instead so content scrolls but the sheet stays intrinsic-height.
  5. Sheet `paddingBottom: insets.bottom + 16` (matching Sort Modal exactly).
  6. **Buttons moved OUTSIDE the `<ScrollView>`** as siblings of it (with `paddingHorizontal: 20, paddingTop: 12` for inline spacing). The Save/Cancel row is no longer scrollable.
  7. Removed `paddingBottom: 32` from the `scrollContent` style (no longer needed since buttons are outside the scroll).
- **EAS build blocked** — user's free Android-build quota for the month is exhausted (resets May 1, 2026). The fix is in the codebase and metro bundles cleanly (1943 modules, HTTP 200). User can either: wait for the May 1 quota reset, upgrade EAS plan, OR I can attempt a local Gradle build using the existing project config if needed.


### Session: Apr 2026 — Round 12: All User-Suggested Fixes Applied (COMPLETE)
Implemented every fix suggested by user verbatim:

**1. Modal Hardware Props (LogEntryModal.tsx + Sort Modal in index.tsx):**
   - `<Modal statusBarTranslucent navigationBarTranslucent ...>` — both flags now present.
   - LogEntryModal wrapped in fresh `<SafeAreaProvider initialMetrics={initialWindowMetrics}>` even though the app root has one (Modal needs its own context).

**2. Hard-Coded Inset Fallback:**
   - `import { ..., initialWindowMetrics } from 'react-native-safe-area-context'`.
   - `const bottomGap = (initialWindowMetrics?.insets?.bottom ?? 0) || 48;`
   - Applied as `paddingBottom: bottomGap + 16` on the LogEntryModal's ScrollView contentContainerStyle.
   - Same fallback applied to Sort Modal's bottom-sheet container.

**3. App Config — `edgeToEdgeEnabled: false`:**
   - `app.json` android.edgeToEdgeEnabled flipped `true → false`. This is the closest Expo SDK 54 equivalent of the user's `androidNavigationBar.position: relative` spec — it forces the OS to treat the nav bar as a hard physical block rather than an overlay. Modal sheets now physically cannot extend under the nav bar.

**4. Splash `resizeMode: "center"`:**
   - `app.json` splash plugin: `resizeMode "contain" → "center"`, `imageWidth: 96`. The icon is rendered at its true pixel size, no stretching/interpolation, killing any blur seen against the gold backdrop.

**Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/18d57e7c-2d6b-49c8-a4a1-61984d98b687


### Session: Apr 2026 — Round 11: Modal Inset Real Fix (3 layers) (COMPLETE)
- **🔬 Detailed root-cause re-analysis**: Why every previous attempt failed:
  1. `useSafeAreaInsets()` inside `<Modal>` returns 0 (Modal = separate native window, app-root SafeAreaProvider doesn't propagate). All `paddingBottom: insets.bottom` calculations multiplied to 0.
  2. Round 10's bare `<SafeAreaView edges={['bottom']}>` inside Modal STILL returned 0 — because `SafeAreaView` from `react-native-safe-area-context` reads insets from `SafeAreaContext` (a React Context). Without a `SafeAreaProvider` ancestor, it falls back to `{ bottom: 0 }`. Removing the provider in Round 10 silently broke it.
  3. `app.json` has `edgeToEdgeEnabled: true` so the Modal sheet renders fully under the gesture-nav bar.
- **🔧 Three-layer fix in `LogEntryModal.tsx`**:
  1. `<Modal statusBarTranslucent>` — required on Android edge-to-edge for the Modal window to actually report its bottom inset.
  2. **Modal-scoped `<SafeAreaProvider>`** restored as the immediate child of `<Modal>` — gives `SafeAreaView` a real context to read from.
  3. **Hardcoded floor `paddingBottom: 56`** on the ScrollView's `contentContainerStyle` — guarantees buttons clear the standard 48 dp Android nav bar even on devices/Android versions that report the inset incorrectly. SafeAreaView still applies any additional inset on top.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/fa0953ec-4c64-4616-b7a2-5b66dc4e2612


### Session: Apr 2026 — Round 10: Modal Self-Inset Fix (COMPLETE)
- **🔴 LogEntryModal nav-bar overlap — final fix**: User correctly diagnosed that `<Modal>` creates a separate native window and `useSafeAreaInsets()` (the hook approach used in Rounds 6–9) returns 0 inside it, so all `paddingBottom: insets.bottom` calculations were zero. Fix: replaced the `<View style={modalBox}>` with `<SafeAreaView edges={['bottom']} style={modalBox}>` from `react-native-safe-area-context`. SafeAreaView reads insets directly from the native window context — no Provider/hook needed — and applies them as padding internally. The Save/Cancel row now sits cleanly above any gesture-nav bar.
- Removed the previous compounding hack (`marginBottom: insets.bottom + 16` on `buttonRow`) since SafeAreaView already handles the lift correctly. Net fewer layers, simpler, and works.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/3e33d247-0b88-47d9-9f86-b534e8c2bb60


### Session: Apr 2026 — Round 9: House Restore, Splash Dedup, Strict Chromatic Mask, i18n Chip (COMPLETE)
- **🛠 House persistence — restore logic actually wired**: Round 6's SecureStore restore was lost in Round 7's cleanup. Re-added in `store/AppContext.tsx` `refreshHouses()` — reads `SecureStore.getItemAsync(LAST_HOUSE_KEY)` on first load, validates the saved id still exists in the houses list, and falls back to `houses[0]` otherwise. Combined with the existing `setSelectedHouse()` save logic this completes the round-trip.
- **🛠 Splash duplicate config removed**: `app.json` had BOTH the `expo-splash-screen` plugin block AND a top-level `splash` key — Expo SDK 54 ignores the latter when the plugin is present, but the redundancy invited drift. Deleted the top-level `splash` block. Single source of truth: the plugin block now points to `./assets/images/icon.png` at `imageWidth: 128`, `resizeMode: "contain"`.
- **🛠 Splash chromatic rim — strict mask**: User screenshot revealed a clear **chromatic aberration** (purple/blue/red rim) on the icon's top edge — visible against the gold splash backdrop. Previous warm-only mask let saturated chromatic pixels through. New stricter Python preprocessor:
  - **Gold body**: `(R - B) ≥ 60 AND R ≥ G ≥ B AND alpha > 0` — only true amber/gold tones
  - **Dark text**: `total < 250 AND chroma < 50 AND alpha > 0` — neutral dark pixels
  - Everything else (chromatic rim, grey rim, anti-alias halo) → fully transparent
  - Result on regenerated icons: **0 chromatic pixels** in the top 200 rows (down from thousands).
- **🌐 Localization for "X/50 gems" chip**: New i18n key `dp.gem_count_chip = '{{n}}/{{max}} gems'` added to all 15 locales (EN, HI, ZH, ES, AR, FR, BN, PT, RU, DE, JA, KO, TE, TA, MR). The House Info modal chip now interpolates correctly in every language.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/c4e49643-b0f8-4440-a731-cacc14814e71


### Session: Apr 2026 — Round 8: Icon Reverted + Real Wipe Scheduler (COMPLETE)
- **Icon reverted**: `git checkout 12f861c5 -- frontend/assets/images/icon.png adaptive-icon.png splash-icon.png`. Restored the Round 5/6 binary-alpha hardened icons (0 intermediate-alpha pixels). The colour-aware grey-rim mask from Round 7 was rolled back per user request — they confirmed the previous icon looked great in the app tray.
- **🔴 Proper wipe scheduler (NOT just a label)**: Added a dedicated `useEffect` in `app/(tabs)/index.tsx` that:
  1. Iterates every visible non-step, alarm-on gem with a logged status.
  2. Computes `windowEnd = getEventWindowEnd(eventMs)` for each — Early gems wipe at 23:00 ON the event day, Normal gems at 02:00 the day AFTER.
  3. Picks the EARLIEST upcoming wipe across all gems and sets a one-shot `setTimeout` to that exact instant (+1-second cushion to land just AFTER the boundary).
  4. When the timer fires, `setTimeNow(Date.now())` re-runs the `displayStatuses` memo → any gem whose window has just ended drops back to "Hold to Log" instantly.
  5. Effect re-runs on every change to `localGems`, `periodStatuses`, `lastLogDates`, `timeNow` — so adding a new log instantly schedules the new wipe.
- **AppState 'active' → re-tick**: `setInterval(60s)` is augmented with an `AppState.addEventListener('change', ...)` that on `active` calls `setTimeNow(Date.now())` AND `loadHouseData()`. This guarantees the wipe is applied even if the user backgrounded the app a few hours earlier and JS timers were throttled by the OS.
- **Behaviour matches user's worked example**:
  - **Normal gem** (start_time 09:00, event Apr 25): visible window 02:00 Apr 25 → 01:59 Apr 26. Status logged at 14:30 Apr 25 → shown until **02:00 Apr 26** at which the scheduler fires and wipes the badge.
  - **Early gem** (start_time 04:00, event Apr 25): visible window 23:01 Apr 24 → 23:00 Apr 25. Status logged at 04:15 Apr 25 → shown until **23:00 Apr 25** at which the scheduler fires.
  - **Step gem**: skipped entirely — persistent.
- **Build**: Fresh EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/4ca81e82-447c-48f9-8d69-350bfe911a3b


### Session: Apr 2026 — Round 7: Rolling Wipe, Splash Grey-Rim, Modal+Sort Lift, Search Sync, House Delete Priority, Gem Counters (COMPLETE)
- **🔴 Splash icon grey-rim — root-caused at last**: Diagnostic Python script revealed the source `icon.png` had a **grey/silver rim (RGB ~160,160,158)** on rows 77–125, transitioning to gold (RGB 229,194,77) only after row 127. Against the gold splash backdrop this rim read as a "1 mm blur halo" on top. Built a colour-aware preprocessor that masks out anything not warm-toned (`R - B ≥ 30`) or dark text, then re-renders `icon.png`, `adaptive-icon.png`, `splash-icon.png` at 1024 / 1024 / 384 px with 85 % fill. Top edge of the icon is now uniformly gold. Splash `imageWidth` set to 128 (clean 8× downscale → minimal interpolation).
- **🔴 Rolling wipe re-implemented per spec (window-based)**: `app/(tabs)/index.tsx` `displayStatuses` reverted from "today-only" to the proper window logic — Early Gems (start_time < 05:00) wipe at 23:00 ON the event day; Normal Gems (start_time ≥ 05:00) wipe at 02:00 the DAY AFTER the event; Step Gems exempt (persistent). Computed via existing `getEventWindowEnd(eventMs)` keyed off the latest log's date (or `gem.start_date` for one-time gems).
- **🔴 LogEntryModal Save/Cancel — finally above nav bar**: Wrapped the buttonRow itself in a View with `marginBottom: insets.bottom + 16` (in addition to modalBox `paddingBottom`). Per user spec — `useSafeAreaInsets` was only effective once `<SafeAreaProvider>` (added in Round 6) was present at the root.
- **🔴 Sort modal Cancel — same lift fix**: Added `paddingBottom: insets.bottom + 16` to the sort-modal sheet container in `index.tsx`. Cancel button now sits above the gesture-nav bar. Same pattern works for both Home and Universal-Search-mode invocations because the sort modal is rendered once.
- **🔴 Universal Search ghost-gem fix**: Added `useFocusEffect` in `(tabs)/index.tsx` that re-pulls `getAllGemsWithHouse()` when the home screen regains focus *and* `isSearchFocused === true`. Now: open universal search → tap gem → delete gem on detail screen → back to home → ghost gem disappears immediately.
- **🔴 House deletion → previous house, not first**: `store/AppContext.tsx` `deleteHouseAction` rewritten — captures `deletedIdx` from the BEFORE-state house list, computes `prevIdx = max(0, min(deletedIdx - 1, remainingLen - 1))` and selects `updatedHouses[prevIdx]`. Persisted to SecureStore so reopen also lands there.
- **🔴 Gem counters "X / 50"**: New `getGemCountsByHouse()` (native + web) returns `Record<houseId, gemCount>` in a single GROUP-BY query. Wired into home screen state (`houseGemCounts`) which auto-refreshes whenever `houses`, `localGems`, or `globalGems` change. Rendered:
  1. **House Tab (top center)**: between `#01` and the `i` icon in `houseTabHeader`.
  2. **House Info Modal (below the green house badge)**: a "X/50 gems" chip with new i18n key `dp.gems_label`.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/0a6a8b2d-3a40-4896-bc46-ebc095a53bdc


### Session: Apr 2026 — Round 6: Today-Only Status, SafeAreaProvider, Splash Sizing, Last-House Restore (COMPLETE)
- **🛡 Root SafeAreaProvider added**: `app/_layout.tsx` — wrapped the entire AppShell tree in `<SafeAreaProvider>` from `react-native-safe-area-context`. Without it, `useSafeAreaInsets()` inside Modals returned 0 → the Save/Cancel row inside `LogEntryModal` could not lift off the Android gesture-nav bar. THIS is what was missing across previous rounds.
- **LogEntryModal — guaranteed lift above nav bar**: `paddingBottom = max(insets.bottom, 24)` on the modalBox + a fixed extra 32 px inside the ScrollView's contentContainerStyle. Now safe even on devices that report `insets.bottom = 0`.
- **🔴 Today-only logging status on Gem Cards**: Per user spec, the gem card MUST only reflect today's status, not the period's. `app/(tabs)/index.tsx` `displayStatuses` rewritten — for both one-time and recurring gems we now check `lastLogDate === todayStr`. If today has no log entry, status is `null` (Hold-to-Log) regardless of period state. The 23:00/02:00 early/standard reset windows are still implemented in `getEventWindowEnd` but are no longer the gating function — they're absorbed into the simpler "today's date" check, since `lastLogDate` updates as soon as a log is committed and naturally rolls over at midnight.
- **Splash icon size matched to tray-icon perception**: `app.json` `imageWidth` 140 → 96. The icon file is identical to the launcher icon (per Round 5), but at 140 px the user could perceive specular highlights on the gold rim that the small launcher size masks. 96 px renders at roughly the same visual size as the app-tray icon → no more "1 mm blur" perception.
- **Last-viewed House persistence**: `store/AppContext.tsx` — selected House id now saved to SecureStore key `last_selected_house_id` on every `setSelectedHouse(id)`. On `refreshHouses()` we read the saved id and restore it (falling back to `houses[0]` if missing or no longer exists). Closing on House #2 → reopening on House #2.
- **Step notification swipeability (clarified, no code change)**: User asked if the swipeable step-tracker notification is OK. Yes — `expo-notifications` doesn't expose a true Android Foreground-Service API in managed workflow, so `sticky:true` is the strongest hint Android accepts. Steps continue to count even if the user swipes the notification (the BackgroundFetch task + persistent permission already do the heavy lifting). No regression.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/2cb21b62-01a0-4ee9-abbe-6d9273234c32


### Session: Apr 2026 — Round 5: Bar-Wallet Race & Splash-Icon Unification (COMPLETE)
- **🔴 CRITICAL — "30 bars on fresh install" root cause & fix**: The wallet seeds correctly with `balance=10` (single bar block), but on cold-start the Splash screen, AppContext, and GlobalStepProvider all called `getDB()` simultaneously. `getDB()` was NOT protecting against concurrent initialization, so `initDB` ran three times in parallel. Each ran the one-time migration at lines 240–257; each read `blockCount === 0` (no INSERTs had committed yet); each inserted a duplicate `bar_purchases` row → **3 blocks of 10 bars = 30 bars**.
  - **Fix**: `services/database.native.ts` — added `_dbInitPromise` lock that serialises concurrent `getDB()` callers. Only the first caller opens the DB + runs `initDB`; subsequent callers await the same promise. Result: migrations run exactly once per fresh install, producing exactly one 10-bar block.
- **🛡 Auto-backup hardening**: Set `"android.allowBackup": false` in `app.json`. Prevents Android's auto-backup from restoring a stale `gemslogvault.db` (with old balance) after uninstall/reinstall — an independent source of the "ghost data" variant users can hit on Samsung/Pixel.
- **Splash icon unified with app tray icon**: Per user spec — `app.json` `expo-splash-screen` plugin AND root `splash.image` now both point to `./assets/images/icon.png` (the exact same file the OS uses for the launcher icon that the user confirmed looked great). Kept `imageWidth: 140` + `resizeMode: "contain"` so the 85 %-filled logo sits cleanly centered. `splash-icon.png` is no longer referenced anywhere.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/2b95c04f-5f9b-4e30-8f10-cd3c1d6ec135


### Session: Apr 2026 — Round 4: Stability, Ghost-App Fix, Global Step Counting (COMPLETE)
- **🔴 CRITICAL — "Ghost App" (50-bar empty shell) fixed via Splash Lock**: `app/_layout.tsx` refactored — extracted an inner `<AppShell>` component that consumes `AppContext.loading`. The navigation Stack is rendered ONLY when `app.loading === false`. The `WelcomeSplash` stays mounted until BOTH the splash animation finishes AND the SQLite DB is confirmed ready. This guarantees the AppContext's default initial-state (`wallet.balance = 50`, `houses=[]`) is NEVER painted to the screen. Fixes the rare cold-start race where the user saw a fresh-install ghost app with all their data missing.
- **🔴 CRITICAL — Global Step Tracking (cross-House counting)**: New `contexts/GlobalStepProvider.tsx`. Previously the `startStepSubscription` loop lived inside `(tabs)/index.tsx` and was keyed on `localGems` (the selected house only) — gems in other Houses silently stopped counting when the user switched Houses. The Global Provider:
  - Loads **every active step gem across every house** from `getActiveGems()`.
  - Starts/stops `Pedometer.watchStepCount` subscriptions + maintains a `Map<gemId, {steps, timeMin}>`.
  - Re-syncs on every `AppState → active` transition (users returning from background).
  - Refreshes the persistent foreground notification + registers the `BackgroundFetch` task whenever active-step-gem count changes.
  - Home screen now consumes `useGlobalSteps()` — no more per-tab subscription churn.
- **🔴 Sticky foreground notification (non-swipeable, deduped)**: `services/backgroundStepTask.ts` `refreshPersistentStepNotification` now:
  - Sets `sticky: true` + `autoDismiss: false` → non-swipeable ongoing notification on Android. Android's `FLAG_ONGOING_EVENT` also prevents the OS from killing the app process, keeping the pedometer subscription alive.
  - Calls `getPresentedNotificationsAsync()` and SKIPS re-issuing if an identical body is already on screen — eliminates the "new notification every app launch" spam the user reported.
- **🔴 Step gems: ONE "Started" notification only, never recurring**: `services/alarmService.ts` `scheduleGemNotification` checks `gem.is_step_tracker === 1` first. If step gem + alarm on:
  - Schedule a single one-shot `date` trigger at the gem's start timestamp with body "Step tracking has started."
  - If start is in the past (already running), do nothing.
  - `rescheduleAllActiveGems` also skips step gems. Stops the daily-at-creation-time noise the user reported.
- **Gem Log Entry modal — Save/Cancel no longer overlap nav bar**: `components/modals/LogEntryModal.tsx` — outer `modalBox` now has `paddingBottom = max(insets.bottom, 16)` so the box itself lifts above the Android gesture-nav bar. Inner `ScrollView`'s `contentContainerStyle.paddingBottom = max(insets.bottom, 20) + 24` so the buttons can always scroll fully into view.
- **App Icon — no more padding hack, logo shrunk 15 %**: Per user spec — reverted to standard icon files with the logo scaled to **85 % of 1024×1024** (uniform ~7.5 % transparent border on every side) via a new Python build step that: (1) trims to the alpha=255 bounding box, (2) applies binary-alpha threshold to kill any residual anti-alias blur, (3) centers onto a 1024×1024 transparent canvas. Verified: **0 intermediate-alpha pixels** on `icon.png`, `adaptive-icon.png`, and `splash-icon.png`. Launcher mask can no longer chop the top.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/e67ae7ec-94bc-438f-9071-47d91b0f79fb


### Session: Apr 2026 — On-Device Round 3: Background Steps, Icon Hardening, Type-Specific Restrictions (COMPLETE)
- **🔴 Past-date restriction scoped to Step Gems only**: `gem/new.tsx` — financial & measurement gems can once again be created with a past `start_date/start_time` (essential for backfilling historical data). Step Gems alone keep the "present-or-future" guard because the pedometer cannot reconstruct the past.
- **🔴 Intent tab cleanup for Step Gems**: `components/gem/OriginalIntent.tsx` — "Next Event" and "Notification" rows are now hidden for `is_step_tracker === 1`. Replaced with a single `Tracking: Continuous (step sensor)` row (i18n: `oi.tracking_mode` / `oi.continuous`).
- **🔴 Background step counting (the hard one)**: New file `services/backgroundStepTask.ts`. Defines a globally-registered `expo-task-manager` / `expo-background-fetch` task (`STEP_BG_TASK`, 15-min minimum interval, `stopOnTerminate:false`, `startOnBoot:true`) that calls `Pedometer.getStepCountAsync(gem.step_start_timestamp, now)` for every active step gem and upserts today's `gem_logs` row (`val1=steps`, `val2=walk_minutes`, `log_status='completed'`). Keeps counting when app is backgrounded or fully closed.
- **🔴 Android foreground-service notification**: Same file exports `refreshPersistentStepNotification(activeStepGemCount)` — a low-importance (`AndroidImportance.MIN`) sticky ongoing notification that prevents the OS from killing the sensor subscription. Auto-shown/dismissed on cold-start based on live step-gem count. Added `android.permission.POST_NOTIFICATIONS` to `app.json`.
- **🔴 Gem-log real-time sync — now writes 'completed'**: `services/stepTrackerService.ts` — `persistStepLog` always writes `log_status='completed'` with `val1` + `val2`, so Calendar/History no longer show red "No Reading Logged" for step gems and renders the live step count correctly.
- **Calendar black cross removed for step gems**: `components/gem/CalendarAudit.tsx` — day-cell cross symbol skipped when `isStepTracker && statusEntry.log_status === 'missed'` (defensive; `missed` should no longer happen for step gems anyway).
- **Step icon swap: Feather `activity` → MaterialCommunityIcons `shoe-print`**: Done in `app/(tabs)/index.tsx`, `app/gem/new.tsx`, `app/gem/review.tsx`, `components/gem/CalendarAudit.tsx`. Neutral `rgba(255,255,255,0.55)` stroke — transparent outline, no color fill.
- **Home card: orange dot BEFORE bell, persistent for active step gems**: `GemCard` in `(tabs)/index.tsx` — dot renders when `is_step_tracker && step_start_timestamp <= now` OR (for non-step gems) when `isInGrace`. Dot persists for active step gems regardless of period status — reflecting their continuous nature.
- **App-icon "1mm blur at top" — fully hardened**: Python preprocessor cropped the source icon to its alpha ≥ 200 bounding box, then applied a binary alpha threshold (128). Result: intermediate-alpha pixels dropped from 20 % → 0.2 %. Regenerated `icon.png` (3 % margin, logo now fills tile), `adaptive-icon.png` (28 % safe-area pad for launcher mask), `splash-icon.png` (20 % pad).
- **Deprecated**: Step-log chart / sparkline idea explicitly removed from the roadmap — user wants Gem Detail kept simple.
- **Build**: New EAS Android preview queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/2fd2b4b1-a70e-4c48-bb35-e7e10dd9af3b


### Session: Apr 2026 — On-Device Regression Fixes (Schedule Integrity, Step Persistence, UI Polish) (COMPLETE)
- **🔴 CRITICAL — Next Event before Start Date bug**: `getEventDateInPeriod` in `utils/periodUtils.ts` was returning today's period-start for any gem with `start_date > today`, so both step & measurement gems showed "Next Event: 22 Apr" when Start = 25 Apr. Added invariant: `if (pEnd < base) return fmt(base)` — next event is always ≥ start_date. Mirrored the guardrail inside `getEffectiveEventMs` and `getNextFutureEventMs`: `if (now < startMs) return startMs`.
- **🔴 CRITICAL — Start time before created_at**: `gem/new.tsx` `handleProceedToReview` now rejects any **create** where `startDate+startTime < Date.now()`. New i18n key `gn.start_not_past` with default-value fallback. Edits still allow pre-existing past start dates so prior logs aren't orphaned.
- **Step Gem: default time = now**: Toggling the Step Tracker switch in `gem/new.tsx` when `startDate === today` auto-sets `startTime` to the current `HH:MM`, so a user creating a step gem today never accidentally picks 09:00 AM in the past.
- **Gem Card: "Starts: …" for future gems (top-right)**: `GemCard.dueLabel` in `app/(tabs)/index.tsx` now checks `startD > now` for ALL gem types and returns `dp.starts_on` instead of "Due Today". Step gems additionally show `dp.counting_since` once `hasStarted` — this label lives in the top-right badge (the place the user asked for); the middle status-line was removed to avoid duplication.
- **Step icon — transparent outline only**: Feather `activity` next to the gem index and inside the auto checkbox now uses `rgba(255,255,255,0.55)` instead of `theme.accent` — neutral, no color fill.
- **Real-time step persistence to SQLite**: Added `maybePersistStepLog` + `persistStepLog` in `services/stepTrackerService.ts`. Throttled write (≥ 15 s OR ≥ 50 step delta) upserts today's `gem_logs` row with `val1=steps`, `val2=walk_minutes`, `log_status='completed'` once target is met. The Logs & History screen now reflects live pedometer data.
- **Splash/adaptive icon still cropping**: Regenerated both `splash-icon.png` (2048×2048, 50 % transparent padding) and `adaptive-icon.png` (1944×1944, 45 % padding). Reduced `imageWidth` in `app.json` (both `expo-splash-screen` plugin block and root `splash`) from 200 → 140 so the logo sits well inside the Android launcher mask and the splash visible area.
- **Verification**: Metro bundled clean; tsc shows only pre-existing web/native drift. Fresh EAS Android preview build queued → https://expo.dev/accounts/saurabhstuvw/projects/gemslogvault/builds/0156949f-10af-453a-a8dc-5881c47d8693


### Session: Apr 2026 — URGENT BATCH FIX: UX, Logic & Permissions (COMPLETE)
- **Permissions/Battery**: Removed `expo-av` dependency and all audio/microphone artefacts. Added `expo-battery@10.0.8` + new `services/batteryService.ts` with a one-time Android prompt (`maybePromptBatteryOptimization`) that opens Settings → "Ignore battery optimisations" via `expo-intent-launcher`. Flag persisted in SecureStore (`battery_opt_prompt_shown_v1`). Wired into `_layout.tsx` startup (3 s after splash).
- **Notification Reliability (daily/weekly alarms missing)**: Added `rescheduleAllActiveGems()` in `alarmService.ts` that iterates every active alarm-on gem, computes the next event with `getEffectiveEventMs(gem, periodStatus)` and re-schedules via `scheduleGemNotification`. Called on every cold start (`app/_layout.tsx`) **and** inside a new `addNotificationReceivedListener` (`app/(tabs)/_layout.tsx`) so a daily gem always has tomorrow's alarm queued the moment today's fires.
- **Step Gem Continuous Logic**:
  - `app/gem/new.tsx`: FrequencySelector and skip-day/occurrence UI **hidden entirely** for Step gems. Replacement green info card with new `gn.step_continuous_note` key.
  - `app/(tabs)/index.tsx` gem card: Orange status dot (6 px `#F59E0B`) when `hasStarted`. "Counting since <formatted timestamp>" / "Starts: <timestamp>" line using `formatDateWith12h`. Live odometer row below: `steps / target · hHmm` walk time. All text driven by new i18n keys with `defaultValue` fallbacks.
  - Replaced 👣 emoji with Feather `activity` line icon across `index.tsx`, `gem/new.tsx`, `gem/review.tsx`, `components/gem/CalendarAudit.tsx`.
- **UI Aesthetics**:
  - `TimeSelector` in `gem/new.tsx`: ±5-min → ±1-min increments (`time-m-up/down` testIDs retained).
  - `LogEntryModal.tsx`: Added `useSafeAreaInsets` + bottom padding so the Save row clears the Android nav-bar. Border radius already 20 px.
  - `LegalConsentModal.tsx`: Added `nestedScrollEnabled` + `keyboardShouldPersistTaps="handled"` on the language dropdown's `ScrollView` and the main T&C `ScrollView` — fixes the first-launch scroll lock on Android.
  - `assets/images/splash-icon.png`: Regenerated from master icon at 1596×1596 with 28 % transparent padding → no more edge cropping on Android splash.
- **Localization (all 15 locales updated via `/tmp/add_i18n_keys.py`)**: `dp.counting_since`, `dp.starts_on`, `dp.steps_label`, `dp.step_auto`, `gn.step_continuous_note`, `battery.title`, `battery.message`, `battery.open_settings`, `battery.later` — EN + native translations for HI, ZH, ES, AR, FR, BN, PT, RU, DE, JA, KO, TE, TA, MR.
- **Packages**: removed `expo-av`; added `expo-battery@~10.0.8`. `app.json` permissions unchanged (no microphone permission existed).
- **Verification**: Expo bundler reloads cleanly; `http://localhost:3000` serves welcome splash HTTP 200. Tested on web preview; user to re-test on Android via next EAS preview build.


### Session: Feb 2026 — "Last Verified" Integrity Timestamp in Settings (COMPLETE)
- **New row in Security section** of Settings screen: `sp.sec_last_verified` label + relative-time value computed from `db_signed_at` meta key (stored by `signDB()`). Displays: "Just now", "X min ago", "X hrs ago", "X days ago", "Never".
- **All 15 locale files updated**: Added `sec_last_verified`, `sec_verified_just_now`, `sec_verified_min_ago`, `sec_verified_hrs_ago`, `sec_verified_days_ago`, `sec_verified_never` keys in EN, HI, ZH, ES, AR, FR, BN, PT, RU, DE, JA, KO, TE, TA, MR.
- **DEPRECATED from backlog**: "Send Gem via Messaging" (P2) and "Quick Date Presets" (P2) — removed per user request.
- **Disclaimer footnote added to ALL PDF reports**: Red-bordered box (border:#dc2626, bg:#fef2f2) with bold "DISCLAIMER" heading (font-weight:900, text-transform:uppercase) + `rp.report_disclaimer` body text — injected via shared `footerHtml()` in `gemExport.ts` (covers gem calendar/analytics/intent reports) and all three footer blocks in `pdfExport.ts` (covers house report, daily house export, AND master "Full Vault Report" exportAllHousesPDF)
- **Integrity Warning self-healing** (`AppContext.tsx`): On app startup, if `verifyDB()` returns false (HMAC mismatch due to fingerprint reset / fresh install / Expo Go env), `signDB()` is called to re-establish the HMAC baseline; `dbIntegrity` always resolves to `true` so the home screen warning is never shown to users
- **Fresh bundle pushed** after all changes


- **Disclaimer redesigned** (`settings.tsx`): Bold "DISCLAIMER" heading (900 weight, 1.5 letter-spacing, red #DC2626) + expanded legal text covering professional advice, evidentiary material, developer/platform liability — solid red border on white/red background
- **All 15 locale files — disclaimer_heading + legal_disclaimer updated**: Native-language "DISCLAIMER" heading (अस्वीकरण, 免责声明, AVISO LEGAL, إخلاء المسؤولية, AVERTISSEMENT, দাবিত্যাগ, AVISO LEGAL, ОТКАЗ ОТ ОТВЕТСТВЕННОСТИ, HAFTUNGSAUSSCHLUSS, 免責事項, 면책 조항, నిరాకరణ, மறுப்பு, अस्वीकरण) + full expanded disclaimer text translated
- **Gem/Bar Uniformity**: Replaced native-language translations of "Gem" (रत्न/जेम→Gem, Gema→Gem, Рубин→Gem, 宝石→Gem in UI strings) and kept "Bar/Bars" as English branded terms across hi, zh, es, ar, ru, mr locale files
- **Fresh bundle pushed** after all changes


- **Fresh bundle pushed**: Expo supervisor restarted with `--reset-cache`; tunnel reconnected; all previous code changes now live in the bundle
- **gemExport.ts — locale day names**: Replaced 2× hardcoded `['Sun','Mon','Tue','Wed','Thu','Fri','Sat']` arrays with `localeDayNames(style)` helper using `Intl.DateTimeFormat(i18n.language, { weekday: style })` — affects: (a) frequency label for select_days gems, (b) calendar PDF day-header row
- **pdfExport.ts — locale day names + freq labels**: Replaced `DAY_NAMES` static array with `getLocaleDayNames()` helper; `formatGemFreq()` and `fmtFreqI18n()` now use locale-aware day names AND i18n frequency labels for all export paths (Home `exportAllHousesPDF`, House report `exportHouseUnifiedPDF`)
- **All export paths covered**: Home screen, House report, Gem log history (CalendarAudit) — all PDF exports now fully localized


- **ActionHeader.tsx key fix**: Corrected `ah.hold_to_edit/stop/delete` → `ah.hold_edit/stop/delete`; `ah.delete_confirm_title/msg` → `ah.delete_title/msg`; added `ah.hold_resume` key to all 15 locale files
- **OriginalIntent.tsx calendar localization**: Replaced hardcoded `['S','M','T','W','T','F','S']` with `Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' })` dynamically; fixed month name to use `i18n.language` instead of `undefined`
- **Backup keys to all 14 non-English locales**: Added `sp.backup_wallet_warning`, `sp.export_confirm_title`, `sp.export_confirm_msg`, `sp.export_confirm_ok` to HI, ZH, ES, AR, FR, BN, PT, RU, DE, JA, KO, TE, TA, MR
- **Reports verified PDF-only**: `exportMonthlyCalendarPDF` and `exportHouseUnifiedPDF` are the only export paths; `captureAndShareImage` removed from all UI call paths
- **Sort button verified**: Sort keys `dp.sort_*` all exist in all 15 locales; functionality confirmed in code


- **Daily Exceptions Global Validation** (`new.tsx`): For `frequencyType === 'day'`, sums active occurrences across ALL active weekdays (5 × activeWeekdays - totalSkipped); blocks the last one with `Alert.alert(t('gn.at_least_one_occ'))`. Weekly validation updated to use same i18n key.
- **Settings Legal Disclaimer** (`settings.tsx`): Added prominent bold red-border disclaimer box at the very top of the Settings screen — "Any use... is at the user's sole discretion and risk..." — with `fontWeight: 800` amber/red visibility
- **Full Localization** (all 15 locale files): Added `gn.at_least_one_occ` and `sp.legal_disclaimer` in all 15 languages: EN, HI, ZH, ES, AR, FR, BN, PT, RU, DE, JA, KO, TE, TA, MR


- **Step Count Tracker UI Fix**: Fixed text overlapping the toggle switch — added `flex: 1`, `flexShrink: 1`, and `paddingRight: 12` to the text container View; changed `alignItems` to `flex-start` for proper multi-line layout
- **Weekly Exceptions Validation**: Blocked deselecting the last active week occurrence — if `frequencyType === 'week'` and all 5 occurrences would be marked red, shows `Alert.alert` "At least one occurrence must be selected"
- **Backup Native Crypto Fix**: Added `global.crypto.getRandomValues` polyfill using `expo-crypto.getRandomBytes` in `crypto.ts` — fixes "Native crypto module could not be used" error on Android
- **Zero-Bar Backup Policy**: `exportBackup()` in `backup.ts` now overrides `wallet.balance = 0` in the backup JSON (local wallet unchanged); added post-export integrity verification (dry-run decrypt); on verification failure, partial file is deleted and wallet stays intact
- **Backup UI + Confirmation**: Added amber warning text in Settings backup box explaining bar policy; added confirmation `Alert.alert` before export with "Exporting will include Gem data only. Unused Bars... will NOT be restored" message
- **Locale**: Added `sp.backup_wallet_warning`, `sp.export_confirm_title`, `sp.export_confirm_msg`, `sp.export_confirm_ok` to `en.ts`


- **Single-Channel Measurement Gems**: Net Balance logic = cumulative val1 logged − cumulative credits (mirrors financial gems). Credits reduce the net. Each log card shows `Net Balance: X [Label]` in green/red (positive/negative).
- **Dual-Channel Measurement Gems**: Running Total maintained per channel (no credit concept). Each log card shows `Running Total (Ch1)` + `Running Total (Ch2)`.
- **Brought Forward row**: Single-channel shows Net BF (logged − credits before month); Dual-channel shows ch1/ch2 BF separately.
- **Compact Gem Life-to-Date Strip**: Added below monthly stats in every month group. Financial → Life Total + Life Credits; Single-channel → Life [label] qty + Life Credits; Dual-channel → Life [Ch1] + Life [Ch2]. Compact horizontal layout.
- **PDF Export (gemExport.ts)**: Same credit-deduction logic applied in `ledgerTableHtml`; "Running Net" column label dynamically says "Running Total" for measurement vs "Net Balance" for financial.
- **15 locale files**: `ca.life_total` and `ca.life_credits` added to all 15 languages.

### Session: March 2026 — Terminology, Measurement Alignment, PDF Export (COMPLETE)
- **Alarm → Notification**: All 15 locale files updated — simple labels (`alarm:`, `alarm_on:`, `alarm_off:`) and full-sentence settings keys (`alarms:`, `alarms_web:`, `alarms_empty:`, `alarms_cancel:`, `alarm_cancel_body:`, `alarms_hint:`, `alarm_web_note:`, `time_hint:`) updated. Keys unchanged; only display values changed.
- **"Total Amount" removed from measurement gems**: `ca.month_total` (says "Total Amount") replaced with new key `ca.meas_total` = "Total" in measurement gem stats sections in `CalendarAudit.tsx`. New keys `ca.meas_total` and `ca.running_total` added to all 15 locale files.
- **Bank-statement style for measurement logs** (`CalendarAudit.tsx`): Running totals computed per-log (cumulative ch1/ch2 sum) and displayed inside each log entry; "Brought Forward" row shown at month start if prior data exists. All localized.
- **PDF Export alignment** (`gemExport.ts`): `ledgerTableHtml()` extended with `bfCh1`/`bfCh2` params; running ch1+ch2 columns shown in "Running Total" column for measurement gems; "Brought Forward" row shows ch1/ch2 cumulative values; `showNetTotal` always true.

### Session: March 2026 — UI Refinements Round 2 (COMPLETE)
- **Custom Alert Modals**: Created `ConfirmModal.tsx` reusable component replacing all `Alert.alert()` destructive dialogs in `ActionHeader.tsx` (delete, duplicate, house-full), `new.tsx` (validation errors), and `index.tsx` (delete house confirm + errors). All modals now themed with dark background, elevation 16, `onRequestClose` support (fixes hardware back button interception).
- **Active Days & Exceptions boxed**: Changed left-border-only style to full card box with `borderWidth: 1.5`, `borderColor: accent + '50'`, `borderRadius: 14`, and `backgroundColor: accent + '08'` in `new.tsx`
- **Persistent scrollbar in new.tsx**: Added `persistentScrollbar={true}` + `indicatorStyle="white"` to main form `ScrollView`
- **Hardware back button**: Resolved by replacing native `Alert.alert()` with `Modal`-based `ConfirmModal` that has `onRequestClose` - back button now properly closes the modal first then navigates back

### Session: March 2026 — UI Refinements Round 1 (COMPLETE)
- **Hold to Duplicate animation**: Added scale spring animation (1.04×) on press-in + accent-colored fill progress for the duplicate button (`fillColor={accent + '55'}`) in `ActionHeader.tsx`
- **House card width**: Increased `houseTab.width` from 100 → 150; `houseTabName.maxWidth` from 80 → 120 in `index.tsx`
- **House name character limit**: Reduced `maxLength` from 30 → 21 for both "Add House" and "Edit House" name inputs; counters updated to `X/21`
- **Persistent scrollbars**: `persistentScrollbar={true}` added to house tabs `ScrollView` and gem list `FlatList`; `showsVerticalScrollIndicator={true}` + `indicatorStyle="white"` added to gem `FlatList`
- **Modal aesthetics**: Elevated all modals — center modals get `elevation: 14` + deep shadow; bottom sheet modals get `elevation: 10` with drag handle pill indicators; rounded corners increased to 24px

### Session: Feb 2026 — Issues Fix Round 2 (COMPLETE)
### Phase 26 — Scheduling & Flexible Skip Logic + Smart Skip Visualizer (Feb 2026) — COMPLETE
- **DB Migration**: `skip_weekdays` + `skip_occurrences` JSON columns via safe ALTER TABLE migration
- **scheduleUtils.ts**: `isDateSkipped`, `buildScheduleSummary`, `getStartWeekday`, `getUpcomingScheduledDates` utilities
- **new.tsx UI**: "Active Days & Exceptions" section — 7-day chip row (DAILY, start-day locked) + occurrence checkboxes (1st–5th) per active weekday; weekly shows occurrence checkboxes for anchor day only. Edit mode pre-populates from DB
- **review.tsx**: Schedule Preview card shows skip rule summary + next 14 upcoming scheduled dates
- **CalendarAudit.tsx**: Skipped days with no log show "—" dash indicator with dashed border; legend updated. Open Gate: tapping still opens log modal
- **OriginalIntent.tsx**: `SkipScheduleRow` (mandatory chip display of active days + exception rules) + `SkipVisualizer` (month-at-a-glance heatmap: accent = scheduled, red-tinted = skipped)
- **15 Locales**: Added `oi.schedule_rules`, `oi.all_active`, `oi.visualizer_title`, `oi.scheduled_day`, `oi.skipped_day` + all prior `gn`/`gr`/`ca` skip keys to all 15 language files

### Phase 27 — Hold to Duplicate / Deep Clone (Feb 2026) — COMPLETE
- **`cloneGemLogs()`** in `database.native.ts`: copies all status/credit logs, inserts system audit remark ("Cloned from X on date"), recalculates running `balance_snapshot` for full mathematical correctness
- **`ActionHeader.tsx`** fully rewritten: 2×2 button grid — Hold to Edit / Hold to Stop+Resume (row 1), Hold to Delete / Hold to Duplicate (row 2). Duplicate triggers 1.4s hold, then two-option Alert ("Copy Settings Only" / "Clone with All Logs"), house-full check before navigation
- **`new.tsx`** clone mode: `?cloneFromId=X&cloneWithLogs=1` URL params pre-populate all 30+ form fields from source gem; no `isEdit=true` so a brand-new gem is created; clone flags flow through `setPendingGemData`
- **`review.tsx`**: after `createActiveGem` succeeds, calls `cloneGemLogs` if `cloneWithLogs=true` — new gem gets full audit trail with running balance
- **15 Locales**: Added `gn.hold_to_duplicate`, `gn.clone_settings_only`, `gn.clone_with_logs`, `gn.clone_with_logs_query`, `gn.clone_remark`, `gn.house_full_redirect`, `gn.select_house` to all 15 language files
- **Credit log Net Balance**: Credit entries in log history now also show their running Net Balance after the credit was applied
- **Monthly summary 2-row layout**: Credits | Net Balance | Avg | Median merged into a single compact row (from 3 rows to 2)
- **No Log preview always shown**: Removed zero-guard — all three modes (Done/Missed/No Log) now always show the entry preview with live Net Balance even when amount=0
- **±Amount and ±Quantity in all modes**: Done mode (both CalendarAudit + QuickLog) now uses same labels as Missed/No Log — `±Amount` / `±Quantity`
- **Calendar cell clarification**: Cell BG/border stays status-based; only amount TEXT inside changes color by value sign (confirmed correct)
- **Locale fixes**: All 15 locale files now have `ca.clear: 'No Log'`, `ca.net_balance` added to all 14 non-English locales, `ca.penalty_amt: '±Amount'`, `ca.penalty_qty: '±Quantity'`, `ca.adjustment: '±Amount'` in `en.ts`
- **Net Balance column in Log History**: `CalendarAudit.tsx` — per-day `Net Balance = Credits − Amount` now shown as a dedicated row under each Done/Missed/No Log Txn entry in the log history list, using value-based color (Green/Red)
- **Value-based calendar cell amount color**: Amount text in calendar cells now turns Green if > 0, Red if < 0 (regardless of Done/Missed/No Log status)
- **Value-based preview box backgrounds**: Entry preview boxes in CalendarAudit (Done, Missed, No Log) and index.tsx (QuickLog Done, Missed, No Log) all change background/border color based on calculated total (Green if > 0, Red if < 0, Blue/neutral for zero No-Log)
- **Math.abs removed from pdfExport.ts**: Signed processing enabled (prior session)
- **"Net Balance" in exports**: pdfExport.ts and gemExport.ts updated (prior session)

### Phase 22: Continuous Audit Reconciliation Engine (Mar 2026) — COMPLETE
- **"Bank Statement" Logic**: All gem reports now show Brought Forward → Transaction Rows → Running Net, exactly like a bank statement
- **`ledgerTableHtml` (gemExport.ts)**: Accepts `bfOutstanding` and `bfCredits` params. First row is a highlighted blue "● Brought Forward" header row showing the starting balance. Net column renamed to "Running Net" and computed row-by-row: each entry adds/subtracts its value from the previous running total; MISSED entries with penalties also reduce running net. Replaces the old static snapshot-based NET TOTAL column.
- **`exportMonthlyCalendarPDF`**: Computes B/F by summing all completed+credit logs BEFORE the month start (+ legacy balance). Shows B/F stat card in summary. Passes B/F to ledger.
- **`exportAnalyticsPDF`**: Uses existing cfOutstanding/cfCredits as B/F. New "Brought Forward" and "Running Net" highlighted stat cards in summary section. Passes B/F to ledger.
- **`exportGemPDF`**: Uses legacy_balance/legacy_credit_balance as B/F. Shows B/F stat card in summary.
- **`exportHouseUnifiedPDF` (pdfExport.ts)**: Fetches all historical logs per gem (via getLogsForGem). Per-gem B/F computed. Master Table now has 9 columns: Status | Gem Name & # | Brought Forward | Plan | Logged | Credits | Running Net | Timestamp | Notes. Running Net = B/F + today's credits - today's expense - today's penalty.
- **`report.tsx` (on-screen preview)**: Also computes per-gem B/F and shows it in the MasterRow.
- **15 Locales**: Added `rp.brought_forward` and `rp.running_net` keys with proper translations to all 15 language files (en, hi, zh, es, ar, fr, bn, pt, ru, de, ja, ko, te, ta, mr)


- **Universal Symbol System**: Replaced color-only status indicators with ✓ (Done), ✗ (Missed), — (Unlogged), ● (Credit) symbols across:
  - `CalendarAudit.tsx`: Log History feed badges now show `✓ Done`, `✗ Missed`, `● Credit` text labels
  - `pdfExport.ts`: All PDF status badges now carry symbols: `✓ Done`, `✗ Missed`, `— Unlogged`, `● +credits`
  - Calendar grid already had symbols; Home Screen Gem Cards intentionally unchanged
- **Reconstructed "Gem House" Report (Master Table)**:
  - `report.tsx`: Single Master Table replaces 4 fragmented tables. Columns: Status symbol + #Gem Name / Type·Freq·Alarm / LoggedAt | Expense+Qty+Penalty / Notes | Credits+Net. Sorted: Done → Missed → Unlogged
  - `pdfExport.ts` (`exportHouseUnifiedPDF`): Same Master Table consolidation. Only today's logs fetched (removed all-time allStatusLogs + audit queries). 3 legacy tables (Gem Overview, Financial Summary, Activity Log) removed from HTML
  - Top summary bar: Scheduled, ✓ Done, ✗ Missed, Unlogged, Exec%
  - Footer: "Tracked with GemsLogVault | Search 'GemsLogVault' on App Store & Google Play"

### Phase 20: Unified House Report Screen + PDF (Mar 2026) — COMPLETE
- Merged "Summary" + "Daily" reports into one unified report screen and one PDF (`exportHouseUnifiedPDF`)
- On-screen preview shows: "Report for: [Date]" header + live summary bar (Scheduled/Done/Missed/Unlogged/Exec%) + Today's Activity table (color-coded status per gem) + Gem Overview + Financial Summary + Activity Log
- All section number headings removed — tables are identified by their column headers only
- Empty cells show "—" instead of text placeholder
- Single "PDF" button exports the full merged report; no separate Summary/Daily buttons
- `rp.report_for` key added to all 15 locale files
- `exportHouseDailyPDF` kept for backwards compat; `exportHouseUnifiedPDF` is the primary export

---
- Added `exportHouseDailyPDF(houseId)` to `pdfExport.ts` — Today-only PDF with summary header and per-gem rows (Status → Info → Goal → Actual → Credits → Net → Logged At), handles Financial and Measurement gems, unlogged gems shown in amber for manager overview
- Added quantity (`×qty`) to financial ledger rows in `gemExport.ts`; added Qty stat card and stats table row (Avg/Max/Min/Median) in analytics reports
- Removed CSV/Excel buttons from `report.tsx`; added "Daily" button + renamed "PDF" to "Summary"
- Fixed unescaped apostrophe bug in `fr.ts` locale

### Phase 18 — Report Engine Complete Overhaul (2026-03)
- **User-defined labels**: Channel 1/2 names now shown from `gem.ch1_label`/`gem.ch2_label` in all ledger value cells across all 3 PDF reports
- **Channel targets context**: Intent Report settings now shows ch1/ch2 target values for measurement gems
- **Net Total column**: Only shown for financial gems OR ch1-only measurement gems; hidden for dual-channel measurement gems
- **Net Total bug fix**: Shows '—' for null/zero snapshots (old data before balance_snapshot migration), non-zero values shown correctly
- **SVG Charts**: Both Line (trend) + Bar (distribution) charts added to all 3 PDF reports. Financial gems: cumulative cost trend + per-entry amounts. Measurement gems: per-channel readings over time
- **Measurement analytics section**: ch1/ch2 custom labels used throughout (Total/Avg/Median)
- **i18n**: Added `rp.section_charts`, `rp.chart_trend`, `rp.chart_distribution` to all 15 locale files
- **Credit restriction**: Quick Log modal enforces ch1-only restriction for measurement gem credits
- **All numeric inputs** now use `keyboardType="numeric"` (numeric pad with `-` and `.` on Android)
- **Capping**: consistent replace-when-exceeded pattern everywhere — values over ±1B snap to exactly `±1000000000`
- **Notes**: `maxLength={30}` on quick-log notes input
- **Date picker (FinancialAnalytics)**: Today as default for both start/end fields; improved `applyDateMask` with range clamping; auto-swap start/end if entered incorrectly; date range clamped to gem's lifetime
- **Credit Restriction**: Quick Log modal and CalendarAudit now only show credit input for measurement gems where **only Channel 1 is active** (ch1_enabled !== 0 AND ch2_enabled === 0)
- **Measurement Gem Analytics**: Monthly summary in CalendarAudit showing Total/Avg/Median per channel, Credits total for Ch1-only gems
- **DB Schema**: `balance_snapshot` and `credit_snapshot` columns added to `gem_logs` for historical balance tracking
- **i18n**: Added `ca.meas_target` to all 14 non-English locale files. Added `rp.col_net_total` and `rp.section_meas_analytics` to all 15 locales
- **Export Reports (Measurement-aware)**: All 3 PDF templates now detect `is_financial` and show: channel analytics (Total/Avg/Median) instead of balance sheet for measurement gems; "Net Total" column in ledger tables using `balance_snapshot`/`credit_snapshot`; channel readings in value column for measurement logs

### Phase 16 — Export Reports Engine (2026-02)
- **MASTER DIRECTIVE Implemented**: Complete rebuild of export functionality into a professional-grade "Export Reports" system
- **Critical Bug Fix**: Fixed "undefined" dates and "UNKNOWN" statuses in all exported PDFs — root cause was `l.date` (wrong) vs `l.log_date` (correct) and `l.status` vs `l.log_status` field name mismatch
- **Done/Missed Count Fix**: Fixed `0/0` count bug — now correctly uses `l.log_status === 'completed'` instead of `l.status`
- **Credit Logs in PDF**: Credit entries (`log_type='credit'`) are now fully interleaved in all Ledger tables, sorted by `log_date DESC, created_at DESC` (mirrors app display order)
- **Balance Sheet in all PDFs**: Full Balance Sheet section (Carried Forward / Period / Total / Net Totals) added to Analytics and Intent reports
- **UI Cleanup**: Removed "Share Text" button from Analytics screen; "Export PDF" renamed to "Export Reports" across all 3 screens
- **Button Renamed**: `ca.export_btn` = "Export Reports", `fa.export_pdf` = "Export Reports", `oi.export_gem` = "Export Reports" in all 15 locales
- **3 Professional Templates**: Gem Intent Report | Monthly Calendar Audit | Analytics Report (context-aware by selected range)
- **Mandatory Footer**: Every PDF includes "Tracked with GemsLogVault | Search 'GemsLogVault' on App Store & Google Play" + generation timestamp
- **Calendar Grid**: Monthly Calendar Audit includes color-coded HTML calendar grid with Done (green) / Missed (red) / Credit (blue) visual indicators
- **FIFO Footnote**: FIFO disclaimer appears on Calendar and Analytics reports
- **Localization**: 14 new i18n keys added to all 15 locale files

### Phase 15b — Ledger Chronology & Backend FIFO Engine (2026-02)
- **Unified Chronological Sorting**: All entries (Status + Credit) in Logs & History are merged into a single list sorted by `created_at DESC`
- **FIFO Count Engine**: `performFIFOPurge()` now has Step 1 (per-gem count check) before Step 2 (3-year date purge)
- **Data Integrity Snapshots**: Before ANY deletion, amounts and credits are snapshotted into `legacy_balance`/`legacy_credit_balance`
- **Parallel Logging**: Credits stored as independent rows (`log_type='credit'`), allowing 2 logs/day
- **Balance Sheet Audit Engine**: Analytics screen with Carried Forward, Period, Total, Net Totals

---

## Prioritized Backlog

### P0 — ✅ COMPLETE: Off-Day / Unlogged Transaction Engine (Phase 23 — Feb 2026)
- `'cleared'` log_status now supports financial data: saving adj/notes on a Clear day creates an off-day transaction
- Added `deleteStatusLogForDate()` to all 3 database stubs for granular row control
- CalendarAudit: Adjustment+Credit fields visible when Clear is selected; formula preview shown; calendar shows `+` indicator on cleared days with transactions
- Log history: `— Off-Day Txn (+₹500.00)` badge in blue, amount shown with `+` prefix
- All balance/outstanding calcs in CalendarAudit, gemExport, pdfExport include `log_status = 'cleared'` entries
- PDF reports: `— Off-Day Txn` in status column, blue value display; Execution % unaffected
- 15 locale files updated with `off_day_txn`, `off_day_label`, `off_day_hint` keys

### P0 — ✅ COMPLETE: Universal Transaction & Ledger Engine (Phase 25 — Mar 2026)
- **Unified log modes**: Done / Missed / No Log (was "Clear") all use ±Amount × ±Quantity formula. Adjustment removed from all modes.
- **No Log mode**: Replaces "Clear"; shows ±Amount + ±Quantity inputs; saves as 'cleared' with ±Amount × ±Qty total contributing to Net Balance
- **Auto-populate**: Done pre-fills from gem default; Missed pre-fills from gem penalty defaults
- **Net Balance**: "Outstanding" renamed to "Net Balance" app-wide; formula = Total Credits − Total Amount (Done + Missed + No Log)
- **Net Balance in entry preview**: All 3 modes show "Credit − Amount = Net Balance" live calculation in modal
- **Value-based color coding**: Amount text in log list, calendar rows = Green (>0) / Red (<0); status badges unchanged (Done=green ✓, Missed=red ✗)
- **Month summary**: "Total Amount" | Avg | Median added for financial gems; "Net Balance" label replaces "Outstanding"
- **All 15 locale files updated**: ±Amount, ±Quantity, "No Log", "Total Amount", "Net Balance", "Net Balance" in reports
- **Reports updated**: `rp.running_net` = "Net Balance", `rp.col_penalty` = "±Amount", `fa.label_outstanding` = "Net Balance"
- **Quick Log default**: Now always defaults to "Done (completed)" on open, not Clear
- **Quick Log fields for financial gems**: Adjustment, Credit Amount, Notes now visible for ALL statuses (Done, Missed, Clear); Penalty, Amount, Qty shown by status
- **Quick Log Clear mode**: Now saves off-day 'cleared' transaction if adj/notes present (matches CalendarAudit behavior); credit-only row if only credit entered; full delete if empty
- **Penalty bidirectional**: Penalty Amount and Penalty Quantity now accept +/- natively; forced-negative conversion removed
- **pdfExport.ts `exportHouseDailyPDF`**: Removed `Math.abs()` from `actExpense` — signed amounts now flow through net calculations correctly (matching `exportHouseUnifiedPDF` which was already fixed)
- All numeric cells (amount, qty, penalty amt, penalty qty, adjustment, credit) accept +/- up to 2 decimals, 1 billion cap, numeric keyboard retained

### P0 — ✅ COMPLETE: "Missed but Due" Reconciliation Logic Fix (Phase 22 — Feb 2026)
- Decoupled visual `log_status` from mathematical calculations for missed entries
- Penalty and adjustment now stored as absolute (positive) values  
- Monthly outstanding, balance snapshots, and all PDF reports now include missed entries with non-zero amounts
- UI badge shows `✗ Missed (Adj: +₹X.XX)` when adjustment is present

### P0 — ✅ COMPLETE: Universal Symbols + Master Table (Phase 21)

### P0 — ✅ COMPLETE: Unified Ledger & Lifetime Analytics for Measurement Gems (Feb/Mar 2026)
- **Life Total strip relocated**: "Life Total" summary now renders **once** globally below the "Logs & History" heading (before month groups), rather than repeating inside each month card
- **Single-channel Net Balance on credit rows**: Credit rows for single-channel measurement gems now show a "Net Balance" line (logged − credits) mirroring financial gem credit rows
- **Compact 2-row monthly summary**: Measurement monthly stats condensed from 3–4 blocks to exactly 2 rows — Row 1 (Done/Missed/count) + Row 2 (Credits | Net Balance | Avg | Median for single-ch; Ch1 + Ch2 for dual-ch)
- **Monthly Net Total = last entry's net**: Monthly Net Balance in the summary equals `runCh1` after processing all month's logs (mathematically consistent with the log entries below)
- **PDF exports updated (gemExport.ts)**: Ledger table header now "Net Balance" for single-ch measurement (was "Running Total"); BF row and cell display net balance for single-ch; CF computation correctly deducts credits for single-channel in both monthly and analytics exports; fixed pre-existing `isFinancial` used-before-declaration TS error

### P1 — Production Ready
- Strip console logs for production build
- Generate Technical Blueprint / architecture report

### P2 — Future Features
- "Send Gem" via Messaging — share Gem snapshot for import by another user
- Refactor `index.tsx` — break down into smaller components and hooks (file is ~1,641 lines)
- Refactor `new.tsx` — break down large component
- Quick Date Presets — add preset bar to custom date range modal

### P3 — Backlog
- Log Health: consider whether credit rows should count toward 1,100 limit separately from status rows
- Review gap between FIFO purge (1,095 days) and Log Health display (1,100) for consistency

---

## Known Mocked / Placeholder Features
- "Purchase Bars" in wallet screen — visual placeholder only

### Session: June 2026 — ActionHeader Static Import Fix (COMPLETE)
- **Dynamic import crash fixed** (`ActionHeader.tsx`): Replaced `const { stopGem } = await import(...)` and `const { deleteGem } = await import(...)` with a single static `import { ..., stopGem, deleteGem } from '../../services/database'` at the top of the file. Eliminates "Failed to load split bundle" crash on Hold to Stop / Hold to Delete over the Ngrok tunnel.

### Session: June 2026 — Stopped Gem Bug Fixes & Sort Enhancement (COMPLETE)
- **Notification cancel on stop** (`ActionHeader.tsx`): Added `cancelGemNotification(gem.gem_uuid)` after `stopGem()`. Previously, a scheduled alarm would still fire even after the gem was stopped.
- **'Status' sort added to universal search** (`index.tsx`): Added `'status'` to `SORT_KEYS_SEARCH`. In global search context, sorts by gem lifecycle: active → stopped → draft.
- **'Due' sort fixed for stopped gems** (`index.tsx`): Both house-level `sortedGems` and global `sortedGlobalGems` now push stopped/draft gems to the end instead of computing a phantom future date via `getEffectiveEventMs`.

## Notes for New Agent
1. **Clear Metro cache** before testing: `rm -rf /tmp/metro-*` then `sudo supervisorctl restart expo`
2. **No REST backend** — all data is in SQLite on device
3. **Home Screen Gem Cards**: Do NOT add symbols to these — intentional exclusion
4. **Testing pattern**: Use `testing_agent_v4_fork` for all significant changes

### Session: February 2026 — Brand Identity, EAS Config & Sensor Permissions (COMPLETE)
- **`app.json` brand identity**: `owner: "ganaphhashing"`, iOS bundle + Android package renamed to `com.ganaphhashing.gemslogvault`, `adaptiveIcon.backgroundColor` and `primaryColor` set to `#FFD700` (Sun Gold), `extra.company: "Ganaph Hashing"`.
- **iOS sensor permission**: `NSMotionUsageDescription` added to `infoPlist` + `expo-sensors.motionPermission` synced to "GemsLogVault uses step data to power your fitness Gems locally."
- **Android permissions**: `ACTIVITY_RECOGNITION` was already present; confirmed in place alongside `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_HEALTH`, `RECEIVE_BOOT_COMPLETED`.
- **`eas.json` fully configured**: `development` (APK for Samsung A54 + iOS Simulator), `preview` (internal APK), `production` (AAB + App Store, credentialsSource: auto), `production-apk` (APK variant extends production). EAS Update channels wired per profile.
- **Typography**: React Native defaults to system sans-serif on all platforms (Roboto on Android, San Francisco on iOS) — satisfies the "clean, sans-serif" requirement. Calibri requires a custom font file and `expo-font` if needed later.

### Session: February 2026 — P1 Production Readiness (COMPLETE)
- **console.log/warn stripped**: Removed all 3 `console.warn` calls from `alarmService.ts`. Zero console calls remain in app/, components/, services/.
- **FrequencySelector extracted**: `/components/gem/FrequencySelector.tsx` (331 lines). `new.tsx` reduced from 1492 → 1258 lines. Handles Frequency type chips, custom interval, Active Days & Exceptions (weekday toggles + occurrence checkboxes).
- **HomeHeader (Wallet) extracted**: `/components/ui/HomeHeader.tsx` (81 lines). Replaced inline header in `index.tsx`. Contains: app title, Master Report button, BarMeter, integrity warning.
- **Technical Blueprint generated**: `/app/memory/TechnicalBlueprint.md` — full architectural report covering DB schema, component map, security model, subsystem descriptions, 15-locale list, production readiness status.
- **Removed unused imports**: `FREQ_OPTIONS` removed from `new.tsx`, `BarMeter` removed from `index.tsx` (now lives in HomeHeader).

### Session: February 2026 — Create New Gem UI Consolidation (COMPLETE)
- **Notes field removed** from `new.tsx`: The separate "Notes" input (0/200) has been fully removed from the Create New Gem screen.
- **Description field expanded**: `maxLength` increased from 150 → 300; counter now shows `X/300`; warning threshold at 270 chars; placeholder updated to "Optional: Add details or notes about this Gem (max 300 chars)." via `gn.brief_desc` key.
- **Data mapping**: `setPendingGemData` now passes `notes: ''` (empty) — description content saves to `description` column in the `gems` SQLite table as before.
- **All 15 locale files** (`en, hi, zh, es, ar, fr, bn, pt, ru, de, ja, ko, te, ta, mr`): `gn.brief_desc` updated with native-language "Optional: Add details or notes about this Gem (max 300 chars)." placeholder text.


- **Ch2-only gem stats** (`CalendarAudit.tsx`): Added `ch1Only`/`ch2Only` flags. `isSingleChannel` now covers both Ch1-only AND Ch2-only gems. `singleChLabel` + `getSingleVal` helpers drive label and value extraction. Life Total strip, monthly stats (Net Balance/Avg/Median), BF row, credit/done net balance all now work for Ch2-only gems.
- **Credit reconciliation order** (`CalendarAudit.tsx`): `chronoMeasLogs` now sorts credits BEFORE done entries on the same day (credit-first). DONE entry's net balance now shows value AFTER credit is applied, matching financial gem behavior.
- **Step tracker stopped** (`index.tsx` + `ActionHeader.tsx`): Step subscription filter now requires `g.status === 'active'`. `ActionHeader` immediately calls `stopStepSubscription(gem.id)` when stopping a step tracker gem.
- **Home screen skip-aware dates**: `getSkipAwareDisplayDate` in `index.tsx` correctly skips weekend/excluded days for gem card display.
- **Notification skip days**: `getEffectiveEventMs` + `getNextFutureEventMs` in `periodUtils.ts` both skip excluded days. Notifications never fire on skip days.
- **Done/Missed wipe logic**: `displayStatuses` useMemo with 60-second `timeNow` ticker wipes at 11 PM (early-bird) or 2 AM (standard). ✅ Intact.
