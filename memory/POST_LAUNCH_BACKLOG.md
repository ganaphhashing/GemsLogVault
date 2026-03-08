# GemsLogVault — Post-Launch Backlog

This document tracks features and refactoring tasks that have been intentionally deferred until after the initial production launch.

## Deferred Features

### Payment Architecture Integration
- **Status**: Deferred to post-launch
- **Description**: Integrate a payment gateway to allow real money purchases of "Bars" (the in-app currency), replacing the current simulated wallet.
- **Priority**: P1 (High value, but not required for MVP launch)
- **Notes**: The current wallet UI and bar system are already built as a simulation. This task is purely the payment backend integration.

### CalendarAudit.tsx Refactoring
- **Status**: Deferred to post-launch
- **Description**: The `CalendarAudit.tsx` file is 765+ lines and contains multiple responsibilities (calendar grid, log entry modal, bulk fill modal, logs history feed, audit log). It should be refactored into smaller, focused components.
- **Priority**: P2 (Code quality improvement, no user-facing impact)
- **Proposed Split**:
  - `CalendarGrid.tsx` — the calendar display and day-click handler
  - `LogEntryModal.tsx` — the log entry form modal
  - `BulkFillModal.tsx` — the bulk fill form modal
  - `LogHistoryFeed.tsx` — the monthly-grouped log entries
  - `AuditLog.tsx` — the change history list
- **Notes**: The current component is fully functional. This refactor is a technical debt item.

## Completed (Moved from Main Backlog)

- These items were in the main PRD and have been resolved prior to launch.
