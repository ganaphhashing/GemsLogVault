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
`{ id, gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type ['status'|'credit'], created_at }`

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

### Phase 17 — App-Wide Input Standardization (2026-02)
- **All numeric inputs** now support positive and negative values, up to 2 decimal points, capped at ±1,000,000,000
- **Exempt**: `custom-interval-input` (calendar period chooser in `new.tsx`) — intentionally remains integer-only (1-365)
- **Files changed**: `LogEntryModal.tsx` (added `MAX_LOG_AMOUNT` constant + cap in all 5 handlers), `CalendarAudit.tsx` (all 8 numeric inputs including credit, val1, val2), `index.tsx` quick-log modal (all 9 numeric inputs + `maxLength=30` on notes), `new.tsx` (all 6 gem-creation inputs + ch1/ch2 targets)
- **Keyboard type**: All financial/numeric fields changed from `decimal-pad`/`numeric` → `numbers-and-punctuation` to enable `-` key on iOS
- **Notes character limit**: `maxLength={30}` enforced on quick-log notes input in `index.tsx`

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

### P3 — Backlog
- Log Health: consider whether credit rows should count toward 1,100 limit separately from status rows
- Review gap between FIFO purge (1,095 days) and Log Health display (1,100) for consistency

---

## Known Mocked / Placeholder Features
- "Purchase Bars" in wallet screen — visual placeholder only

## Notes for New Agent
1. **Clear Metro cache** before testing: `rm -rf /tmp/metro-*` then `sudo supervisorctl restart expo`
2. **No REST backend** — all data is in SQLite on device
3. **Testing pattern**: Use `testing_agent_v4_fork` for all significant changes
