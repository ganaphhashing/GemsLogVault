# Gem Vault — Product Requirements Document

## Original Problem Statement
A personal finance & habit tracking app built with React Native (Expo) and a local SQLite database. Each "Gem" represents a recurring financial obligation or measurable goal. Users log daily entries against Gems to track adherence. The app supports multi-language (15 locales), FIFO-based rolling 3-year data retention, and a parallel credit ledger system.

## User Personas
- Individuals tracking recurring financial commitments (e.g., subscriptions, loans)
- Habit/goal trackers logging measurable outcomes
- Multi-language users (15 supported languages)

## Core Requirements
- Daily log entries against Gems (completed / missed / cleared)
- Financial gems: track cost amount, quantity, adjustments, credit payments
- Measurement gems: track dual-channel values (ch1, ch2) with targets, credit points
- Analytics: charts, stats table, Balance Sheet with Carried Forward / Period / Total / Net Totals
- Calendar view: day-by-day log history with side-by-side status + credit dots
- FIFO data retention: 3-year rolling window (max ~1,100 entries); persist legacy balances

## Tech Stack
- React Native (Expo) — mobile app
- SQLite via expo-sqlite (local database, no REST backend)
- i18next / react-i18next (15 locales)
- date-fns (date utilities)
- expo-notifications, expo-updates

## Database Schema
### gems
`{ id, house_id, gem_index, name, description, status, amount, frequency, frequency_details, start_date, start_time, notes, legacy_balance, legacy_credit_balance, committed_at, created_at, updated_at, is_frequency_on, frequency_type, custom_interval_days, is_alarm_on, alarm_sound_index, gem_uuid, is_financial, ch1_enabled, ch1_label, ch1_target, ch2_enabled, ch2_label, ch2_target, is_trend_on }`

### gem_logs
`{ id, gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type ['status'|'credit'], created_at, balance_snapshot, credit_snapshot }`

## Code Architecture
```
/app/frontend
├── app
│   ├── (tabs)/index.tsx       # Dashboard + Quick-log modal
│   ├── gem/[gemId].tsx        # Gem detail screen with segment tabs
│   ├── gem/new.tsx            # Create gem
│   ├── gem/edit.tsx           # Edit gem
│   └── gem/review.tsx         # Review screen
├── components/gem
│   ├── CalendarAudit.tsx      # Calendar screen + log modal + log health
│   └── FinancialAnalytics.tsx # Analytics + Balance Sheet
├── components/charts
│   ├── MeasurementChart.tsx
│   └── SparklineChart.tsx
├── services
│   ├── database.native.ts     # Real SQLite implementation
│   └── database.ts            # Web/stub implementation
└── i18n/locales/              # 15 language files (en, hi, zh, es, ar, fr, bn, pt, ru, de, ja, ko, te, ta, mr)
```

---

## What's Been Implemented (Changelog)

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
- **Localization**: 14 new i18n keys added to all 15 locale files (`rp.footer_download`, `rp.pdf_exported`, `rp.report_intent`, `rp.report_calendar`, `rp.report_analytics`, `rp.section_ledger`, `rp.section_settings`, `rp.section_calendar`, `rp.section_summary`, `rp.col_type`, `rp.col_value`, `rp.col_notes`, `rp.col_logged_at` + existing button key updates)

### Phase 15b — Ledger Chronology & Backend FIFO Engine (2026-02)
- **Unified Chronological Sorting**: All entries (Status + Credit) in Logs & History are merged into a single list sorted by `created_at DESC` — credits appear exactly when logged, not appended to bottom
- **FIFO Count Engine**: `performFIFOPurge()` now has Step 1 (per-gem count check: if > 1,100 non-system entries, delete oldest first by `log_date ASC, created_at ASC`) before Step 2 (3-year date purge)
- **Data Integrity Snapshots**: Before ANY deletion (both FIFO count and 3-year purge), amounts and credits are snapshotted into `legacy_balance`/`legacy_credit_balance` on the gems table, preserving Balance Sheet math permanently
- **FIFO Footnote**: Upgraded from faded text to a visible bordered card with `testID='fifo-disclaimer'`
- **All critical fixes from Phase 15a confirmed**: importAllData restores all Phase 15 columns, credit input shown for both financial and measurement gems in CalendarAudit
- **Parallel Logging**: Credits stored as independent rows (`log_type='credit'`), allowing 2 logs/day (1 status + 1 credit). `upsertCreditLog()` function added.
- **DB Migrations**: `log_type TEXT DEFAULT 'status'` on `gem_logs`; `legacy_credit_balance REAL DEFAULT 0` on `gems`. One-time migration converts existing `credit_amount` data to separate credit rows.
- **FIFO Persistence**: `performFIFOPurge` now separately accumulates credit amounts into `legacy_credit_balance` on gems table.
- **Balance Sheet Audit Engine**: Analytics screen replaced old 5-row "Credit Ledger" with new 4-row Balance Sheet: Carried Forward, Period, Total, Net Totals. Fully FIFO-persistent.
- **Unified Numeric Validation**: All credit/amount inputs allow ±1B cap, max 2 decimal places, negative values allowed, `numbers-and-punctuation` keyboard.
- **Calendar Side-by-Side Dots**: Status dot (green/red) and Credit dot (blue) now render horizontally side-by-side.
- **Log Health Counter**: "Log Health: X/1,100" badge in Logs & History header with red/green color coding.
- **FIFO Disclaimer Footnote**: Localized text at bottom of calendar log list.
- **Credit input for Financial Gems in CalendarAudit**: Credit field now appears for both financial AND measurement gems in the day log modal.
- **importAllData Fix**: Backup/restore now fully preserves Phase 15 columns (log_type, credit_amount, val1, val2, legacy_credit_balance).
- **Localization**: 4 new keys added across all 15 locale files: `label_log_health`, `info_fifo_disclaimer`, `label_carried_forward`, `label_net_total`. Additional keys: `label_balance_sheet`, `label_period`, `label_credits`, `label_outstanding`.

### Phase 14 — Credit Ledger System & Bulk Entry Removal (2026-01)
- Context-aware credit tracking (Financial vs Measurement gems)
- Blue dot calendar indicator for credit entries
- Analytics credit summary sections
- Complete removal of legacy "Bulk Entry" feature
- Strict numeric input validation across all relevant fields

### Phase 13 — Analytics Chart Revamp (2026-01)
- New charting engine with regressive rendering, 90-day cap, broken lines for gaps, deviation capping
- Restored DD-MM-YYYY masked input for custom date picker

### Phase 12 — Trend Line Removal (2026-01)
- Completely removed trend line feature from entire codebase (components, logic, state, DB)

---

## Prioritized Backlog

### P0 — ✅ COMPLETE: Export Reports Engine (Phase 16)
- All 3 PDF report templates implemented and tested
- Critical undefined/UNKNOWN bugs fixed

### P1 — Production Ready
- Gem Data Export & Sharing (Image/PDF export for analytics)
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

## Completed Sessions Log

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

### Phase 18: Reporting Engine Overhaul (Prior Session) — COMPLETE
- Fixed balance_snapshot and credit_snapshot calculation in upsertGemLog
- Added custom user-defined channel labels, target reference lines, SVG charts to gemExport.ts
- Conditionally hidden net totals for non-credit measurement gems
- Reduced new-install wallet balance from 50 to 10
- Injected i18n keys for House Daily Report across all 15 locales

---

## Known Mocked / Placeholder Features
- "Purchase Bars" in wallet screen — visual placeholder only

## Notes for New Agent
1. **Clear Metro cache** before testing: `rm -rf /tmp/metro-*` then `sudo supervisorctl restart expo`
2. **No REST backend** — all data is in SQLite on device
3. **Testing pattern**: Use `testing_agent_v4_fork` for all significant changes
