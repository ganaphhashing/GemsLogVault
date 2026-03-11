# GemsLogVault — Product Requirements Document

## Last Updated: March 2026 — Trendline Scale Fix + Eligibility Guard

### March 2026 — Trendline Chart Fixes & Eligibility Guard (Current Session)

**Y-Axis Scale Fix (P0):**
- Fixed `MiniTrendLine.tsx` and `TrendLineChart.tsx`: when `baselineValue` is set, the **top of the chart = baseline value**, making actual logged amounts render as a visible % of the baseline target.
- Previous logic: `yMax = max(data, baseline) * 1.25` (baseline floated at 80% height)
- New logic: `yMax = baseline` (when baseline > 0) so the dashed baseline line sits at the chart top
- For gems without a baseline: auto-scale falls back to `dataMax * 1.25`

**Trend Toggle Eligibility Guard (New Requirement):**
- Trendline is only meaningful for 90-day tracking of recurring, sub-monthly, non-zero gems.
- The trendline toggle in `new.tsx` (Create/Edit Gem screen) is now **disabled + grayed out** (opacity 0.4) when:
  1. **One-time events** (`is_frequency_on = false`)
  2. **Frequency > 31 days** (quarter, half-year, year, two-years, or custom interval > 31)
  3. **Zero planned amount** (`amount <= 0`)
- When disabled: toggle shows grayed state, `effectiveTrendOn = false`, saves `is_trend_on: 0` to DB
- Helper text: "Not available: requires recurring frequency ≤ 1 month and planned amount > 0"
- `isTrendEligibleForGem()` helper added to `index.tsx` — sparkline on GemCard is hidden for ineligible gems even if `is_trend_on = 1` was stored.

**Files Modified:**
- `frontend/components/charts/MiniTrendLine.tsx` — yMax scale fix (baseline at top)
- `frontend/components/charts/TrendLineChart.tsx` — yMax scale fix (baseline at top)
- `frontend/app/gem/new.tsx` — eligibility computation + disabled toggle UI
- `frontend/app/(tabs)/index.tsx` — `isTrendEligibleForGem()` + sparkline guard
- `frontend/i18n/locales/*.ts` (all 15) — Added `gn.trend_disabled_hint` key

---



## Original Problem Statement
Build a high-end, local-first domestic ledger app called GemsLogVault. Core mission: data sovereignty and extreme privacy. Use Expo SQLite for all data storage. Strictly NO cloud, NO Firebase, and NO external APIs for user data.

---

## User Personas
- Privacy-conscious individuals tracking domestic expenses
- Users who want complete control over their financial data
- People who track recurring expenses (rent, utilities, subscriptions)

---

## Core Requirements

### Data & Security
- Local SQLite storage (expo-sqlite)
- HMAC-signed database tied to Device ID (expo-crypto)
- 3-year rolling data purge with aggregated legacy balances
- Local encrypted backups (.glv files) rejected if older than 72 hours

### Structure & Numbering
- Up to 15 Houses, 50 Gems per House
- "Smallest Available Index" logic for creating items (#01-#15, #01-#50)
- House cannot be deleted until all Gem slots are empty

### Bar Economy
- Local wallet with 300 Bar capacity
- Creating, editing, renewing a Gem costs 1 Bar
- Drafts reserve a Bar (returned on cancellation)
- Simulated in-app purchases: 100 or 200 Bars

### UI/UX
- 15 unique textured gradient themes
- Newly committed Gems appear at top
- Gem Detail: 4 segments (Actions, Analytics, Intent, Calendar/Audit)

### Reporting
- 4-table House Reports (Intent, Execution, Financials, Activity)
- Drafts excluded from reports

---

## Architecture

```
/frontend
├── app/
│   ├── (tabs)/
│   │   ├── index.tsx          # Main Dashboard (Houses + Gems list)
│   │   ├── settings.tsx       # Settings (Backup, Security, Eagle's View)
│   │   └── wallet.tsx         # Bar wallet screen
│   ├── gem/
│   │   ├── [gemId].tsx        # Gem Detail (4 segment tabs)
│   │   └── new.tsx            # Create/Edit Gem form
│   ├── house/[houseId]/
│   │   └── report.tsx         # Single House Report + PDF Export
│   └── _layout.tsx
├── components/
│   ├── gem/
│   │   ├── ActionHeader.tsx   # Gem actions (commit, stop, renew, delete)
│   │   ├── FinancialAnalytics.tsx  # Charts + Monthly Comparison Widget
│   │   ├── CalendarAudit.tsx  # Calendar + Bulk Fill + Audit Log
│   │   └── OriginalIntent.tsx
│   ├── charts/
│   │   ├── SparklineChart.tsx
│   │   └── TrendLineChart.tsx
│   └── ui/
│       ├── GradientCard.tsx
│       ├── BarMeter.tsx
│       └── HoldButton.tsx
├── services/
│   ├── database.native.ts     # SQLite for iOS/Android
│   ├── database.web.ts        # In-memory for web preview
│   ├── database.ts            # Fallback (same as web)
│   ├── pdfExport.ts           # Multi-house PDF export
│   ├── backup.ts              # Encrypted .glv backup
│   └── crypto.ts              # HMAC + device fingerprint
├── store/
│   └── AppContext.tsx         # Global state (wallet, houses, gems)
├── utils/
│   └── overdueUtils.ts        # isGemOverdue() frequency logic
└── constants/
    ├── Themes.ts              # 15 gradient themes
    └── Colors.ts
```

---

## Implemented Features (Changelog)

### Phase 1 — Core (Completed)
- Houses and Gems CRUD with Smallest Available Index logic
- Bar economy (create, edit, renew cost 1 Bar; drafts reserve)
- HMAC-signed SQLite database
- 3-year FIFO data purge with legacy_balance aggregation
- Encrypted local backup/restore (.glv files, 72h freshness)
- 15 gradient themes
- Gem Detail with 4 segments (Actions, Analytics, Intent, Calendar)
- Audit log for all gem actions

### Phase 2 — High-Value Features (Completed)
- Quick-Log button on Gem Cards (⚡ Log)
- 7-day Sparkline chart + 30-day Trend Line chart in Analytics
- PDF export for single House Report (4-table format)
- Search/filter on main dashboard

### Phase 3 — Advanced Features (Completed — Feb 2026)
- **Crash Fix**: gem/[gemId].tsx loading screen crash (try/finally in loadGem)
- **Select Days Frequency**: Full weekday picker (Sun–Sat) in New/Edit Gem form. `frequency_details` column added to all 3 DB files with safe migration. GemCard + Detail Hero show "Mon, Wed, Fri" not raw key.
- **Overdue Badge**: Red `!` badge on Gem Cards — daily/weekly/monthly/select_days aware. Clears on ⚡ Quick-Log.
- **Monthly Comparison Widget**: "This Month vs Last Month" with ↑↓ arrows + % change in Analytics tab
- **Bulk Date Log Entry**: "Bulk" button in Calendar header. Pre-fills base amount. For select_days gems, only fills scheduled weekdays. Free (0 bars).
- **Multi-House PDF Export**: 📤 button on dashboard → single PDF covering all houses/gems. Frequency shown as day names in PDF.
- **Eagle's View Settings**: "Total Overdue Actions" counter in Settings (red when >0)
- **DB Helpers**: `getLastLogDates(gem_ids)` added to all 3 DB files

### Phase 4 — UI/UX Corrections (Completed — Dec 2025)
- **Light/Dark Theme Support**: Automatic system theme detection via `useColorScheme()`. All screens and components now use `useThemeColors()` hook for dynamic styling. Jewel-tone gradients remain vibrant on both light and dark backgrounds.
- **Improved Empty State**: Replaced emoji with minimalist SVG line-sketch house icon (`EmptyHouseIcon.tsx`). New hint text: "Your vault is empty. Secure your first House to begin logging." Web-compatible version created for Expo web preview.
- **House Metadata & Interactive Info**:
  - Added `description` column to `houses` table (both native and web DB with safe migration).
  - Updated "New House" form with "Description (optional)" text field.
  - Added `(i)` info icon to each House Tab.
  - Info icon opens modal showing House Name, Description, and Theme.
  - "Edit House" button in modal enables editing Name and Description.
  - Save updates house details via `updateHouseAction`.
- **Layout & Validation Fixes (Dec 2025)**:
  - House Name: `maxLength={30}` with "0/30" character counter.
  - House Description: `maxLength={150}` with "0/150" character counter.
  - Dashboard header: `numberOfLines={1}` + `ellipsizeMode="tail"` for long names.
  - Info/Edit modals: Wrapped in `<ScrollView>` for long content; sticky buttons at bottom.
  - House Tab `(i)` icon: Fixed position with `flexShrink: 0` regardless of name length.
  - House tabs fixed width (`width: 100`) to prevent expansion with long names.
- **UI & Logic Enhancements (Dec 2025)**:
  - House Tab horizontal scroll bar visible when tabs exceed screen width.
  - House Index Badge (#01, #02) visible in New House and Edit House modals.
  - Theme Selection re-enabled in Edit House drawer (horizontal scrolling picker).
  - House Report (on-screen and PDF) includes House Description in header section.
  - Multi-House PDF Export includes house descriptions with styled blockquote.
  - Note: Theme selection in Edit modal may be cut off in web preview but works on native.

### Phase 8 — Dashboard Sorting, Edit Mode, Audit Trail & Calendar Parity (Completed & Verified — Mar 2026)

**DB Schema** (safe `ALTER TABLE` migrations, no data loss):
- `gems.is_pinned INTEGER DEFAULT 0` — persists pin state
- `gems.sort_order INTEGER DEFAULT 0` — persists custom drag order
- `gems.edit_count INTEGER DEFAULT 0` — auto-increments on every `editGem()` call

**Dashboard Sorting & Organisation:**
- **Sort Button** (`sort-btn`) in house bar → opens modal with 8 options: Newest, Name, Gem #, Amount, Frequency, Status, Due Date, Custom Order
- **Asc/Desc toggle** — direction arrow (↑/↓) shown on sort button
- **Pinned gems always stay at top** regardless of active sort
- **Edit Mode** (`gem-edit-mode-btn`) — activates ↑/↓ reorder arrows on each card; custom order saved to `sort_order` column
- **Pin toggle** (bookmark icon, visible only in Edit Mode) — `updateGemPin()` persists immediately

**Gem Card Refinements:**
- **Checkbox Labels**: "Done" (green), "Missed" (red), "Mark Status" (gray) next to circular checkbox
- **Checkbox on ALL gems** — including one-time (is_frequency_on=0)
- **One-Time gem label**: "Due: Mar 3, 2026, 9:00 AM" (replaces "No Freq")
- **12-hour time on ALL due dates**: "Due: Mar 1, 2026, 9:00 AM", "Next: Apr 1, 2026, 9:00 AM"
- **House-Bar Pencil** (`house-pen-btn`, 1s hold) → Quick-Log Modal for today: gem chip picker + status (Done/Missed/Clear) + amount + notes → saves via `upsertGemLog()`

**Gem Detail — Intent & Audit Trail:**
- **Alarm row**: Sound name · Enabled/Off (e.g. "Single Beep – Low · Off")
- Removed "Activated" row
- **Last Edited**: formatted timestamp12h
- **Edit Count**: integer, starts at 0
- **Description/Notes** text now uses `Colors.text.primary` for full contrast

**Calendar Entry Parity:**
- **Status dots** on calendar days: green = completed, red = missed (with matching border)
- **Tri-state status selector** in log modal: Clear / Done / Missed buttons (each with their colour)
- Status persists to `log_status` column on `gem_logs`

**PDF Export:**
- All audit trail timestamps now formatted as "Mar 3, 2026, 10:30 PM" via `formatPdfDateTime()`

**New Utilities:**
- `periodUtils.ts` exports: `format12hTime`, `formatDateWith12h`, `formatTimestamp12h`
- `getPeriodBounds()` handles `is_frequency_on=0` → returns `{ start: start_date, end: start_date }`
- **Tri-State Circular Checkbox**: Replaces Log button. Long-press (1s) cycles ⚪→✅→❌→⚪ with haptic feedback. Writes `completed`/`missed` logs or deletes log for the period.
- **Navigation Guard (Fixed)**: `longPressJustFired` useRef flag prevents outer card `onPress` from firing when long-press on checkbox fires. Resets 100ms after `pressOut` — handles all timing scenarios. Verified: all 3 cycle transitions stay at /(tabs) on web.
- **Dynamic Due Indicators**: Replaces ACTIVE badge. Shows "Due: 1 Mar" (unmarked) or "Next: 1 Apr" (marked) based on calendar period.
- **Quick-Edit Pen Icon**: Feather `edit-2` vector icon (replaces broken `✎` text). Long-press (1s) navigates to Gem Detail Calendar tab. No visual artifacts.
- **Recurrence Engine**: After marking Done/Missed, auto-schedules next notification via `scheduleNextOccurrence()`.
- **Notification Center**: Settings → "Scheduled Alarms" section — lists gems + times + Cancel buttons. Web shows "active on mobile" message.
- **YoY Analytics**: In Gem Detail Financial tab — Year-over-Year toggle comparing current month vs same month last year. Table rows: Total Spent (with ↑↓% shift), Completed, Missed. New gems show **N/A** for last-year column when no prior data exists.
- **DB Schema**: Added `log_status` to `gem_logs` table. New functions: `getPeriodLogStatus`, `deleteGemLogForDate`.
- **Period Utils**: New `utils/periodUtils.ts` with `getPeriodBounds`, `getNextPeriodStart`, `getDueSinceLabel` — handles all 9 frequency types.

### Phase 6 — Gem Creation Architectural Overhaul (Completed — Mar 2026)
- **Draft → Active flow**: Removed Draft system; gems created directly as `active` via Review Screen.
- **New `/gem/review` screen**: High-end summary screen with Gem badge, all details table, 1-Bar cost warning, and "Confirm & Create Gem (1 Bar)" / "Back to Edit" buttons.
- **Start Date + Time**: Custom inline mini-calendar picker + HH:MM ▲/▼ selector. Auto Day of Week label.
- **Advanced Frequency Engine**: On/Off toggle + 9 chips (Day/Week/Fortnight/Month/Quarter/Half-Year/Year/2 Years/Custom N Days 1–365).
- **Alarm System**: On/Off toggle + 10-sound dropdown. Web Audio API for preview on web; expo-notifications for native scheduling.
- **DB Schema**: Added `start_time`, `is_frequency_on`, `frequency_type`, `custom_interval_days`, `is_alarm_on`, `alarm_sound_index`. Safe migration. All drafts migrated to active.
- **New Files**: `constants/FrequencyTypes.ts`, `services/alarmService.ts`, `app/gem/review.tsx`.
- **Colors.ts**: Added `accent` to DarkColors/LightColors (Emerald jewel tone).

### Phase 5 — Gem Flow Constraints & UI Fixes (Completed — Mar 2026)
- **Gem Index Badge**: Read-only "Gem #01" badge displayed on New Gem, Edit Gem, and Gem Detail screens.
- **Gem Name maxLength=30**: Enforced via `maxLength={30}` with live "0/30" counter (subtle tertiary color).
- **Gem Description**: `maxLength={150}` with "0/150" counter. `multiline={true}`, `numberOfLines={4}`, `minHeight: 90` — supports Enter key and proper line wrapping.
- **Gem Notes**: `maxLength={200}` with "0/200" counter.
- **Amount Cap (₹1 Billion)**: Silently clamps input at 1,000,000,000 — no alert popup. Label shows "Max ₹1,00,00,00,000".
- **GemCard Truncation**: `numberOfLines={1}` + `ellipsizeMode="tail"` — 30-char max names render on one line without layout issues.
- **PDF Activity Table**: Fixed — now shows `#01 GemName` prefix format (same as Intent, Execution, Financials tables). All 4 tables now consistently include Gem Index.

---

## Database Schema

- **wallet**: id, balance, reserved
- **houses**: id (1-15), name, **description**, theme_index, created_at
- **gems**: id, house_id, gem_index (1-50), name, description, status (draft/active/stopped), amount, frequency (daily/weekly/monthly/**select_days**), **frequency_details**, start_date, notes, legacy_balance, committed_at, created_at, updated_at
- **gem_logs**: id, gem_id, log_date, amount, notes, created_at
- **audit_log**: id, gem_id, action, details, timestamp
- **metadata**: key, value (db_hmac, db_signed_at)

---

### Phase 10 — Advanced Features & Financial Precision (Completed — Mar 2026)

**P0 — Critical Fixes:**
- **Floating-point Rounding**: Created `utils/currency.ts` with `roundCurrency(n)` (uses `Math.round((n+EPSILON)*100)/100`). Applied `.toFixed(2)` throughout — all currency values now display exactly 2 decimal places. 20.0998 → **20.10** ✅
- **Calc Limit**: `CALC_LIMIT = 1e9` constant defined with `CALC_LIMIT_MSG` warning string.
- **Keyboard Avoiding**: Wrapped `ScrollView` in `KeyboardAvoidingView` (behavior: 'padding' on iOS, 'height' on Android) in New Gem and Edit Gem screens.
- **Intent Tab Contrast FINAL FIX**: Replaced static `Colors` (always DarkColors) with `useThemeColors()` hook in `OriginalIntent.tsx`. Text now uses `colors.text.primary` correctly on both light/dark themes. `fontWeight: '700'` for notes text.

**P1 — Quantity & Penalty Fields (DB Schema):**
- Added `quantity`, `unit_label`, `penalty_amount`, `penalty_quantity` to `gems` table (SQLite migration + web implementation).
- Added `quantity`, `penalty_amount`, `penalty_quantity`, `adjustment` to `gem_logs` table.
- New/Edit Gem form: Amount × Quantity row with unit label, + red-bordered Missed Penalty section.
- Mutual dependency: Amount > 0 → Quantity auto-fills to 1; Quantity > 0 → Amount auto-fills to 1.
- Review screen shows quantity/penalty in the confirmation card.

**P1 — Calendar Modal Enhanced:**
- Dynamic fields: 'Done' shows Amount + Quantity; 'Missed' shows Penalty Amount + Penalty Quantity.
- Adjustment (±) field above Notes for daily offset corrections.
- Calendar grid cells: show `₹XX.XX · Y.YYunit` format.

**P2 — Dashboard Updates:**
- **Countdown**: If gem is due today, card shows "Due in Xh Ym" instead of "Due: date/time". Updates every 60 seconds.
- **Sparkline**: `MiniTrendLine` component (SVG dotted polyline) shows last 30 of 90 log data points on each gem card, colored with gem's accent. Refreshes via `useFocusEffect` when returning from gem detail.

**P2 — CSV + Excel Export:**
- House Report now has 3 buttons: PDF (accent), CSV (green), Excel (blue).
- Both exports include full audit columns: Gem Name, Date, Status, Amount, Quantity, Penalty Amount, Penalty Quantity, Adjustment, Effective, Notes.
- Web: Blob URL download. Native: FileSystem write + Sharing.

**P3 — Overdue Notification (Widget equivalent):**
- `overdueNotification.ts`: Sets app badge count (iOS) + fires system notification with overdue count.
- Called automatically in `loadHouseData` each time house data is loaded.
- Note: True home screen widget requires native bare workflow build (added to P3 backlog).


### Phase 10.1 — UI/Logic Refinements (Completed — Mar 2026)

**Trend Line Toggle:**
- Added `is_trend_on INTEGER DEFAULT 1` column to `gems` table (both native and web DB).
- On/Off toggle UI in New Gem form, positioned immediately before Start Date field.
- On = green (#059669), Off = gray (#A1A1AA). Default is On.
- Helper text updates: "Shows 90-day spending trend on the dashboard card" / "Hides the trend sparkline from the dashboard".
- Dashboard `GemCard` conditionally renders sparkline only when `gem.is_trend_on !== 0`.

**Calendar Navigation:**
- Previous (‹) and Next (›) month navigation buttons in Calendar header.
- Users can scroll to any past or future month to view/log data.
- `currentMonth` state controls which month's grid is displayed.
- Clear button in log modal calls `deleteGemLogForDate()`, reverting day to unmarked status.

**Global Contrast Fix (P0):**
- Refactored `CalendarAudit.tsx` and `FinancialAnalytics.tsx` to use `useThemeColors()` hook instead of static `Colors` import.
- Month/Year headers, audit labels, analytics text all use `colors.text.primary` with `fontWeight: 800`.
- Legend text ("Done", "Missed") uses `fontWeight: 600`.
- `OriginalIntent.tsx`: Description and Notes labels use `fontWeight: 800`, content uses `fontWeight: 700`.
- All text now has maximum contrast and readability on both light/dark backgrounds.

**Financial Precision:**
- `roundCurrency()` function from `utils/currency.ts` applied to all calendar log saves.
- All amounts, quantities, penalties, and adjustments stored with 2-decimal precision.
- `.toFixed(2)` used consistently in UI displays.
- Penalty integration: When gem marked 'Missed', log uses `penalty_amount` and `penalty_quantity` from gem definition.

**Keyboard Handling:**
- Installed `react-native-keyboard-aware-scroll-view` package.
- Replaced `ScrollView` with `KeyboardAwareScrollView` in `new.tsx`.
- Configuration: `enableOnAndroid={true}`, `extraScrollHeight={100}`, `enableAutomaticScroll={true}`.
- Notes field remains visible when keyboard is open on both iOS and Android.

---

### Phase 10.2 — Final Structural & Financial Fixes (Completed — Mar 2026)

**Multi-Currency & Locale Support:**
- Added locale detection in `currency.ts` using device NativeModules (iOS AppleLocale, Android I18nManager).
- `getCurrencySymbol()` function returns appropriate currency symbol (₹, $, €, £, etc.) based on device locale.
- All hardcoded ₹ symbols replaced with dynamic `getCurrencySymbol()` calls across Dashboard, Forms, Calendar, Review screens.
- Regional formatting via `toLocaleString()` with detected locale.

**Numeric Validation & Negative Entries:**
- `maskAmountInput()` function enforces max 2 decimal places and allows minus sign for refunds/credits.
- Amount, Quantity, Penalty inputs use `keyboardType="numbers-and-punctuation"` for minus key access.
- Live unit price display: "Price Per Unit: [symbol][amount/quantity]" shown when both amount and quantity are filled.
- Penalty unit price display: Same format for penalty fields.

**Review Screen Enhancements:**
- Added "Trend Line: On/Off" row to the details grid before confirmation.
- Dynamic currency symbol in all amount displays.
- Complete parameter summary including all Phase 10 fields.

**Calendar Navigation Bounds:**
- Navigation restricted to ±1 month from current date to prevent performance lag.
- Previous/Next buttons show disabled state (opacity 0.3) at boundaries.
- Uses `canGoPrev`/`canGoNext` flags with `date-fns` `subMonths`/`addMonths`/`isBefore`/`isAfter`.

**Dashboard Countdown:**
- Gems due today show dynamic countdown: "Due in Xh Ym" format.
- Real-time updates via `timeNow` state refreshed every minute.
- Falls back to "Due: [date time]" for future dues.

---

### Phase 10.3 — Critical UI & Financial Logic Fixes (Completed — Mar 2026)

**Layout & System UI Corrections (P0):**
- Dashboard header now uses `StatusBar.currentHeight` for Android to prevent overlap with system UI.
- Bottom nav bar height increased to `70 + insets.bottom` with extra `paddingBottom: Math.max(insets.bottom, 10) + 6` for home indicator.
- All labels fully visible and on single line.

**Strict Input Sanitization:**
- Rewrote `maskAmountInput()` with character-by-character validation:
  - Only single optional "-" at start
  - Only digits and one decimal point
  - Max 2 decimal places enforced
  - Alphabetic characters blocked
- Fixed double-minus bug (result.length === 0 check instead of i === 0).

**Price Per Unit Read-Only:**
- "Price Per Unit" is a Text label showing `Amount / Quantity` calculation.
- "Penalty Per Unit" is a Text label showing `PenaltyAmount / PenaltyQuantity`.
- Both are dynamically calculated in real-time, not user-editable.

**Financial Logic - Penalty Calculation Fixed:**
- When gem is "Missed": `totalPenalty = (PenaltyAmount × PenaltyQuantity) + Adjustment`
- CalendarAudit `saveLog()` updated to use correct formula.
- Dashboard checkbox cycle updated to use `roundCurrency(pAmt * pQty)`.

**Review Screen Enhancements:**
- Displays "Trend Line: On/Off" row.
- Displays "Missed Penalty: ₹X.XX × Y.YY [unit]" row.
- All parameters visible before confirmation.

**OriginalIntent Tab Enhancements:**
- Added "Trend Line: On/Off" row.
- Added "Missed Penalty" row.
- Uses dynamic currency symbol via `getCurrencySymbol()`.

**Global Theme & Contrast (P0):**
- All labels use `colors.text.primary` for high contrast.
- Description/Notes use `fontWeight: '700'` for readability.

---

### Phase 10.4 — P0 Bug Fixes (Completed — Mar 2026)

**Dashboard Layout (P0):**
- Header: `paddingHorizontal: 24`, `paddingTop: StatusBar.currentHeight + 16` on Android, `minHeight: 60`.
- Bottom Nav: `height: 80 + insets.bottom`, `paddingBottom: Math.max(insets.bottom, 16) + 12`, `paddingTop: 8`.
- All text labels fully visible and vertically centered.

**Arithmetic & Financial Engine (P0):**
- Added `multiplyAndRound(a, b)` function: `Math.round((a * b) * 100) / 100`.
- Updated `roundCurrency(n)` to use simplified formula: `Math.round(n * 100) / 100`.
- Penalty calculation uses `multiplyAndRound(pAmt, pQty) + adj`.
- Verified: `0.12 * 2 = 0.24` ✓

**Input Validation:**
- All numeric fields use `keyboardType="numeric"`.
- `maskAmountInput` blocks alphabetic characters, multiple minus signs, multiple decimals.
- Max 2 decimal places enforced in real-time.

**Notification Engine:**
- Single-event logic confirmed: `cancelGemAlarm(gemId)` called before scheduling new notification.
- Only one notification per gem at any time.

---

### Phase 10.5 — Input Field & Layout Rectifications (Completed — Mar 2026)

**Input Field Cleanup (Amount & Penalty):**
- Removed third "Unit" input field from both Amount and Penalty rows.
- Added read-only "Total" label showing `Amount × Quantity` calculation.
- Format: `= ₹[total]` in a styled non-editable box.
- Math verified: `0.12 × 2 = 0.24` ✓
- Added `totalLabel` and `totalLabelText` styles for the read-only display.

**Universal House Theme:**
- Confirmed: Gems already inherit house theme via `themeIndex={selectedHouse?.theme_index ?? 0}`.
- GemCard receives theme from parent house, not individual settings.
- Calendar and detail screens use the same inherited theme.

**Layout Padding (P0):**
- Header uses `useSafeAreaInsets()` with `paddingTop: Math.max(insets.top, 20) + 8`.
- SafeAreaView uses `edges={['left', 'right']}` to allow custom top padding.
- Bottom nav: `height: 80 + insets.bottom`, `paddingBottom: Math.max(insets.bottom, 16) + 12`.
- All text labels ("Houses", "Wallet", "Settings") fully visible on single line.

**Arithmetic Engine:**
- `multiplyAndRound(a, b)` formula: `Math.round((a * b) * 100) / 100`.
- Total calculation updated to use `multiplyAndRound(amt, qty)`.
- No floating-point errors.

---

### Phase 10.6 — Logic & UI Rectifications (Completed — Mar 2026)

**Penalty Validation Fix:**
- Non-zero enforcement: If PenaltyAmount > 0 and PenaltyQuantity = 0, penalty = PenaltyAmount (not 0).
- Logic: `if (amt > 0 && qty === 0) return amt;`
- Only results in 0.00 if both inputs are zero.

**Global Theme Synchronization (P0):**
- Gem detail screen now fetches house via `getHouse(gem.house_id)`.
- Theme uses `house?.theme_index ?? 0` instead of hardcoded modulo.
- All tabs (Action, Analytics, Intent, Calendar) now inherit Universal House Theme.

**Dashboard Header Cleanup:**
- Removed redundant Export All (📤) button from header.
- Header now has: App Name (left) | Wallet Balance (right) with 20px horizontal padding.
- House Report functionality remains in individual house cards.

**Layout & Font Scaling (Expo Go Fix):**
- Tab labels use `adjustsFontSizeToFit` and `minimumFontScale={0.8}`.
- Tab bar height increased to `90 + insets.bottom`.
- Bottom padding: `Math.max(insets.bottom, 20) + 16`.
- Header uses `Math.max(insets.top, 20) + 8` for top padding.

**Numeric Cap Visibility:**
- Added 10^9 limit warning in gem form.
- Yellow warning box displays `CALC_LIMIT_MSG` when `isOverLimit()` returns true.
- Styled with amber background (#FEF3C7) and brown text (#92400E).

---

### Phase 10.7 — Final UI & Logic Rectifications (Completed — Mar 2026)

**Header Layout Fix:**
- "GemsLogVault" anchored to far left with 20px padding.
- "BAR WALLET" anchored to far right.
- Proper `justifyContent: 'space-between'` applied.

**Master Report Button:**
- Added tiny "Master Report" link below "GemsLogVault".
- Style: `fontSize: 10`, `color: '#888'`, `textDecorationLine: 'underline'`.
- Only shows when houses exist.

**10^9 Limit Display Fix:**
- Total box now shows "⚠ LIMIT" when over limit (not the actual number).
- Amber background (#FEF3C7) with brown text (#92400E) for the limit indicator.
- Warning message bar displays: "The values have crossed the calculations display limit of 10⁹."

**Global Theme Sync:**
- Gem detail screen fetches house via `getHouse(gem.house_id)`.
- Theme uses `house?.theme_index ?? 0`.
- All tabs inherit Universal House Theme correctly.

**Penalty Non-Zero Enforcement:**
- If PenaltyAmount > 0 and PenaltyQuantity = 0, penalty = PenaltyAmount.
- Only results in 0.00 if both inputs are zero.

### Phase 10.11 — Label Fixes, Splash, Settings & Wallet (Completed — Feb 2026)

1. **One-time gem labels**: `'Done:'` / `'Missed:'` (with colon) now consistent with `'Due:'` format.
2. **CalendarAudit penalty pre-fill**: `openDay()` truthy-check now correctly pre-fills from gem defaults when existing log has penalty=0/null. Quick-log modal capped at 88% screen height (partial bottom sheet).
3. **Wallet Economy table**: Removed Draft Start/Cancel/Commit rows. Now shows: Gem Create, Edit Gem, Max Capacity.
4. **Settings — Community section**: Added "Rate/Give Feedback in Store" (opens App Store/Play Store via Linking) and "Share App" (native Share API) buttons.
5. **Welcome Splash Screen** (`WelcomeSplash.tsx` + `_layout.tsx`): On every cold start, a 2.4s animated splash shows — gold diamond logo, GemsLogVault name (dark gold), privacy tagline (dark amber), 5 colored flying-in keywords: Organise/Schedule/Log/Track/Analyse. Proper hook declarations (individual refs, no hooks-in-loops). Fades out with `useNativeDriver: false` for web compatibility.

---

### Phase 10.12 — 6 Critical Fixes (Completed — Mar 2026)

1. **P0 — Gem Edit Workflow Fixed**: `editGem()` now sets `status='active'` in all 3 DB files (`database.native.ts`, `database.ts`, `database.web.ts`). Stopped gems correctly become active after editing — eliminates the "Hold to Edit" loop.
2. **P0 — Calendar Modal gemName**: `[gemId].tsx` now passes `gemName={gem.name}` to `<CalendarAudit>`. Log entry modal header shows gem name with accent color.
3. **P1 — Done/Missed Full Timestamp**: One-time gem labels now show full timestamp: `"Done: 7 Mar 2026, 9:00 AM"` using `formatDateWith12h(lastLogDate, gem.start_time)`.
4. **P1 — Splash Screen Light Golden Background**: `WelcomeSplash.tsx` background changed from dark `#0A0A0F` to light golden `#FFF8E1`. Text colors adjusted (dark amber `#B8860B`/`#92400E`) for readability on light background.
5. **P2 — Calendar Log Modal Scrollable**: `CalendarAudit.tsx` log entry modal now has a `<ScrollView>` inside the 87% maxHeight box, preventing content clip on small screens.
6. **P2 — Reduced Bottom Tab Padding**: Tab bar height `90→70 + insets.bottom`, `paddingBottom Math.max(insets.bottom,20)+16 → Math.max(insets.bottom,8)+8`. Also added `isTrendOn` param to `database.ts` `editGem()` for full consistency across all 3 DB files.

---



1. **Checkbox Fill Bar**: Tri-state checkbox on gem card uses interval-based progress. Green fill sweeps inside checkbox box during 1s hold.
2. **Modal/Screen Theme Sync**: Quick-log modal and House Report both now call `useThemeColors()` — all hardcoded dark colors removed. SectionTitle/TableRow in report use hook internally.
3. **Hold to Edit (was Renew)**: ActionHeader renamed to "Hold to Edit". On hold-complete, navigates to Edit Gem screen (`/gem/new?gemId=&houseId=`). `renewGem` import removed.
4. **Button Text Colors**: HoldButton `textColor` prop removed. Always uses `color` prop as text — readable in both light and dark mode (Hold to Stop=orange, Hold to Delete=red, Hold to Edit=accent).
5. **Logs & History Tab**: "Calendar" tab renamed to "Logs & History". CalendarAudit shows monthly summary cards (Done/Missed/Total) + individual log entries (status badge, date, amount, qty, adj, notes, timestamp) in descending order. Change History (audit events) below.
6. **AllLogs Refresh Bug**: Fixed by testing agent — `getLogsForGem` integrated into `loadData()` via `Promise.all` so logs refresh immediately after save.

---



1. **Penalty Entry Mutual Auto-fill**: `handlePenaltyAmountChange` / `handlePenaltyQtyChange` now auto-fill the other field to `1` when one is entered and the other is empty — matching Amount field behavior.
2. **Multiple Notifications Fixed**: `updateOverdueBadge` rate-limited to once per calendar day via module-level `_lastOverdueNotifDate`. Now cancels only `data.type==='overdue'` notifications, preserving gem alarms.
3. **Header Size Reduction**: `GemsLogVault` title `fontSize 22→20` (~10%). BarMeter: label `12→10`, count `13→10`, bar `height 6→5` (~20%).
4. **Long Press Fill Bar**: `HoldButton` fully rewritten — `height: 44` fixed, `overflow: hidden`, thin 3px fill bar at bottom replaces the `1s` text. Pen icon on gem card shows 2px fill bar below icon during 1s hold. `ActionHeader` row changed to `flexWrap: nowrap`.
5. **Quick-Log Modal Parity**: Dashboard pencil modal now matches Calendar date-click modal — Status selector + Amount/Quantity (Done), PenaltyAmount/PenaltyQuantity (Missed), Adjustment(±), Notes. All fields saved via `upsertGemLog` with full params.
6. **Action Buttons Expand Fix**: Fixed critical prop name bug — `ActionHeader.tsx` was using `onActivate` but `HoldButton` interface requires `onHoldComplete`. Fixed all 4 instances.

---



**Root Cause Fixed — Theme Sync:**
- Identified that `getHouse(id)` was completely missing from all 3 DB files (`database.native.ts`, `database.ts`, `database.web.ts`). The import resolved to `undefined` at runtime, causing a silent TypeError swallowed by the `try/catch` in `loadGem()`, leaving `house` as `null` and always defaulting to Emerald (theme index 0).
- Added `getHouse(id: number): Promise<House | null>` to all 3 DB files.
- Expo Web resolves `.web.ts` > `.ts` > `.native.ts` — all three must stay in sync.

**Penalty Calculation Fixed (Final):**
- Previous logic: `if (qty > 0 && amt === 0) return 0` was incorrect.
- New logic in `app/gem/new.tsx`: `(amt > 0 && qty > 0) ? multiplyAndRound(amt, qty) : (amt + qty)`
- Examples: `5 × 0 = 5`, `0 × 3 = 3`, `5 × 3 = 15`, `0 × 0 = 0`. All pass.

**House Info in Intent Tab:**
- `OriginalIntent.tsx` now accepts `house?: House | null` prop.
- Displays a banner card at top of Intent tab: left side = colored dot + theme name; right side = house name + House #XX index.
- `[gemId].tsx` passes `house={house}` to `<OriginalIntent />`.

---

## February 2026 (Continued) — Full App-Wide Localization (P0) ✅ COMPLETED

### Summary
Completed comprehensive app-wide localization across all user-facing screens and components. Every hardcoded English string has been replaced with `t('key')` function calls.

### Scope of Work

**New Files Fixed (This Session):**
- `frontend/app/gem/new.tsx` — Added missing `useTranslation` import; translated: Alert dialogs, Total labels, placeholder "Qty", time hint, "Proceed to Review/Review Gem" buttons, "You need at least 1 Bar" warning
- `frontend/components/modals/LogEntryModal.tsx` — Added `useTranslation`; translated: STATUS_OPTIONS (Clear/Done/Missed), modal header, Gem prefix, Status label, Amount/Quantity/Penalty fields, Adjustment, Notes, Cancel/Save
- `frontend/app/(tabs)/index.tsx` — Translated: GemCard (checkLabel/freqLabel/dueLabel with `t()` + interpolation), SORT_OPTIONS (replaced with SORT_KEYS using `t('dp.sort_${key}')`), FAB "+ Gem" → `t('dp.add_gem')`, House Info/Edit modal title, all Quick-Log modal strings (Amount, Quantity, Penalty, Notes, Cancel, Save), New/Edit House modal (Name, Description, Theme, Create, Cancel), vault empty state, Report/Delete/Edit/Done buttons, PENALTY PREVIEW, Status picker
- `frontend/components/gem/CalendarAudit.tsx` — Fixed placeholders using `t('ca.quantity')`, `t('ca.amount')`
- `frontend/components/ui/BarMeter.tsx` — Added `useTranslation`; translated "Bar Wallet" → `t('wp.title')` and hint text

**Locale File Fixes:**
- Ran `update_locales.py` script (2928-line pre-built translation script with all 14 non-English language content) to regenerate all locale files from committed base
- Applied post-processing script to fix unescaped apostrophes in French translations (character-by-character parser that escapes `d'` → `d\'` etc. within single-quoted strings)
- All 14 locale files updated: ar, bn, de, es, fr, hi, ja, ko, mr, pt, ru, ta, te, zh

**Testing Results (iteration_30.json):**
- ✅ PASS — All 10 major test scenarios
- English default text correct
- Create House modal translated
- 15 languages confirmed in Settings
- French switch verified
- Arabic text correct
- Sticky RTL fix confirmed working (web: I18nManager skipped by design)
- Gem creation form fully translated
- Log entry modal fully translated
- Wallet page translated
- About page loads without errors

**Remaining Post-Localization Items (All Fixed):**
- GemCard checkLabel/freqLabel/dueLabel (FIXED — uses `t('dp.done')`, `t('dp.freq_daily')`, `t('dp.due_in_hm', {hrs, mins})` etc.)
- SORT_OPTIONS hardcoded (FIXED — replaced with `SORT_KEYS` + `t('dp.sort_${key}')` template)
- FAB "+ Gem" (FIXED)
- House Info modal title (FIXED)
- BarMeter "Bar Wallet" (FIXED)

**Architecture Notes:**
- `fallbackLng: 'en'` in i18next config ensures missing keys fall back to English
- `useTranslation()` hook added to GemCard function (nested component in index.tsx)
- RTL on web preview is by design (I18nManager is native-only); Arabic text renders correctly via browser RTL detection

**Files:**
- `frontend/i18n/locales/` — All 15 files updated (en.ts: 408 lines, others: ~270-330 lines)
- `/app/update_locales.py` — 2928-line pre-translated content script

---

## March 2026 — Screenshot-Driven Localization Fixes (Round 2)

### Issues Identified from User Screenshots (Hindi & Chinese)

1. **Frequency chip labels/descriptions untranslated** — Chips showed "Day/Every Day", "Week/Every Week" etc. in English
2. **Trend line "On"/"Off" in Intent tab** — English only
3. **Frequency value in Review screen** — "Every Day" in English
4. **"← Back to Edit" button** — English only  
5. **"ACTIVE" status badge in [gemId].tsx** — English only
6. **Legacy frequency value (`/ daily`)** — English only in gem detail hero
7. **Calendar month header** — "March 2026" in English  
8. **Calendar day abbreviations (S/M/T/W/T/F/S)** — English only
9. **Audit trail "EDITED" badge** — English only

### Fixes Applied

| File | Fix |
|------|-----|
| `en.ts` | Added 16 new `gn.freq_*` keys (chip labels & descriptions) + `gd.active` |
| All 14 locale files | Added translations for new keys via Python translation script + `update_locales.py` |
| `new.tsx` | Frequency chips use `t('gn.freq_*')` and `t('gn.freq_*_desc')` via key map |
| `OriginalIntent.tsx` | `FREQ_T_MAP` replaces hardcoded `FREQ_LABELS`; `trendLineDisplay` uses `t('gn.on'/'off')` |
| `review.tsx` | Frequency description uses `t('gn.freq_*_desc')` map; removed `freqDescription()`; `MONTHS/DAYS` → `Intl.DateTimeFormat`; "← Back to Edit" → `t('gr.back_edit')` |
| `CalendarAudit.tsx` | Month header uses `Intl.DateTimeFormat(i18n.language, {month: 'long', year: 'numeric'})`; day headers use `Intl.DateTimeFormat` with `weekday: 'narrow'`; "EDITED" badge uses `t('ca.edited', {defaultValue: ...})` |
| `[gemId].tsx` | ACTIVE badge: `t('gd.active')`; Frequency: `FREQ_MAP` with `t('gn.freq_*')`; Day labels: `Intl.DateTimeFormat(i18n.language, {weekday: 'short'})` |

## December 2025 — Multi-Language, RTL, Notification Audit

### Multi-Language & RTL Expansion (P0) ✅ COMPLETED
**Changes:**
1. **Populated 15 Language Translation Files**: All translation files now have complete content:
   - English (en), Hindi (hi), Mandarin (zh), Spanish (es), Arabic (ar), French (fr)
   - Bengali (bn), Portuguese (pt), Russian (ru), German (de), Japanese (ja), Korean (ko)
   - Telugu (te), Tamil (ta), Marathi (mr)

2. **RTL Support for Arabic**: 
   - Added `applyRTL()` function in `i18n/index.ts` using `I18nManager.forceRTL()`
   - RTL is applied on app startup and when language changes
   - Settings screen updated to note RTL behavior for Arabic

3. **Export Language Sync**:
   - `pdfExport.ts` now uses `getCurrentLocale()` based on `i18n.language`
   - Date/number formatting respects selected app language

4. **i18n Configuration Updated**:
   - All 15 language modules now properly imported and registered
   - Removed empty placeholder logic

**Files Modified:**
- `frontend/i18n/index.ts` - Full language registration + RTL helpers
- `frontend/app/_layout.tsx` - RTL + language applied on startup
- `frontend/app/(tabs)/settings.tsx` - RTL applied on language change
- `frontend/components/LegalConsentModal.tsx` - RTL on language selection
- `frontend/services/pdfExport.ts` - Locale-aware formatting

### Deep Notification & Alarm Audit (P0) ✅ COMPLETED
**Issue**: Ensure alarms fire exactly once, are suppressed if already logged, and no duplicate reminders.

**Changes:**
1. **Added `handleGemLogged()` function** (`alarmService.ts`):
   - Cancels any pending alarm for the gem (suppression)
   - Schedules the NEXT period's alarm if recurrence is enabled
   - Single-point-of-truth for alarm lifecycle

2. **Updated Quick-Log Modal** (`index.tsx`):
   - Uses `handleGemLogged()` for both completed and missed logs
   - Ensures alarm cancellation + rescheduling in one call

3. **Updated CalendarAudit** (`CalendarAudit.tsx`):
   - Cancels alarms when logging TODAY's entry
   - Historical logs don't trigger alarm changes

4. **Updated ActionHeader** (`ActionHeader.tsx`):
   - Cancels alarms when gem is stopped
   - Cancels alarms when gem is deleted

5. **Existing Safeguards Verified**:
   - `scheduleGemAlarm()` already cancels existing alarms before scheduling new ones
   - `overdueNotification` rate-limits to once per day
   - Only cancels `type==='overdue'` notifications, preserving gem alarms

**Files Modified:**
- `frontend/services/alarmService.ts` - Added `handleGemLogged()`, `cancelGemAlarmById()`
- `frontend/app/(tabs)/index.tsx` - Uses `handleGemLogged()` instead of direct calls
- `frontend/components/gem/CalendarAudit.tsx` - Alarm suppression for today's logs
- `frontend/components/gem/ActionHeader.tsx` - Alarm cancellation on stop/delete

---


### Gem Data Export & Sharing (P1) ✅ COMPLETED
**Feature**: Export individual gems, monthly calendar logs, and analytics charts as PDF.

**Changes:**
1. **Created `gemExport.ts` Service** (`frontend/services/gemExport.ts`):
   - `exportGemPDF(gemId)` - Exports individual gem with intent, logs, and audit trail
   - `exportMonthlyCalendarPDF(gemId, year, month)` - Exports monthly calendar view with log details
   - `exportAnalyticsPDF(gemId, chartData, stats)` - Exports analytics with charts and financial summary
   - `captureAndShareImage(viewRef, filename)` - Captures view as PNG for sharing
   - All exports use native share sheet via `expo-sharing`
   - Locale-aware date/number formatting

2. **Updated FinancialAnalytics Component**:
   - Added "Export PDF" button alongside existing "Share Text" button
   - Exports 7-day sparkline, 30-day trend, and monthly comparison data

3. **Updated CalendarAudit Component**:
   - Added "Export" button in calendar header
   - Exports current month's calendar view as PDF

4. **Updated OriginalIntent Component**:
   - Added "Export Gem as PDF" button at bottom of intent section
   - Exports full gem details with log history and audit trail

**Files Created/Modified:**
- `frontend/services/gemExport.ts` - NEW: Export service with 4 export functions
- `frontend/components/gem/FinancialAnalytics.tsx` - Added export PDF button
- `frontend/components/gem/CalendarAudit.tsx` - Added export calendar button
- `frontend/components/gem/OriginalIntent.tsx` - Added export gem button

---


### Code Consolidation: Reusable Log Entry Modal ✅ CREATED
**Task**: Consolidate quick-log and calendar-log logic into a single reusable component.

**Analysis of Duplicated Code:**
The following logic was duplicated between `index.tsx` (quick-log) and `CalendarAudit.tsx`:
1. State management: amount, quantity, penaltyAmount, penaltyQuantity, adjustment, notes, status
2. Input validation: `maskAmountInput()`, mutual auto-fill logic
3. UI components: status selector (Clear/Done/Missed), conditional input fields
4. Total calculation: `(Amount × Qty) + Adjustment` for done, `(Penalty × Qty) + Adjustment` for missed
5. Save logic: `upsertGemLog()` and `deleteGemLogForDate()`

**Solution: Created `LogEntryModal.tsx`**
A new reusable component at `/app/frontend/components/modals/LogEntryModal.tsx` that:
- Encapsulates all log entry state and logic
- Provides consistent UI across all screens
- Accepts props for customization:
  - `gemId`, `gemName`, `date`, `dateLabel`, `accent`
  - Default values: `defaultAmount`, `defaultQuantity`, `defaultPenaltyAmount`, `defaultPenaltyQuantity`
  - `existingLog` for edit mode
  - `onLogCompleted` callback for alarm handling
  - `testIdPrefix` for different test contexts
- Handles Clear/Done/Missed status with proper validation
- Shows real-time total calculation
- Includes proper error handling

**Usage:**
```tsx
<LogEntryModal
  visible={showModal}
  onClose={() => setShowModal(false)}
  onSave={refreshData}
  gemId={gem.id}
  gemName={gem.name}
  date="2025-12-15"
  dateLabel="Dec 15, 2025"
  accent={theme.accent}
  defaultAmount={gem.amount}
  defaultQuantity={gem.quantity}
  onLogCompleted={() => handleGemLogged(gem)}
/>
```

**Files Created:**
- `frontend/components/modals/LogEntryModal.tsx` - NEW: Reusable log entry modal

**Migration Notes:**
The existing `index.tsx` and `CalendarAudit.tsx` can gradually migrate to use this component. The component is backwards-compatible and doesn't require immediate changes to existing code.

---


### Pre-Deployment Audit: Alarm & Notification Integrity ✅ COMPLETED

**Audit Scope:**
1. Verify `cancelGemAlarm()` is called every time a Gem is logged manually
2. Ensure no dual triggering (high-priority alarm + low-priority notification)
3. Battery optimization for Samsung/Android (IMPORTANCE_HIGH)

**Findings & Fixes:**

**1. Alarm Cancellation Coverage ✅**
All logging paths now call alarm cancellation:
| Location | Trigger | Alarm Handling |
|----------|---------|----------------|
| `index.tsx` quick-log | Completed/Missed | `handleGemLogged(gem)` ✅ |
| `CalendarAudit.tsx` modal | Today's log | `cancelGemAlarmById(gemId)` ✅ |
| `CalendarAudit.tsx` bulk fill | Includes today | `cancelGemAlarmById(gemId)` ✅ (FIXED) |
| `ActionHeader.tsx` stop | Gem stopped | `cancelGemAlarmById(gem.id)` ✅ |
| `ActionHeader.tsx` delete | Gem deleted | `cancelGemAlarmById(gem.id)` ✅ |
| `LogEntryModal.tsx` | New component | `onLogCompleted?.()` callback ✅ |

**2. Dual Trigger Prevention ✅**
- **Problem**: A gem could receive both a high-priority alarm AND a low-priority overdue notification
- **Solution**: Updated `overdueNotification.ts` to:
  - Check for gems with pending `type: 'gem-alarm'` notifications
  - Exclude those gems from overdue notification count
  - Only send overdue notifications for gems WITHOUT pending alarms

**3. Android Battery Optimization ✅**
- **Problem**: Samsung/Android devices with aggressive battery saving could delay notifications
- **Solution**: Added `setupNotificationChannel()` in `alarmService.ts`:
  - `gem-alarms` channel: `IMPORTANCE_HIGH`, strong vibration, public lockscreen visibility
  - `overdue-reminders` channel: `IMPORTANCE_DEFAULT`, light vibration
- Gem alarms now specify `channelId: 'gem-alarms'` and `priority: HIGH`
- Channel setup called on app startup in `_layout.tsx`

**Files Modified:**
- `frontend/services/alarmService.ts`:
  - Added `setupNotificationChannel()` for Android IMPORTANCE_HIGH
  - Added `type: 'gem-alarm'` tag to notifications
  - Added `priority: HIGH` and `channelId` to scheduled notifications
- `frontend/services/overdueNotification.ts`:
  - Added `getGemsWithPendingAlarms()` to detect scheduled alarms
  - Modified `updateOverdueBadge()` to exclude gems with pending alarms
  - Added `channelId: 'overdue-reminders'` for Android
- `frontend/components/gem/CalendarAudit.tsx`:
  - Fixed bulk fill to cancel alarms when filling today's date
- `frontend/app/_layout.tsx`:
  - Added `setupNotificationChannel()` call on startup

**Test Matrix:**
| Scenario | Expected Behavior | Status |
|----------|-------------------|--------|
| Log gem before scheduled alarm | Alarm cancelled, next scheduled | ✅ |
| Gem has pending alarm | No overdue notification | ✅ |
| Gem has no alarm, is overdue | Overdue notification sent | ✅ |
| Bulk fill including today | Alarm cancelled | ✅ |
| Stop gem with alarm | Alarm cancelled | ✅ |
| Delete gem with alarm | Alarm cancelled | ✅ |

---


### Technical Blueprint v1.0 ✅ COMPLETED
**File:** `/frontend/docs/TECHNICAL_BLUEPRINT.md`

**Document Contents:**

1. **Core Business Logic & State Management**
   - `multiplyAndRound()` formula: `Math.round((a * b) * 100) / 100`
   - Bar Wallet: 50 initial, 300 max, -1 per create/edit/renew
   - Penalty calculation: `(Penalty × Qty) + Adjustment`
   - Gem Lifecycle: Created → Active → Logged/Missed → Next Period

2. **Notification & Alarm Orchestration**
   - Single-trigger: `cancelGemAlarm()` always called before `scheduleNotificationAsync()`
   - Suppression engine: 6 trigger points documented
   - Dual-trigger prevention: Overdue excludes gems with pending alarms
   - IMPORTANCE_HIGH channel for Samsung/Android battery optimization

3. **System Mind Map**
   - 6-layer architecture diagram (Mermaid + text)
   - Phase flow: Splash → Legal → Houses → Gems → Logs → Export

4. **Future Payment Architecture**
   - Injection point identified: `AppContext.tsx:purchaseBars()`
   - SKU mapping template for Google Play / Apple StoreKit
   - UI integration points documented

5. **Zero-Cloud Verification**
   - Network call audit: ZERO external API calls
   - All data stored locally (SQLite + SecureStore)
   - Complete third-party SDK network analysis
   - DATA SOVEREIGNTY: 100% LOCAL confirmed

---


### Final UI Polish & Production Build ✅ COMPLETED

**1. Wallet Disclaimer Added:**
- Added non-refundable notice at bottom of wallet screen
- Text: "Note: All Bar purchases are final and non-refundable due to the local-only nature of the vault storage."

**2. Universal Device Readiness:**
- Added `width: '100%'` to all card components in wallet screen
- Added `adjustsFontSizeToFit` + `numberOfLines` to all labels
- Using `react-native-safe-area-context` instead of deprecated SafeAreaView
- Fixed deprecated `shouldShowAlert` → `shouldShowBanner` + `shouldShowList`

**3. Production Build Configuration:**
- **app.json** updated:
  - Bundle ID: `com.gemslogvault.app`
  - Version: `1.0.0`, Build: `1`
  - Android permissions: RECEIVE_BOOT_COMPLETED, VIBRATE, SCHEDULE_EXACT_ALARM, USE_EXACT_ALARM
  - expo-notifications plugin configured
- **eas.json** created with profiles:
  - `production`: AAB for Play Store
  - `production-apk`: Universal APK for testing
  - `development`: Dev client APK
- **babel.config.js** created:
  - Console.log stripping in production builds
  - Reanimated plugin configured

**Files Created/Modified:**
- `frontend/app/(tabs)/wallet.tsx` - Disclaimer + responsive styles
- `frontend/app.json` - Production configuration
- `frontend/eas.json` - EAS build profiles
- `frontend/babel.config.js` - Production console stripping
- `frontend/docs/BUILD_GUIDE.md` - Complete build documentation
- `frontend/services/alarmService.ts` - Fixed deprecated notification handler

**Build Commands:**
```bash
# Play Store (AAB)
eas build -p android --profile production

# Test APK (Universal)
eas build -p android --profile production-apk

# iOS (IPA)
eas build -p ios --profile production
```

---


### Localization Persistence & UI/UX Fixes ✅ COMPLETED

**1. Root-Level Localization Fix:**
- Moved language initialization to `_layout.tsx` with proper async loading
- Added `changeLanguage()` function in `i18n/index.ts` that handles RTL + reload prompt
- Settings now uses `changeLanguage()` instead of direct `i18n.changeLanguage()`
- LegalConsentModal updated to use async `changeLanguage()`
- Added `useSuspense: false` to i18next config for better compatibility

**2. RTL Toggle Fix:**
- `applyRTL()` now returns boolean indicating if reload is needed
- When switching between LTR/RTL, shows "Restart Required" alert
- `I18nManager.forceRTL(false)` explicitly called for LTR languages
- Language preference loaded on app startup before UI renders

**3. Bottom Tab Bar Padding Fix:**
- Changed from `paddingBottom: Math.max(insets.bottom, 8) + 8` (double padding)
- To: `paddingBottom: Math.max(insets.bottom, 16)` (proper safe area handling)
- Tab bar height reduced from `70 + insets.bottom` to `60 + bottomPadding`

**Files Modified:**
- `frontend/i18n/index.ts` - Added `changeLanguage()`, removed `expo-updates` dependency
- `frontend/app/_layout.tsx` - Consolidated language + notification init
- `frontend/app/(tabs)/settings.tsx` - Uses new `changeLanguage()`
- `frontend/app/(tabs)/_layout.tsx` - Fixed tab bar padding calculation
- `frontend/components/LegalConsentModal.tsx` - Async `changeLanguage()`

---


### Force Global Translation Refresh ✅ COMPLETED — Feb 2026

**Root Cause**: Screen body text was hardcoded English strings; components weren't subscribed to i18n events. Tab labels worked because they used `useTranslation()`, but screens didn't.

**Fixes Applied:**

1. **`i18n.on('languageChanged')` in `_layout.tsx`**: Root-level event listener detects direction changes. For RTL flips: calls `I18nManager.forceRTL()` + `Updates.reloadAsync()` (clean JS reload — faster than manual restart). No more "Restart Required" Alert.

2. **`useTranslation()` on every screen**: Added to `settings.tsx`, `wallet.tsx`, `index.tsx` (Dashboard) — all 3 screens are now subscribed to the I18nextProvider. Language change auto-propagates instantly.

3. **Comprehensive translation keys**: Added `sp.*` (settings page), `wp.*` (wallet page), `dp.*` (dashboard) namespaces to ALL 15 locale files — ~90 keys × 15 languages.

4. **`useLanguage.ts` simplified**: Removed manual RTL/Alert/router.replace logic. Now just calls `i18n.changeLanguage()` — the I18nextProvider + `_layout.tsx` event listener handle everything automatically.

5. **`expo-updates` installed**: Used for `Updates.reloadAsync()` RTL reload.

**Language Change Flow (final):**
- User selects language → `changeLanguage(code)` → persist SecureStore → `i18n.changeLanguage()` → I18nextProvider re-renders ALL `useTranslation()` consumers instantly
- If RTL direction flips: `_layout.tsx` listener → `I18nManager.forceRTL()` + `Updates.reloadAsync()` (clean reload)

**Files Modified:**
- `frontend/app/_layout.tsx` — `i18n.on('languageChanged')` + `Updates.reloadAsync()`
- `frontend/hooks/useLanguage.ts` — simplified
- `frontend/app/(tabs)/settings.tsx` — full `t()` translations
- `frontend/app/(tabs)/wallet.tsx` — `t()` translations + `useTranslation()`
- `frontend/app/(tabs)/index.tsx` — `useTranslation()` registered
- `frontend/i18n/locales/*.ts` (all 15) — `sp`, `wp`, `dp` namespaces added

---

**Root Cause Fixed:**
Critical bug in `settings.tsx`: `changeLanguage(code)` was called but never imported, causing a `ReferenceError` — language changes silently failed.

**Fixes Applied:**
1. **Created `hooks/useLanguage.ts`**: Centralized language hook providing `currentLang` + `changeLanguage()`. Handles SecureStore persistence, `i18n.changeLanguage()` (triggers I18nextProvider re-renders), RTL detection, and `router.replace('/(tabs)')` for same-direction switches.
2. **Fixed `settings.tsx`**: Replaced undefined `changeLanguage` call with `const { currentLang, changeLanguage } = useLanguage()`. Removed duplicate SecureStore save.
3. **Tab Bar Typography**: Replaced hardcoded `fontSize: 10` with `TAB_LABEL_SIZE = Math.max(11, Math.round(Dimensions.get('window').width / 32))` — ~12px on 375px screen. Applied `allowFontScaling` + `minimumFontScale={0.8}`.
4. **Tab Bar Translations**: Hardcoded "Houses/Wallet/Settings" replaced with `t('nav.houses')`, `t('nav.wallet')`, `t('nav.settings')` via `useTranslation()` hook.
5. **Nav Translation Keys**: Added `nav: { houses, wallet, settings }` keys to all 15 locale files.

**Language Change Flow (after fix):**
- User selects language → `changeLanguage(code)` → persist SecureStore → `i18n.changeLanguage()` → all `useTranslation()` hooks re-render → `router.replace('/(tabs)')` refreshes nav tree
- For RTL flip: `I18nManager.forceRTL()` → "Restart Required" Alert (native layout change requires restart)

**Files Modified:**
- `frontend/hooks/useLanguage.ts` — NEW: Centralized language hook
- `frontend/app/(tabs)/settings.tsx` — Uses `useLanguage()` hook
- `frontend/app/(tabs)/_layout.tsx` — `useTranslation()` + relative font size
- `frontend/i18n/locales/*.ts` (all 15) — Added `nav` translation keys

---
