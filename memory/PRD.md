# GemsLogVault — PRD

## Problem Statement
Build a high-end, local-first domestic ledger app called GemsLogVault. Core mission: data sovereignty and extreme privacy. Use Expo SQLite for all data storage. Strictly NO cloud, NO Firebase, NO external APIs for user data.

## User Choices
- Bar Economy: Simulated / In-App (full capacity check logic)
- Encrypted Backup: Device-ID-based AES-256 auto-encryption
- Currency: INR (₹)
- Visual Theme: Jewel tones (emerald, sapphire, ruby, gold, amethyst, topaz, jade, onyx, coral, teal + 5 more)
- Platform: Both iOS and Android equally

## Architecture
- **Frontend**: Expo SDK 54, React Native, expo-router (file-based routing)
- **Storage**: expo-sqlite (native) / in-memory stub (web)
- **Encryption**: crypto-js AES-256 + HMAC-SHA256, device fingerprint via expo-secure-store
- **Backup**: expo-file-system + expo-sharing + expo-document-picker
- **Backend**: FastAPI (minimal health check only — all data is local)

## Database Schema (SQLite)
- `wallet`: id, balance, reserved
- `houses`: id(1-15, smallest-available), name, theme_index, created_at
- `gems`: id, house_id, gem_index(1-50), name, description, status(draft/active/stopped), amount, frequency, start_date, notes, legacy_balance, committed_at, created_at, updated_at
- `gem_logs`: id, gem_id, log_date(YYYY-MM-DD), amount, notes, created_at
- `audit_log`: id, gem_id, action, details, timestamp
- `metadata`: key, value (HMAC hash, device fingerprint)

## Navigation Structure
- `app/(tabs)/index.tsx` — House Dashboard (main)
- `app/(tabs)/wallet.tsx` — Bar Wallet (balance, purchase)
- `app/(tabs)/settings.tsx` — Settings (backup, security info)
- `app/gem/[gemId].tsx` — Gem Detail (4 segments)
- `app/gem/new.tsx` — Create/Edit Gem (modal)
- `app/house/[houseId]/report.tsx` — House Report

## What's Been Implemented (Updated — March 2026)

### ✅ Phase 1 — Core MVP
- SQLite local storage with HMAC-SHA256 integrity signing
- Device fingerprint via expo-secure-store (UUID on first launch)
- AES-256 encrypted .glv backup export with device fingerprint as key
- 72-hour freshness check on backup restore
- FIFO 3-year (1,095 day) rolling purge with Legacy Balance aggregation
- 15 House Tabs + 50 Gem Cards (smallest-available-index per house)
- Bar Economy (300 max, draft reserve/commit/cancel logic)
- 15 jewel-tone gradient themes with SVG texture overlays
- Gem 4-Segment detail (Actions, Analytics, Intent, Calendar+Audit)
- 4-table House Reports excluding drafts

### ✅ Phase 2 — High-Value Features (March 2026)
- **Quick-Log Auto-Fill**: ⚡ Log button on active gem cards; one-tap logs today's entry with gem's base amount; success animation + ✓ Today state (idempotent, no double-logging)
- **Visual Analytics Charts**: 7-day Sparkline bar chart + 30-day Trend line chart (bezier fill, SVG, gem theme accent color) in Financial Analytics segment
- **PDF Engine**: Export House Report to PDF via expo-print; styled HTML→PDF with 4 tables; footer with masked Device ID (first4****last4) and timestamp
- **Search & Filter**: Real-time search bar on House Dashboard filters gems by name with count indicator and 🔍 empty state

### ✅ Data & Security
- SQLite local storage with HMAC-SHA256 integrity signing
- Device fingerprint via expo-secure-store (UUID on first launch)
- AES-256 encrypted .glv backup export with device fingerprint as key
- 72-hour freshness check on backup restore
- FIFO 3-year (1,095 day) rolling purge with Legacy Balance aggregation

### ✅ Structure & Numbering
- 15 House Tabs (IDs #01–15, smallest-available-index logic)
- 50 Gem Cards per House (smallest-available-index logic per house)
- House deletion gate: requires all gem slots empty

### ✅ Bar Economy
- Wallet max 300 bars, starts at 50
- Draft start: reserves 1 bar (balance--, reserved++)
- Draft cancel: returns reserved bar
- Draft commit: consumes reserved bar (reserved--)
- Edit gem: directly consumes 1 bar
- Renew stopped gem: consumes 1 bar
- Purchase 100 or 200 bars (simulated, with capacity enforcement)

### ✅ UI/UX
- 15 unique jewel-tone gradient themes (Emerald, Sapphire, Ruby, Gold, Amethyst, Topaz, Jade, Onyx, Coral, Teal, Rose, Cobalt, Obsidian, Bronze, Crimson)
- SVG texture overlays (Mesh, Dots, Pinstripe, Crosshatch, Hexagon) at 10% opacity
- Gems sorted by committed_at DESC (newest at top)
- 3-second hold friction for destructive actions (Stop, Delete, Renew)

### ✅ Gem View — 4 Segments
1. **Action Header**: Commit, Cancel Draft, Edit, Stop (3s hold), Delete (3s hold), Renew (3s hold)
2. **Financial Analytics**: Weekly/Monthly/Custom totals, Share button, Legacy Balance display
3. **Original Intent**: Read-only metadata view
4. **Calendar & Audit Log**: Monthly calendar with per-day log entries, timestamped audit history

### ✅ Reporting
- 4-table House Report: Intent, Execution, Financials (Logged/Legacy/Lifetime), Activity
- Strict exclusion of Draft gems from all reports

## Prioritized Backlog

### P0 (Critical — implement next)
- None remaining for core MVP

### P1 (High Priority)
- Gem search/filter within a house
- Bulk log entry (multiple dates at once)
- Monthly financial summary chart (bar chart or line chart)

### P2 (Nice to have)
- Push notifications for recurring gem reminders
- PDF export of house reports
- Dark/light theme toggle
- Gem duplication within a house
- Custom gem categories/tags

## Next Tasks
1. Add monthly summary charts to Financial Analytics segment
2. Add gem search/filter in house dashboard
3. PDF export for house reports
4. Add category/tag system for gems
