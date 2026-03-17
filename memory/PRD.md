# GemsLogVault — Product Requirements Document
_Last updated: Feb 2026_

## Original Problem Statement
Build a high-end, local-first mobile ledger app called "GemsLogVault" using Expo and SQLite for iOS/Android. The app allows users to track recurring financial obligations ("Gems") organized in "Houses", with alarm notifications, calendar audit logging, charts, and multi-language support.

## Architecture
- **Frontend**: React Native + Expo SDK 51, TypeScript
- **Database**: expo-sqlite (local-first, no backend required)
- **Notifications**: expo-notifications
- **Localization**: i18next (15 languages)
- **Navigation**: expo-router (file-based)

## Core Data Models
```
Gem: {
  id: INTEGER PRIMARY KEY,
  gem_uuid: TEXT NOT NULL DEFAULT '',   // UUID v4 — logical key for notifications & future sync
  house_id, gem_index, name, description, status, amount,
  frequency, frequency_details, start_date, start_time, notes,
  is_frequency_on, frequency_type, custom_interval_days,
  is_alarm_on, alarm_sound_index,
  quantity, unit_label, penalty_amount, penalty_quantity,
  is_trend_on, is_pinned, sort_order, edit_count,
  // Phase 13 — Universal Measurement & Dual-Channel
  is_financial: INTEGER DEFAULT 1,   // 1=financial, 0=measurement
  ch1_enabled: INTEGER DEFAULT 0,
  ch1_label: TEXT DEFAULT '',
  ch1_target: INTEGER DEFAULT 0,
  ch2_enabled: INTEGER DEFAULT 0,
  ch2_label: TEXT DEFAULT '',
  ch2_target: INTEGER DEFAULT 0,
  committed_at, created_at, updated_at
}

House: { id, name, theme_index, description, created_at }
GemLog: {
  id, gem_id, log_date, amount, notes, log_status,
  quantity, penalty_amount, penalty_quantity, adjustment,
  val1: INTEGER DEFAULT 0,   // Phase 13 — channel 1 measurement value
  val2: INTEGER DEFAULT 0,   // Phase 13 — channel 2 measurement value
  created_at
}
AuditLog: { id, gem_id, action, details, timestamp }
Wallet: { id, balance, reserved }
```

## Notification Architecture (Implemented Feb 2026)

### Key Design:
- **UUID-based addressing**: `gem_uuid` (UUID v4) is used as the `notificationId`
- **One-time only**: Notifications fire exactly once at `start_date + start_time`. Never rescheduled.
- **Gatekeeper**: If event timestamp ≤ now, no notification is scheduled (never fires for past events)
- **Deep linking**: Notification payload contains `{ gemId: gem_uuid, gemDbId: gem.id, action: 'OPEN_GEM' }`
- **Auto-dismiss**: Android `timeoutAfter: 12 * 60 * 60 * 1000` (12 hours)
- **Cancellation**: `cancelGemNotification(gemUuid)` called on gem delete, stop, alarm-off, or when gem is logged

### Notification Content:
- **Title**: `{gem.name}`
- **Body**: `{freqDescription} · {HH:MM AM/PM}`

### Files:
- `frontend/services/alarmService.ts` — `scheduleGemNotification(gem)`, `cancelGemNotification(gemUuid)`, `setupNotificationChannel()`, `requestNotificationPermission()`
- `frontend/services/database.native.ts` — gem_uuid column + migration + backfill + importAllData support
- `frontend/services/database.ts` — gem_uuid in web stub
- `frontend/app/(tabs)/_layout.tsx` — deep-link notification tap handler
- `frontend/app/(tabs)/index.tsx` — cancel on log (replaced handleGemLogged)
- `frontend/app/gem/review.tsx` — scheduleGemNotification on save
- `frontend/components/gem/CalendarAudit.tsx` — cancel on audit log entry
- `frontend/components/gem/ActionHeader.tsx` — cancel on stop/delete
- `frontend/app/gem/[gemId].tsx` — passes gemUuid to CalendarAudit

## What's Been Implemented

### Phase 1-10 (Previous Sessions)
- House/Gem CRUD
- Calendar audit logging with bulk fill
- Wallet / Bars system
- Theme system (per-house accent colors)
- Mini trend line charts + TrendLineChart
- Localization (15 languages: EN, HI, TA, TE, KA, ML, MR, BN, GU, PA, OR, AS, UR, ZH, ES)
- Settings screen: language picker, theme toggle, backup/restore
- Sort/filter on home dashboard (by upcoming timestamp)
- Backup & restore (encrypted JSON export)

### Phase 11 (Previous Session — UI Fixes)
- Fixed text overflow on Settings screen (flex: 1 layout)
- Fixed language picker dropdown (maxHeight + internal ScrollView)
- Corrected native translations across all 15 locale files
- Added missing i18n keys (gn.on, gn.off, trend_disabled_hint)
- Identified and resolved Metro bundler cache issue (.metro-cache)

### Phase 13 (Feb 2026 — Universal Measurement & Dual-Channel Tracking)
- Added `is_financial` flag to gems (1=financial/cost, 0=measurement/no-cost)
- Added dual measurement channels per gem: `ch1_enabled`, `ch1_label`, `ch1_target`, `ch2_enabled`, `ch2_label`, `ch2_target`
- Added `val1`, `val2` to gem_logs for storing measurement readings
- **`new.tsx`**: Mode selector toggle ("Things have cost" vs "No cost / Measure"), channel config UI
- **`review.tsx`**: Passes all Phase 13 fields to database on save
- **`[gemId].tsx`**: Hero section conditionally shows channel labels (e.g. "Systole · Diastole") instead of `₹0.00` for non-financial gems
- **`CalendarAudit.tsx`**: Log modal shows channel input fields for non-financial; log history shows val1/val2 with labels; monthly stat shows "readings" count instead of currency; missed logs auto-labelled "No Reading Logged" with zero penalty
- **`index.tsx`**: House list gem cards show channel labels for non-financial gems
- **`database.native.ts`**: Schema migration for new fields with backward-compat try/catch
- **`database.web.ts`**: Web stub updated with all Phase 13 fields (critical fix by testing agent)
- **`TrendLineChart.tsx`**: Dual-channel trend rendering (ch1/ch2 actual + target lines, null for missed)
- **`MiniTrendLine.tsx`**: Dashboard sparklines support dual-channel data


### Phase 14 (Feb 2026 — Localization Completion & UI Polish)
- Fixed 5 issues from user feedback (message 316):
  1. **Localization Gaps (P0)**: Added 6 new i18n keys to all 15 locale files (`gn.ch_name_unit_ph`, `gn.ch_target_ph`, `ca.enter_ph`, `ca.enter_reading_ph`, `ca.channel_1_default`, `ca.channel_2_default`). Updated `new.tsx`, `CalendarAudit.tsx`, `index.tsx` to use `t()` for all hardcoded placeholder texts. Fixed `translateSystemNote()` to strip `| Freq: X | Alarm: Y` from audit trail so "Alarm On" no longer shows raw English. Fixed `toLocaleDateString('default', ...)` → `i18n.language` in CalendarAudit.
  2. **Default Frequency = Day (P1)**: `new.tsx` frequency state now defaults to `'day'` instead of `'month'`.
  3. **Settings Cleanup (P1)**: Removed "Eagle's View" section (and its related imports/state: `overdueCount`, `getHouses`, `getGems`, `getLastLogDates`, `isGemOverdue`). "Scheduled Alarms" section kept — it shows next 10 expo-notifications with cancel buttons.
  4. **Sort Modal Theme (P2)**: Sort modal now uses `colors.bg.tertiary`, `colors.accent+'22'` for selected, `colors.bg.card` for close button — fully theme-aware.
  5. **Back Button (P2)**: Audited all `<Modal>` across app — all have `onRequestClose`. Only `LegalConsentModal` intentionally omits it (user must accept terms).


- Complete rewrite of `alarmService.ts`:
  - Removed: `scheduleGemAlarm`, `cancelGemAlarm`, `cancelGemAlarmById`, `handleGemLogged`, `scheduleNextOccurrence`
  - Added: `scheduleGemNotification(gem)`, `cancelGemNotification(gemUuid)`
  - Android HIGH importance channel, exact delivery, 12h auto-dismiss
- Stubbed out `overdueNotification.ts` (feature removed)
- Deep-link handler in `_layout.tsx` using `addNotificationResponseReceivedListener`
- Updated all call sites: CalendarAudit, ActionHeader, index.tsx, review.tsx

### Phase 15 (March 2026 — Universal Search, House Migration & Hold-to-Edit)
- **Universal Search**: Search bar on dashboard grays out house cards (opacity 0.3) on focus; queries all gems across houses; results show themed house badges; X button clears search and restores dashboard.
- **House Migration**: House chooser dropdown added to Create/Edit Gem screen (`new.tsx`). Defaults to current house; disabled if house at capacity. On save, gem migrated to new house with lowest available `gem_index`.
- **Hold-to-Edit**: Edit button on gem cards converted to long-press gesture with progress ring (matching Hold-to-Delete UX).
- **i18n Fix (P0)**: Fixed `t('gn.select_house')` → `t('gn.house')` in `new.tsx` (3 occurrences). Key `gn.house = 'House'` already existed in all 15 locale files.
- **Critical Bug Fixed by Testing Agent**: `getAllGemsWithHouse` and `migrateGemHouse` were missing from `database.web.ts`. Added in-memory stubs so Universal Search works on web preview.
- **Files changed**: `new.tsx`, `database.web.ts` (testing agent), `database.native.ts`, `AppContext.tsx`, `index.tsx`, all 15 locale files.

## Fixes (March 2026 — Fork Session 5)
### Fixed in this session:
1. **Critical: UTC vs Local date bug in log saving (P0)**: `handleOpenQuickLog` in `index.tsx` line 560 was using `new Date(effectiveMs).toISOString().split('T')[0]` (UTC date) to compute `qlDate`. But `getPeriodBounds` returns LOCAL date. In IST (+5:30), this caused logs to be saved as "yesterday" — making the home screen always show "Hold to Log" after marking done (period mismatch). Fixed: `format(new Date(effectiveMs), 'yyyy-MM-dd')` (local date, matches `getPeriodBounds`).
2. **Timestamp text color always neutral (P1)**: Removed all `periodStatus`-based color changes from `dueColor`. Timestamp now always shows `colors.text.tertiary` regardless of completed/missed/pending state. Completed and missed state communicated via the checkbox (✓/✕) only, not the timestamp text color.
3. **Metro cache cleared + expo restarted**: Fresh bundle (all session 3-5 changes now included).

## Fixes (March 2026 — Fork Session 4)
### Fixed in this session:
1. **Removed `isOverdue` indicators entirely (P0)**: The red `!` badge and red due-timestamp color for unlogged events were removed from `GemCard`. These were added by a previous agent and were NOT part of the original design. Removed: `isOverdue` prop, `if (isOverdue) return colors.status.error` from dueColor, badge JSX, `overdueBadge` styles, and `isGemOverdue` import. Timestamp now correctly stays neutral for unlogged pending events.
2. **Amber dot stays clean**: The amber dot (6px #F59E0B) at grace window remains as-is — appears BEFORE the due text, only when today's event time has passed and is within 12h grace. No other visual effects.
3. **GemsLogVault transliterated comprehensively (P2)**: All occurrences of "GemsLogVault" in locale TEXT values (not just share_sub) replaced with localized script for 10 locales. This includes `about.header`, `about.text`, `alarms_web`, `share_sub`, and any other text keys. Examples: hi→`जेम्सलॉगवॉल्ट`, ar→`جيمز لوج فولت`, zh→`宝石日志库`, ja→`ジェムズログボルト`. Western langs (de, es, fr, pt, en) remain as "GemsLogVault".
4. **Metro cache cleared + expo restarted** in previous session to ensure all changes bundle fresh.

## Fixes (March 2026 — Fork Session 3)
### Fixed in this session:
1. **Amber dot restored to correct position & behavior (P1)**: The grace-period amber dot (⬤ amber 6px) is now positioned BEFORE the due timestamp text (order: `[amber dot] [bell icon] [due text]`). Original logic preserved: dot shows only when today's event time has PASSED but is within the 12h grace window and the gem hasn't been logged. No effect on timestamp text color.
2. **Universal Search "House" label (P1)**: Uses `t('gn.house')` (localized). Spacing fixed: `marginTop: 4` (was `-6`, causing overlap).
3. **Language picker dropdown (P1)**: Fixed from `left:0, right:0` → `right:0, minWidth:200` — always 200px+ wide, anchored from right side.
4. **Disclaimer checkbox gating (P1)**: Restored: `disabled={!scrolledToBottom}` + `opacity:0.4` until scrolled. Users must read before checking.
5. **GemsLogVault transliterated in Community share_sub (P2)**: Updated 9 locale files (ar, bn, hi, ja, ko, mr, ru, ta, te) to use localized app name in the "Share App" sub-text (e.g., hi: "जेम्सलॉगवॉल्ट", ar: "جيمز لوج فولت", ja: "ジェムズログボルト"). Western languages (de, es, fr, pt, zh) already correct.
- **Metro cache cleared + expo restarted** to ensure all changes reflect in the app bundle.

## Fixes (March 2026 — Fork Session 2)
### Fixed in this session (Fork Job - Bug Batch 2):
1. **P0: Home Screen Header Layout** — `headerLeft: flex:2` / `headerRight: flex:1` layout corrected in `index.tsx`. App title gets 2/3 width, BarMeter wallet indicator gets 1/3 width. Visually balanced on 390px mobile viewport.
2. **P0: Disclaimer 'Continue' Button Visibility** — `LegalConsentModal.tsx` topBar now uses dynamic `Math.max(insets.top, 20) + 8` paddingTop (was hardcoded `Platform.OS === 'ios' ? 54 : 36`). Footer already had `Math.max(insets.bottom, 20) + 14` for button visibility.
3. **P1: Language Picker State Sync** — `LanguagePicker` in `LegalConsentModal` now initializes `selected` from `i18n.language` (not hardcoded 'en'). `useEffect` syncs on `i18n.language` changes. `useLanguage` hook persists via SecureStore AND i18n event listener.
4. **P2: Community Section Translations** — All 15 locale files have localized "Google Play" text in `rate_sub` key (e.g., hi: 'गूगल प्ले', ar: 'غوغل بلاي', ko: '구글 플레이', zh: '谷歌应用商店'). `share_sub` keeps 'GemsLogVault' as a proper noun — correct behavior.
- **Testing**: All 4 fixes validated with testing agent (iteration_38.json) — 100% pass rate.

## Latest Fixes (March 2026 — Fork Stabilization)
### Fixed in previous fork session:
1. **P0: zh.ts Mandarin crash** — Removed duplicate `on`/`off` keys in `gn` section; added missing i18n keys (`lang_confirm_title`, `lang_confirm_msg`, `manual_restart_title`, `manual_restart_msg`, `universal_search_placeholder`, `all_reviewed`, `keep_scrolling`, `active_days`, `peak`, `adj`) to zh.ts
2. **P0: All 15 locale files** — Same duplicate `on`/`off` bug fixed across ALL 13 remaining locales; added all missing keys (active_days, peak, adj, all_reviewed, keep_scrolling, universal_search_placeholder) to all locales. Added `lang_confirm_*` and `manual_restart_*` keys to 10 locales that were missing them.
3. **P1: SafeAreaView upgrade** — `[gemId].tsx` and `settings.tsx` now import `SafeAreaView` from `react-native-safe-area-context` (was from 'react-native') for reliable status bar handling on all Android devices
4. **P1: Home screen header overflow** — Added `flex: 1, marginRight: 8` to left view in header so BarMeter wallet indicator never gets pushed off screen in longer languages (Hindi, Arabic, etc.)
5. **P1: FinancialAnalytics translations** — Replaced hardcoded `Total:`, `active days`, `Peak`, `Target` strings with `t('fa.total')`, `t('fa.active_days')`, `t('fa.peak')`, `t('oi.target_label')`
6. **P1: CalendarAudit translations** — Replaced hardcoded `adj` abbreviation with `t('ca.adj')`
7. **P2: UI Flicker fix** — `_layout.tsx` hideSplash now pre-checks legal consent BEFORE calling setShowSplash(false) to prevent brief flash of main UI before disclaimer modal appears (React 18 batches the two state updates)
8. **Tech debt: database.ts** — Fixed orphaned function body (TypeScript TS1128 error); `updateGemPin` now has proper function declaration
9. **Tech debt: en.ts** — Removed duplicate `on`/`off` keys; fixed hardcoded 'Opening Vault...' and '⚠ Integrity Warning' strings in index.tsx to use `t('dp.loading')` and `t('dp.integrity_warning')`

## Known Issues / Caveats
- **Metro Cache**: Always delete `/app/frontend/.metro-cache` + restart expo when changes don't reflect
- **HMR disabled**: `CI=true` in supervisor config disables hot reload; must force-reload Expo Go app
- **Web platform**: Notifications are no-ops on web (Platform.OS === 'web' guard in alarmService)
- **Purchase Bars**: Wallet "Purchase Bars" feature is a visual placeholder (MOCKED)

## Phase 18 (Feb 2026 — Synchronized Guardrail & Tick Clearing)
- Replaced flat 02:00 AM rule with two pure helpers: `getEventWindowEnd(eventMs)` and `getEventWindowStart(eventMs)`.
  - Early-bird (start_time ≤ 05:00): window = 23:00 Day N-1 → 23:00 Day N
  - Standard (start_time > 05:00): window = 02:00 Day N → 02:00 Day N+1
- `displayStatuses` useMemo: uses `lastLogDates[gem.id]` + `gem.start_time` to compute `logEventMs`; shows status only if `now < windowEnd`. One-time gems permanently exempt.
- `handlePenPress` guardrail: blocks if `nowMs < windowStart || nowMs > windowEnd` (unified).
- Amber dot (`isInGrace`): now uses `windowStart/windowEnd` — no more 12h hardcode.
- Due label: flips to "Next:" at `windowEnd` — no more 12h hardcode.
- Same-Day Protection automatic: if a Day 17 event is logged early, its `windowEnd` = Day 18 02:00 AM so Day 17's cleanup never touches it.
- Removed: `lastLogCreatedAts` state, `getLastLogCreatedAts` import, `getLogicalDay` helper.
- Testing: 100% pass (iteration_41.json, 10/10 tests).


- **displayStatuses** useMemo in index.tsx: filters `periodStatuses` through `getLogicalDay()`. Recurring gems show tick/cross only if `created_at` of last log falls within the current logical day (02:00 AM → 01:59 AM). One-time gems (`is_frequency_on=0`) are exempt — permanent status.
- **getLogicalDay(ms)**: if hour < 2, maps to previous calendar date, so midnight–01:59 is still "yesterday's session."
- **getLastLogCreatedAts()**: new DB function in all 3 files (native/ts/web) — returns `MAX(created_at)` per gem excluding system logs.
- **upsertGemLog UPDATE path**: now refreshes `created_at = Date.now()` so re-saving a log correctly restarts the 02:00 AM window.
- **Foreground refresh**: `timeNow` ticks every 60s → `displayStatuses` recomputes automatically at 02:00 AM.
- **Testing**: 100% pass (iteration_40.json). 3 bugs caught + fixed by testing agent: timeNow TDZ, missing web stub, web UPDATE path.


- **Smart Default**: Quick-log modal now defaults to "Done" (completed) state for unlogged gems. Previously logged gems (completed/missed) retain their existing status. Change: `setQlStatus(periodStatuses[gemId] ?? 'completed')` in `handlePenPress` (index.tsx line 583).
- **Future-Event Guardrail**: `handlePenPress` blocks modal opening if the gem's effective event date is a future calendar day. Uses simple string date comparison (`eventDate > today`). Exception: 2-hour grace window allows logging between midnight and 1:59 AM when the event is exactly tomorrow.
- **Alert**: `Alert.alert('', t('gn.future_log_restriction', { gemName: gem.name }))` shown when blocked (no-op on web, works natively).
- **i18n**: `gn.future_log_restriction` key added to all 15 locale files (en, hi, zh, es, ar, fr, bn, pt, ru, de, ja, ko, te, ta, mr) with native-language translations.
- **Testing**: All 5 tests passed (iteration_39.json) — app load, modal open, smart default, future guardrail, i18n keys.

## Log Modal & Analytics Polish (Mar 2026)
4 fixes verified (iteration_45.json — 100% pass):
1. **Auto-fill target**: Both card (handlePenPress) and calendar (openDay) now pre-fill channel inputs with gem's ch1_target/ch2_target for non-financial gems. Existing logged values still take priority. Blank only if ch_target=0.
2. **Analytics text**: `flexDirection:'row', flexWrap:'wrap'` View with separate Text per bullet — no more mid-word line breaks for long channel labels.
3. **Modal height uniformity**: Card modal `contentContainerStyle={{ padding:24, gap:12 }}` matches CalendarAudit's `modalBox: { padding:24, gap:12 }` exactly.
4. **Localization**: `enter_ph` key with `{{label}}` interpolation confirmed in all 15 locale files.

## Universal Search Sort Bridge (Mar 2026)
Sort logic wired to globalSearchResults (iteration_44.json — 100% pass):
- **`sortedGlobalGems` memo**: New computed state that applies `sortField`/`sortDir` to `filteredGlobalGems`. Shares state with house-level sort — no extra sync needed.
- **`SORT_KEYS_SEARCH`**: Search-mode sort shows 6 cross-house options: Newest, Name, House (A–Z), Amount, Frequency, Due Date. House-mode still shows 8 options (adds Custom, Index, Status).
- **Sort by House**: Groups global search results by `house_name` alphabetically.
- **Sort by Due**: Uses `getEffectiveEventMs(gem, null, nowMs)` globally without house period context.
- **FlatList**: Uses `sortedGlobalGems` (sorted) in search mode, not `filteredGlobalGems` (unsorted).
- **i18n**: `sort_house` key added to all 15 locale files.

## UI Logic Refinements (Mar 2026)
3 logic fixes verified (iteration_43.json — 100% pass):
1. **Amber Dot Tightened**: `isInGrace` now uses `now >= d.getTime()` — fires at actual gem event time (e.g. 4:00 PM), not at window start (2:00 AM).
2. **Search Header Lockdown**: When `isSearchFocused`, house name + Edit/Report/Delete buttons get `opacity:0.3 / pointerEvents:none`; Sort button stays active to allow sorting global search results.
3. **Modal Data Binding**: New `qlGem` state stores the full gem object at `handlePenPress` time with `globalGems` fallback — modal and save handler no longer use `localGems.find()`, enabling cross-house logging from global search.

## Batch Bug Fixes (Feb 2026)
All 5 user-reported bugs fixed and verified (iteration_42.json — 100% pass):
1. **Guardrail Bug**: Gems like "semester"/"math" now loggable — `getEventDateInPeriod` used instead of `getEffectiveEventMs` in `index.tsx` line 606.
2. **Calendar Default Date**: `CalendarAudit.tsx` uses `new Date(new Date().setHours(12, 0, 0, 0))` to prevent timezone shift to yesterday.
3. **Calendar Modal State**: `openDay()` defaults `modalStatus` to `'completed'` for unlogged days — modal opens on "Done" not "Clear".
4. **Localization Consistency**: `freq_day` key updated to "Daily" equivalent in all 15 locale files (en, de, es, ja, ko, ru, mr, ta, te, ar, fr, hi, zh, pt, bn).
5. **Wallet Spacing**: `BarMeter.tsx` count Text has `marginLeft: 8` for proper icon/number spacing.

## Credit Ledger System & Input Validation (Feb 2026)
Fully verified (iteration_49.json — 100% pass, 8/8 tests):
- **DB**: `credit_amount REAL DEFAULT 0` column added to `gem_logs` via safe migration
- **`upsertGemLog`**: 12-param signature; all 8 call sites updated across `index.tsx` and `CalendarAudit.tsx`
- **Quick-log modal**: Blue credit field — financial: "CREDIT AMOUNT (₹)", measurement: "CREDITS"
- **Calendar modal**: Blue credit field for completed entries; blue dot (#0891b2) on calendar cells with `credit_amount > 0`
- **Bulk Entry**: Completely removed from `CalendarAudit.tsx` (states, handler, button, modal)
- **Analytics Credit Ledger**: New 5-row section (Carried Over, Period Credits, Period Outstanding, Total Credits, Total Outstanding) with blue accent border
- **Custom date picker**: Prefills with today's date when first opened
- **Global keyboard types**: Changed `numbers-and-punctuation` → `decimal-pad` on all amount/credit inputs
- **15 locale files**: Added `label_credits_measurement`, `label_credit_amount_financial`, `tbl_carried_over`, `tbl_period_credits`, `tbl_period_outstanding`, `tbl_total_credits`, `tbl_total_outstanding`

## Analytics Chart & Reporting Engine Revamp (Feb 2026)
Fully verified (iteration_48.json — 100% pass, 10/10 tests):
- **New `MeasurementChart.tsx`**: SVG line chart with broken-line segments (null=gap), ±100% deviation cap with "+" badge, Y-axis auto-scales 0→2×target, dual-series support (ch1/ch2 channels), dashed baseline at target
- **`FinancialAnalytics.tsx`**: Range-aware chart data loading (weekly=7d, monthly=MTD, lifetime/custom=90d cap, regressive from today), `gemStartDate` constraint for line initiation, fixed-height `trendCard` container (minHeight:150) above range tabs
- **Custom Date Picker**: DD-MM-YYYY auto-hyphenation input mask, Apply disabled until both dates valid, Cancel returns to previous range tab (no orphaned highlights), ISO conversion on Apply
- **Stats Table**: Reactive to all tab switches, REPORT RANGE header in DD-MM-YYYY format
- **15 locale files**: Added `label_custom_range` key, updated `start_ph`/`end_ph` to DD-MM-YYYY format

## Trend Line Feature Removal (Feb 2026)
Complete removal verified (iteration_47.json — 100% pass, 8/8 tests):
- **Deleted**: `TrendLineChart.tsx`, `MiniTrendLine.tsx` component files
- **`index.tsx`**: Removed `MiniTrendLine` import, `INELIGIBLE_TREND_FREQ`, `isTrendEligibleForGem`, `sparklineData` state, 90-day data loading loop, and sparkline props from GemCard
- **`FinancialAnalytics.tsx`**: Removed `TrendLineChart` import, `trendData`/`trendData2` state, 90-day chart loading block, and entire "90-Day Trend Line" render section
- **`review.tsx`**: Removed `isTrendOn` from destructuring and "Trend Line" ReviewRow
- **`OriginalIntent.tsx`**: Removed `trendLineDisplay` variable and "Trend Line" Row
- **`new.tsx`**: Removed `isTrendOn: 0` from pendingGemData; removed stale `setIsTrendOn` call (was ReferenceError)
- **`AppContext.tsx`**: Removed `isTrendOn: number` from PendingGemData interface
- **7-day sparkline** in FinancialAnalytics is preserved and still working
- DB schema `is_trend_on` column retained for backward compatibility (always 0)

## Prioritized Backlog

### P0 (Critical)
- None currently

### P1 (Important)
- Gem Data Export & Sharing: Image + PDF export
- Production Build Readiness: Log stripping, final checks, app store preparation
- Technical Blueprint: Final architectural report document

### P2 (Nice to Have)
- "Send Gem" via Messaging: Share gem snapshot for import by another user
- Refactor `index.tsx`: Break down the large dashboard monolith into smaller components/hooks
- Refactor `new.tsx`: Break down the large gem creation form

## Key Debugging Notes
1. Metro cache at `/app/frontend/.metro-cache` must be deleted when code changes don't appear
2. Force-close and reopen Expo Go app after restart to get new bundle (CI=true disables HMR)
3. `expo-crypto 15.x` provides `Crypto.randomUUID()` (synchronous)
4. Notifications use lazy-loaded `expo-notifications` to prevent crash in Expo Go SDK 53
