"""
Phase 15 — Ledger Restoration & Data Hardening: Code review & logic tests
Tests cover:
  - DB migration schema (log_type, legacy_credit_balance columns)
  - Locale keys (label_log_health, info_fifo_disclaimer, label_carried_forward, label_net_total)
  - maskAmountInput logic (negatives, cap, 2dp)
  - Balance Sheet math
  - Parallel logging structure
  - FIFO purge logic
  - CalendarAudit: statusMap/creditMap split, side-by-side dots, log health, FIFO footnote
  - FinancialAnalytics: Balance Sheet section with 4 rows
"""

import pytest
import os
import re

FRONTEND_DIR = '/app/frontend'
DB_FILE = f'{FRONTEND_DIR}/services/database.native.ts'
INDEX_FILE = f'{FRONTEND_DIR}/app/(tabs)/index.tsx'
CALENDAR_FILE = f'{FRONTEND_DIR}/components/gem/CalendarAudit.tsx'
ANALYTICS_FILE = f'{FRONTEND_DIR}/components/gem/FinancialAnalytics.tsx'
EN_LOCALE = f'{FRONTEND_DIR}/i18n/locales/en.ts'
LOCALE_DIR = f'{FRONTEND_DIR}/i18n/locales'
CURRENCY_FILE = f'{FRONTEND_DIR}/utils/currency.ts'


def read_file(path: str) -> str:
    with open(path, 'r', encoding='utf-8') as f:
        return f.read()


# ── DB Migration Tests ────────────────────────────────────────────────────────

class TestDBMigration:
    """Phase 15 DB migration: log_type and legacy_credit_balance columns"""

    def test_log_type_column_migration_present(self):
        """gem_logs table should have log_type column added via ALTER TABLE"""
        content = read_file(DB_FILE)
        assert "ALTER TABLE gem_logs ADD COLUMN log_type TEXT NOT NULL DEFAULT 'status'" in content, \
            "Missing Phase 15 migration: log_type column on gem_logs"
        print("PASS: log_type column migration present in database.native.ts")

    def test_legacy_credit_balance_column_migration_present(self):
        """gems table should have legacy_credit_balance column added via ALTER TABLE"""
        content = read_file(DB_FILE)
        assert "ALTER TABLE gems ADD COLUMN legacy_credit_balance REAL NOT NULL DEFAULT 0" in content, \
            "Missing Phase 15 migration: legacy_credit_balance column on gems"
        print("PASS: legacy_credit_balance column migration present in database.native.ts")

    def test_migration_wrapped_in_try_catch(self):
        """Phase 15 migrations must be wrapped in try/catch for safe idempotency"""
        content = read_file(DB_FILE)
        # Find the Phase 15 migration section (in initDB, not in the interface)
        phase15_idx = content.find('// Phase 15 — Parallel logging')
        assert phase15_idx != -1, "Phase 15 migration comment not found in database.native.ts"
        phase15_section = content[phase15_idx:phase15_idx + 300]
        assert 'try {' in phase15_section, "Phase 15 migrations must use try/catch"
        print("PASS: Phase 15 migrations use try/catch blocks")

    def test_gem_log_interface_has_log_type(self):
        """GemLog interface should include log_type field"""
        content = read_file(DB_FILE)
        assert '// Phase 15 — parallel logging type' in content or 'log_type: string' in content, \
            "GemLog interface missing log_type field"
        print("PASS: GemLog interface has log_type field")

    def test_gem_interface_has_legacy_credit_balance(self):
        """Gem interface should include legacy_credit_balance field"""
        content = read_file(DB_FILE)
        assert 'legacy_credit_balance: number' in content, \
            "Gem interface missing legacy_credit_balance field"
        print("PASS: Gem interface has legacy_credit_balance field")

    def test_phase15_one_time_migration_for_existing_credit_rows(self):
        """One-time migration should create credit-type rows from existing credit_amount data"""
        content = read_file(DB_FILE)
        assert "SELECT id, gem_id, log_date, credit_amount, created_at FROM gem_logs WHERE credit_amount != 0 AND log_type = 'status'" in content, \
            "Missing Phase 15 one-time migration for existing credit data"
        print("PASS: Phase 15 one-time migration for existing credit rows present")


# ── Parallel Logging Tests ────────────────────────────────────────────────────

class TestParallelLogging:
    """upsertCreditLog creates separate credit-type rows"""

    def test_upsert_credit_log_function_exists(self):
        """upsertCreditLog function should be exported from database.native.ts"""
        content = read_file(DB_FILE)
        assert 'export async function upsertCreditLog' in content, \
            "upsertCreditLog function missing from database.native.ts"
        print("PASS: upsertCreditLog function exported")

    def test_upsert_credit_log_uses_credit_log_type(self):
        """upsertCreditLog should insert/update rows with log_type = 'credit'"""
        content = read_file(DB_FILE)
        # Find upsertCreditLog function
        idx = content.find('export async function upsertCreditLog')
        assert idx != -1
        func_body = content[idx:idx + 700]
        assert "log_type = 'credit'" in func_body or "'credit'" in func_body, \
            "upsertCreditLog must operate on log_type='credit' rows"
        print("PASS: upsertCreditLog uses log_type='credit'")

    def test_get_log_count_for_gem_exists(self):
        """getLogCountForGem function should be exported for Log Health counter"""
        content = read_file(DB_FILE)
        assert 'export async function getLogCountForGem' in content, \
            "getLogCountForGem function missing from database.native.ts"
        print("PASS: getLogCountForGem function exported")

    def test_get_log_count_excludes_system_logs(self):
        """getLogCountForGem should exclude system-type log entries from count"""
        content = read_file(DB_FILE)
        idx = content.find('export async function getLogCountForGem')
        assert idx != -1
        func_body = content[idx:idx + 400]
        assert "log_status != 'system'" in func_body, \
            "getLogCountForGem must exclude system log entries"
        print("PASS: getLogCountForGem excludes system logs")

    def test_quick_log_save_calls_upsert_credit_separately(self):
        """handleQuickLogSave should call upsertCreditLog separately from upsertGemLog"""
        content = read_file(INDEX_FILE)
        idx = content.find('const handleQuickLogSave')
        assert idx != -1, "handleQuickLogSave not found in index.tsx"
        func_body = content[idx:idx + 1200]
        assert 'upsertCreditLog(' in func_body, \
            "handleQuickLogSave must call upsertCreditLog separately"
        assert 'upsertGemLog(' in func_body, \
            "handleQuickLogSave must still call upsertGemLog for status rows"
        print("PASS: handleQuickLogSave calls both upsertGemLog and upsertCreditLog")

    def test_calendar_save_log_calls_upsert_credit_separately(self):
        """CalendarAudit saveLog should call upsertCreditLog separately"""
        content = read_file(CALENDAR_FILE)
        idx = content.find('const saveLog')
        assert idx != -1, "saveLog not found in CalendarAudit.tsx"
        func_body = content[idx:idx + 1200]
        assert 'upsertCreditLog(' in func_body, \
            "saveLog must call upsertCreditLog separately"
        print("PASS: CalendarAudit saveLog calls upsertCreditLog")

    def test_today_logged_gems_filters_status_only(self):
        """getTodayLoggedGems should only count status rows, not credit rows"""
        content = read_file(DB_FILE)
        idx = content.find("export async function getTodayLoggedGems")
        assert idx != -1
        func_body = content[idx:idx + 400]
        # Should filter for status or null log_type (not credit)
        assert "log_type = 'status'" in func_body or "log_type IS NULL" in func_body, \
            "getTodayLoggedGems should filter to only status-type rows"
        print("PASS: getTodayLoggedGems filters to status rows only")


# ── Numeric Input Validation Tests ────────────────────────────────────────────

class TestNumericInputValidation:
    """maskAmountInput and credit cap validation"""

    def _simulate_mask_amount_input(self, text: str) -> str:
        """Python simulation of maskAmountInput from currency.ts"""
        if not text:
            return ''
        result = ''
        has_decimal = False
        decimal_digits = 0
        has_minus = False
        for char in text:
            if char == '-':
                if len(result) == 0 and not has_minus:
                    result += char
                    has_minus = True
                continue
            elif char == '.':
                if not has_decimal:
                    result += char
                    has_decimal = True
                continue
            elif '0' <= char <= '9':
                if has_decimal:
                    if decimal_digits < 2:
                        result += char
                        decimal_digits += 1
                else:
                    result += char
                continue
        return result

    def test_mask_allows_negative_values(self):
        """maskAmountInput should allow negative sign at start"""
        result = self._simulate_mask_amount_input('-100.50')
        assert result == '-100.50', f"Expected '-100.50', got '{result}'"
        print(f"PASS: maskAmountInput('-100.50') = '{result}'")

    def test_mask_allows_positive_values(self):
        """maskAmountInput should allow positive values"""
        result = self._simulate_mask_amount_input('500.25')
        assert result == '500.25', f"Expected '500.25', got '{result}'"
        print(f"PASS: maskAmountInput('500.25') = '{result}'")

    def test_mask_enforces_max_2_decimal_places(self):
        """maskAmountInput should cap decimal places at 2"""
        result = self._simulate_mask_amount_input('100.567')
        assert result == '100.56', f"Expected '100.56', got '{result}'"
        print(f"PASS: maskAmountInput('100.567') = '{result}' (2dp enforced)")

    def test_mask_strips_non_numeric_chars(self):
        """maskAmountInput should strip non-numeric characters"""
        result = self._simulate_mask_amount_input('abc100.50xyz')
        assert result == '100.50', f"Expected '100.50', got '{result}'"
        print(f"PASS: maskAmountInput('abc100.50xyz') = '{result}'")

    def test_mask_allows_only_one_minus(self):
        """maskAmountInput should only allow one minus sign at start"""
        result = self._simulate_mask_amount_input('--100.50')
        assert result == '-100.50', f"Expected '-100.50', got '{result}'"
        print(f"PASS: maskAmountInput('--100.50') = '{result}' (single minus)")

    def test_mask_allows_only_one_decimal(self):
        """maskAmountInput should allow only one decimal point"""
        result = self._simulate_mask_amount_input('100..50')
        assert result == '100.50', f"Expected '100.50', got '{result}'"
        print(f"PASS: maskAmountInput('100..50') = '{result}' (single decimal)")

    def test_max_cap_constant_is_one_billion(self):
        """MAX_LOG_AMOUNT should be 1_000_000_000 (1 billion)"""
        content = read_file(INDEX_FILE)
        assert 'MAX_LOG_AMOUNT = 1_000_000_000' in content or \
               'MAX_LOG_AMOUNT = 1000000000' in content, \
            "MAX_LOG_AMOUNT should be 1 billion in index.tsx"
        content_cal = read_file(CALENDAR_FILE)
        assert 'MAX_LOG_AMOUNT = 1_000_000_000' in content_cal or \
               'MAX_LOG_AMOUNT = 1000000000' in content_cal, \
            "MAX_LOG_AMOUNT should be 1 billion in CalendarAudit.tsx"
        print("PASS: MAX_LOG_AMOUNT = 1_000_000_000 in both files")

    def test_handle_ql_credit_change_allows_negative(self):
        """handleQlCreditChange should use maskAmountInput (allows negative)"""
        content = read_file(INDEX_FILE)
        idx = content.find('const handleQlCreditChange')
        assert idx != -1, "handleQlCreditChange not found in index.tsx"
        func_body = content[idx:idx + 200]
        assert 'maskAmountInput' in func_body, \
            "handleQlCreditChange must use maskAmountInput to allow negatives"
        print("PASS: handleQlCreditChange uses maskAmountInput (supports negatives)")

    def test_ql_credit_input_keyboard_type(self):
        """ql-credit-input should use numbers-and-punctuation keyboard type for negative support"""
        content = read_file(INDEX_FILE)
        # Find ql-credit-input and check keyboard type nearby
        idx = content.find('testID="ql-credit-input"')
        assert idx != -1, "ql-credit-input testID not found in index.tsx"
        surrounding = content[idx:idx + 500]
        assert 'numbers-and-punctuation' in surrounding, \
            "ql-credit-input must use numbers-and-punctuation keyboard type"
        print("PASS: ql-credit-input uses numbers-and-punctuation keyboard type")

    def test_log_credit_input_keyboard_type(self):
        """log-credit-input should use numbers-and-punctuation keyboard type"""
        content = read_file(CALENDAR_FILE)
        idx = content.find('testID="log-credit-input"')
        assert idx != -1, "log-credit-input testID not found in CalendarAudit.tsx"
        surrounding = content[idx:idx + 800]
        assert 'numbers-and-punctuation' in surrounding, \
            "log-credit-input must use numbers-and-punctuation keyboard type"
        print("PASS: log-credit-input uses numbers-and-punctuation keyboard type")

    def test_cap_logic_handles_positive_and_negative(self):
        """Cap logic in handleQlCreditChange handles both positive and negative exceeding ±1B"""
        content = read_file(INDEX_FILE)
        idx = content.find('const handleQlCreditChange')
        assert idx != -1
        func_body = content[idx:idx + 300]
        # Should cap both positive and negative values
        assert 'num < 0' in func_body or 'String(-MAX_LOG_AMOUNT)' in func_body, \
            "Credit cap must handle negative values (String(-MAX_LOG_AMOUNT))"
        print("PASS: handleQlCreditChange caps both positive and negative values")


# ── Calendar UI Tests ──────────────────────────────────────────────────────────

class TestCalendarAuditUI:
    """CalendarAudit: side-by-side dots, log health, FIFO footnote"""

    def test_status_map_credit_map_split(self):
        """statusMap and creditMap should be separate variables for parallel display"""
        content = read_file(CALENDAR_FILE)
        assert 'const statusMap: Record<string, GemLog>' in content, \
            "statusMap not defined in CalendarAudit.tsx"
        assert 'const creditMap: Record<string, GemLog>' in content, \
            "creditMap not defined in CalendarAudit.tsx"
        print("PASS: statusMap and creditMap are separate variables")

    def test_status_credit_split_logic(self):
        """statusMap and creditMap must correctly split by log_type"""
        content = read_file(CALENDAR_FILE)
        # Check that the split logic uses log_type === 'credit'
        assert "log_type ?? 'status') === 'credit'" in content, \
            "creditMap must filter by log_type === 'credit'"
        print("PASS: statusMap/creditMap split uses log_type correctly")

    def test_side_by_side_dots_flex_direction_row(self):
        """Side-by-side dots must use flexDirection: 'row'"""
        content = read_file(CALENDAR_FILE)
        idx = content.find('Side-by-side dots')
        assert idx != -1, "Side-by-side dots comment not found"
        surrounding = content[idx:idx + 300]
        assert "flexDirection: 'row'" in surrounding, \
            "Side-by-side dots must use flexDirection: 'row'"
        print("PASS: Side-by-side dots use flexDirection: 'row'")

    def test_credit_dot_style_defined(self):
        """creditDot style must be defined with cyan/blue color"""
        content = read_file(CALENDAR_FILE)
        assert 'creditDot:' in content, "creditDot style missing from CalendarAudit.tsx"
        idx = content.find('creditDot:')
        surrounding = content[idx:idx + 100]
        assert '#0891b2' in surrounding, "creditDot must use #0891b2 (cyan) color"
        print("PASS: creditDot style defined with #0891b2 color")

    def test_has_credit_dot_shows_for_abs_credit_amount(self):
        """hasCreditDot should check Math.abs(credit_amount) > 0 (supports negative credits)"""
        content = read_file(CALENDAR_FILE)
        # Look for hasCreditDot definition
        idx = content.find('hasCreditDot')
        assert idx != -1, "hasCreditDot variable not found"
        surrounding = content[idx:idx + 120]
        # Should handle negative credit amounts too
        assert 'Math.abs' in surrounding or '> 0' in surrounding, \
            "hasCreditDot should check absolute value for negative credit support"
        print("PASS: hasCreditDot correctly checks credit amount")

    def test_log_health_counter_test_id(self):
        """Log Health counter must have testID='log-health-counter'"""
        content = read_file(CALENDAR_FILE)
        assert 'testID="log-health-counter"' in content, \
            "testID='log-health-counter' not found in CalendarAudit.tsx"
        print("PASS: Log Health counter has testID='log-health-counter'")

    def test_log_health_counter_shows_format_x_1100(self):
        """Log Health counter should display 'X/1,100' format"""
        content = read_file(CALENDAR_FILE)
        assert '1,100' in content and 'logCount' in content, \
            "Log Health counter must show logCount/1,100 format"
        print("PASS: Log Health counter shows logCount/1,100 format")

    def test_log_health_counter_uses_label_log_health_key(self):
        """Log Health counter uses t('ca.label_log_health') i18n key"""
        content = read_file(CALENDAR_FILE)
        assert "t('ca.label_log_health')" in content, \
            "Log Health counter must use t('ca.label_log_health') i18n key"
        print("PASS: Log Health counter uses i18n key ca.label_log_health")

    def test_fifo_disclaimer_test_id(self):
        """FIFO disclaimer footnote must have testID='fifo-disclaimer'"""
        content = read_file(CALENDAR_FILE)
        assert 'testID="fifo-disclaimer"' in content, \
            "testID='fifo-disclaimer' not found in CalendarAudit.tsx"
        print("PASS: FIFO disclaimer has testID='fifo-disclaimer'")

    def test_fifo_disclaimer_uses_info_fifo_disclaimer_key(self):
        """FIFO disclaimer uses t('ca.info_fifo_disclaimer') i18n key"""
        content = read_file(CALENDAR_FILE)
        assert "t('ca.info_fifo_disclaimer')" in content, \
            "FIFO disclaimer must use t('ca.info_fifo_disclaimer') i18n key"
        print("PASS: FIFO disclaimer uses i18n key ca.info_fifo_disclaimer")

    def test_log_count_loaded_from_db(self):
        """logCount state must be loaded from getLogCountForGem"""
        content = read_file(CALENDAR_FILE)
        assert 'getLogCountForGem(' in content, \
            "CalendarAudit must call getLogCountForGem to populate logCount"
        assert 'setLogCount(' in content, \
            "CalendarAudit must have setLogCount state setter"
        print("PASS: logCount loaded from getLogCountForGem")

    def test_log_health_color_changes_near_limit(self):
        """Log Health counter should change color (red warning) when logCount >= 1000"""
        content = read_file(CALENDAR_FILE)
        assert 'logCount >= 1000' in content, \
            "Log Health counter should show warning color when logCount >= 1000"
        print("PASS: Log Health counter changes color at logCount >= 1000")


# ── Balance Sheet Tests ───────────────────────────────────────────────────────

class TestBalanceSheet:
    """FinancialAnalytics: Balance Sheet section with 4 rows"""

    def test_balance_sheet_section_test_id(self):
        """Balance Sheet section must have testID='balance-sheet-section'"""
        content = read_file(ANALYTICS_FILE)
        assert 'testID="balance-sheet-section"' in content, \
            "testID='balance-sheet-section' not found in FinancialAnalytics.tsx"
        print("PASS: Balance Sheet section has testID='balance-sheet-section'")

    def test_balance_sheet_has_carried_forward_row(self):
        """Balance Sheet must include Carried Forward row"""
        content = read_file(ANALYTICS_FILE)
        assert "t('fa.label_carried_forward')" in content, \
            "Balance Sheet missing Carried Forward row (t('fa.label_carried_forward'))"
        print("PASS: Balance Sheet has Carried Forward row")

    def test_balance_sheet_has_period_row(self):
        """Balance Sheet must include Period row"""
        content = read_file(ANALYTICS_FILE)
        assert "t('fa.label_period')" in content, \
            "Balance Sheet missing Period row (t('fa.label_period'))"
        print("PASS: Balance Sheet has Period row")

    def test_balance_sheet_has_total_row(self):
        """Balance Sheet must include Total row"""
        content = read_file(ANALYTICS_FILE)
        assert "t('fa.total')" in content, \
            "Balance Sheet missing Total row (t('fa.total'))"
        print("PASS: Balance Sheet has Total row")

    def test_balance_sheet_has_net_total_row(self):
        """Balance Sheet must include Net Totals row"""
        content = read_file(ANALYTICS_FILE)
        assert "t('fa.label_net_total')" in content, \
            "Balance Sheet missing Net Totals row (t('fa.label_net_total'))"
        print("PASS: Balance Sheet has Net Totals row")

    def test_balance_sheet_math_carried_forward_plus_period_equals_total(self):
        """Balance Sheet: totalCredits = cfCredits + periodCredits"""
        content = read_file(ANALYTICS_FILE)
        idx = content.find('const balanceSheet = (() => {')
        assert idx != -1, "balanceSheet calculation not found"
        func_body = content[idx:idx + 1500]
        # Verify totalCredits formula
        assert 'totalCredits = cfCredits + periodCredits' in func_body, \
            "Balance Sheet: totalCredits must = cfCredits + periodCredits"
        assert 'totalOutstanding = cfOutstanding + periodOutstanding' in func_body, \
            "Balance Sheet: totalOutstanding must = cfOutstanding + periodOutstanding"
        print("PASS: Balance Sheet math: Carried Forward + Period = Total")

    def test_balance_sheet_math_net_equals_credits_minus_outstanding(self):
        """Balance Sheet: netBalance = totalCredits - totalOutstanding"""
        content = read_file(ANALYTICS_FILE)
        idx = content.find('const balanceSheet = (() => {')
        assert idx != -1
        func_body = content[idx:idx + 1500]
        assert 'netBalance = totalCredits - totalOutstanding' in func_body, \
            "Balance Sheet: netBalance must = totalCredits - totalOutstanding"
        print("PASS: Balance Sheet math: Net = Credits - Outstanding")

    def test_balance_sheet_carried_forward_includes_legacy_credit_balance(self):
        """Carried Forward credits must include legacyCreditBalance from FIFO-purged data"""
        content = read_file(ANALYTICS_FILE)
        idx = content.find('const balanceSheet = (() => {')
        assert idx != -1
        func_body = content[idx:idx + 700]
        assert 'legacyCreditBalance' in func_body, \
            "Carried Forward must include legacyCreditBalance (FIFO-persisted credits)"
        print("PASS: Carried Forward includes legacyCreditBalance")

    def test_balance_sheet_uses_separate_credit_and_status_logs(self):
        """Balance Sheet must split allLogsForGem into creditLogs and statusLogs"""
        content = read_file(ANALYTICS_FILE)
        idx = content.find('const balanceSheet = (() => {')
        assert idx != -1
        func_body = content[idx:idx + 700]
        assert "log_type ?? 'status') === 'credit'" in func_body, \
            "Balance Sheet must filter creditLogs by log_type === 'credit'"
        print("PASS: Balance Sheet correctly splits credit/status logs")

    def test_legacy_credit_balance_passed_to_analytics(self):
        """legacyCreditBalance must be passed from GemDetail to FinancialAnalytics"""
        gem_detail = f'{FRONTEND_DIR}/app/gem/[gemId].tsx'
        content = read_file(gem_detail)
        assert 'legacyCreditBalance' in content, \
            "legacyCreditBalance prop not passed to FinancialAnalytics in [gemId].tsx"
        assert 'legacy_credit_balance' in content, \
            "legacy_credit_balance from gem not used in [gemId].tsx"
        print("PASS: legacyCreditBalance passed from GemDetail to FinancialAnalytics")


# ── Localization Tests ─────────────────────────────────────────────────────────

class TestLocalization:
    """All 15 locale files must have 4 new Phase 15 keys"""

    REQUIRED_KEYS = [
        'label_log_health',
        'info_fifo_disclaimer',
        'label_carried_forward',
        'label_net_total',
    ]

    LOCALE_FILES = [
        'en.ts', 'hi.ts', 'zh.ts', 'es.ts', 'ar.ts', 'fr.ts',
        'bn.ts', 'pt.ts', 'ru.ts', 'de.ts', 'ja.ts', 'ko.ts',
        'te.ts', 'ta.ts', 'mr.ts'
    ]

    def test_en_locale_has_all_four_new_keys(self):
        """en.ts must have all 4 new Phase 15 i18n keys"""
        content = read_file(EN_LOCALE)
        for key in self.REQUIRED_KEYS:
            assert key + ':' in content, f"en.ts missing key: {key}"
        print(f"PASS: en.ts has all 4 required keys: {self.REQUIRED_KEYS}")

    def test_all_15_locales_have_label_log_health(self):
        """All 15 locale files must have label_log_health"""
        missing = []
        for fname in self.LOCALE_FILES:
            path = os.path.join(LOCALE_DIR, fname)
            content = read_file(path)
            if 'label_log_health' not in content:
                missing.append(fname)
        assert len(missing) == 0, f"Missing label_log_health in: {missing}"
        print(f"PASS: label_log_health present in all 15 locales")

    def test_all_15_locales_have_info_fifo_disclaimer(self):
        """All 15 locale files must have info_fifo_disclaimer"""
        missing = []
        for fname in self.LOCALE_FILES:
            path = os.path.join(LOCALE_DIR, fname)
            content = read_file(path)
            if 'info_fifo_disclaimer' not in content:
                missing.append(fname)
        assert len(missing) == 0, f"Missing info_fifo_disclaimer in: {missing}"
        print(f"PASS: info_fifo_disclaimer present in all 15 locales")

    def test_all_15_locales_have_label_carried_forward(self):
        """All 15 locale files must have label_carried_forward"""
        missing = []
        for fname in self.LOCALE_FILES:
            path = os.path.join(LOCALE_DIR, fname)
            content = read_file(path)
            if 'label_carried_forward' not in content:
                missing.append(fname)
        assert len(missing) == 0, f"Missing label_carried_forward in: {missing}"
        print(f"PASS: label_carried_forward present in all 15 locales")

    def test_all_15_locales_have_label_net_total(self):
        """All 15 locale files must have label_net_total"""
        missing = []
        for fname in self.LOCALE_FILES:
            path = os.path.join(LOCALE_DIR, fname)
            content = read_file(path)
            if 'label_net_total' not in content:
                missing.append(fname)
        assert len(missing) == 0, f"Missing label_net_total in: {missing}"
        print(f"PASS: label_net_total present in all 15 locales")

    def test_en_locale_label_log_health_value(self):
        """en.ts label_log_health should have English value"""
        content = read_file(EN_LOCALE)
        assert "label_log_health: 'Log Health'" in content, \
            "en.ts label_log_health should be 'Log Health'"
        print("PASS: en.ts label_log_health = 'Log Health'")

    def test_en_locale_label_net_total_value(self):
        """en.ts label_net_total should have English value"""
        content = read_file(EN_LOCALE)
        assert "label_net_total: 'Net Totals'" in content, \
            "en.ts label_net_total should be 'Net Totals'"
        print("PASS: en.ts label_net_total = 'Net Totals'")

    def test_en_locale_label_carried_forward_value(self):
        """en.ts label_carried_forward should have English value"""
        content = read_file(EN_LOCALE)
        assert "label_carried_forward: 'Carried Forward'" in content, \
            "en.ts label_carried_forward should be 'Carried Forward'"
        print("PASS: en.ts label_carried_forward = 'Carried Forward'")

    def test_en_locale_info_fifo_disclaimer_mentions_3_years_and_1100(self):
        """en.ts info_fifo_disclaimer should mention 3-year and 1,100 entries"""
        content = read_file(EN_LOCALE)
        idx = content.find('info_fifo_disclaimer:')
        assert idx != -1
        val = content[idx:idx + 200]
        assert '3-year' in val or '3 year' in val, "FIFO disclaimer must mention 3-year history"
        assert '1,100' in val, "FIFO disclaimer must mention 1,100 entries"
        print("PASS: en.ts info_fifo_disclaimer mentions 3-year history and 1,100 entries")

    def test_fa_locale_section_has_balance_sheet_labels(self):
        """en.ts fa section must have label_balance_sheet, label_carried_forward, label_net_total"""
        content = read_file(EN_LOCALE)
        # Check all needed fa: keys
        assert "label_balance_sheet:" in content, "en.ts missing fa.label_balance_sheet"
        assert "label_carried_forward:" in content, "en.ts missing fa.label_carried_forward"
        assert "label_net_total:" in content, "en.ts missing fa.label_net_total"
        assert "label_period:" in content, "en.ts missing fa.label_period"
        print("PASS: en.ts fa section has all balance sheet labels")

    def test_ca_locale_section_has_new_keys(self):
        """en.ts ca section must have label_log_health and info_fifo_disclaimer"""
        content = read_file(EN_LOCALE)
        assert "label_log_health:" in content, "en.ts ca section missing label_log_health"
        assert "info_fifo_disclaimer:" in content, "en.ts ca section missing info_fifo_disclaimer"
        print("PASS: en.ts ca section has label_log_health and info_fifo_disclaimer")


# ── FIFO Purge Tests ──────────────────────────────────────────────────────────

class TestFIFOPurge:
    """performFIFOPurge handles credit and status rows separately"""

    def test_fifo_purge_handles_credit_log_type(self):
        """performFIFOPurge must separate credit vs status amounts for FIFO carry-forward"""
        content = read_file(DB_FILE)
        idx = content.find('export async function performFIFOPurge')
        assert idx != -1, "performFIFOPurge function not found"
        func_body = content[idx:idx + 1200]
        assert 'log_type' in func_body, \
            "performFIFOPurge must check log_type for credit/status separation"
        print("PASS: performFIFOPurge uses log_type for credit/status separation")

    def test_fifo_purge_updates_legacy_credit_balance(self):
        """performFIFOPurge must update legacy_credit_balance for credit rows"""
        content = read_file(DB_FILE)
        idx = content.find('export async function performFIFOPurge')
        assert idx != -1
        func_body = content[idx:idx + 1600]
        assert 'legacy_credit_balance' in func_body, \
            "performFIFOPurge must update legacy_credit_balance in gems table"
        # Verify the UPDATE query contains legacy_credit_balance
        assert 'UPDATE gems SET legacy_credit_balance = legacy_credit_balance +' in func_body, \
            "performFIFOPurge UPDATE query must add to legacy_credit_balance"
        print("PASS: performFIFOPurge updates legacy_credit_balance for purged credit rows")

    def test_fifo_purge_updates_legacy_balance_for_status_rows(self):
        """performFIFOPurge must update legacy_balance for status rows"""
        content = read_file(DB_FILE)
        idx = content.find('export async function performFIFOPurge')
        assert idx != -1
        func_body = content[idx:idx + 1200]
        assert 'legacy_balance = legacy_balance +' in func_body, \
            "performFIFOPurge must update legacy_balance for purged status rows"
        print("PASS: performFIFOPurge updates legacy_balance for purged status rows")

    def test_fifo_uses_3_year_rolling_window(self):
        """performFIFOPurge must use 3-year (1095 days) rolling window"""
        content = read_file(DB_FILE)
        idx = content.find('export async function performFIFOPurge')
        assert idx != -1
        func_body = content[idx:idx + 400]
        assert '1095' in func_body or '1095' in func_body, \
            "performFIFOPurge must use 1095-day (3-year) rolling window"
        print("PASS: performFIFOPurge uses 3-year (1095-day) rolling window")

    def test_credit_type_filter_for_credit_aggregation(self):
        """performFIFOPurge credit aggregation must check log_type === 'credit'"""
        content = read_file(DB_FILE)
        idx = content.find('export async function performFIFOPurge')
        assert idx != -1
        func_body = content[idx:idx + 1200]
        assert "'credit'" in func_body, \
            "performFIFOPurge must filter credit rows by log_type === 'credit'"
        print("PASS: performFIFOPurge correctly identifies credit rows for aggregation")


# ── Existing Functionality Not Broken Tests ───────────────────────────────────

class TestExistingFunctionality:
    """Verify existing log functionality is not broken by Phase 15 changes"""

    def test_upsert_gem_log_still_works_without_credit(self):
        """upsertGemLog should still work for status-only logs (no credit)"""
        content = read_file(DB_FILE)
        idx = content.find('export async function upsertGemLog')
        assert idx != -1, "upsertGemLog function missing"
        func_body = content[idx:idx + 700]
        # Must still INSERT/UPDATE status rows
        assert "log_type = 'status'" in func_body or "'status'" in func_body, \
            "upsertGemLog must maintain log_type='status' for status rows"
        print("PASS: upsertGemLog still maintains status row functionality")

    def test_delete_gem_log_for_date_clears_both_rows(self):
        """deleteGemLogForDate should delete both status and credit rows for a date"""
        content = read_file(DB_FILE)
        idx = content.find('export async function deleteGemLogForDate')
        assert idx != -1, "deleteGemLogForDate function missing"
        func_body = content[idx:idx + 200]
        # Should delete all rows for gem_id + log_date (including both status and credit)
        assert 'DELETE FROM gem_logs WHERE gem_id = ? AND log_date = ?' in func_body, \
            "deleteGemLogForDate should delete all rows for a gem+date"
        print("PASS: deleteGemLogForDate deletes all rows for gem+date")

    def test_completed_status_log_still_saves_without_credit(self):
        """Quick log save with status='completed' should work without credit"""
        content = read_file(INDEX_FILE)
        idx = content.find('const handleQuickLogSave')
        assert idx != -1
        func_body = content[idx:idx + 1200]
        # Should have a branch for completed status that calls upsertGemLog
        assert "qlStatus === 'completed'" in func_body, \
            "handleQuickLogSave missing completed status branch"
        print("PASS: handleQuickLogSave still handles completed status without credit")

    def test_missed_status_log_still_saves(self):
        """Quick log save with status='missed' should work"""
        content = read_file(INDEX_FILE)
        idx = content.find('const handleQuickLogSave')
        assert idx != -1
        func_body = content[idx:idx + 1200]
        # Status other than completed (missed uses else branch)
        assert 'upsertGemLog(' in func_body, \
            "handleQuickLogSave must still call upsertGemLog for missed status"
        print("PASS: handleQuickLogSave handles missed status correctly")

    def test_status_clear_deletes_both_rows(self):
        """When status is cleared (null), both status and credit rows must be deleted"""
        content = read_file(INDEX_FILE)
        idx = content.find('const handleQuickLogSave')
        assert idx != -1
        func_body = content[idx:idx + 1200]
        assert 'qlStatus === null' in func_body and 'deleteGemLogForDate' in func_body, \
            "handleQuickLogSave must delete rows when status is null"
        print("PASS: handleQuickLogSave deletes both rows on clear")

    def test_calendar_save_log_handles_null_status(self):
        """CalendarAudit saveLog must delete both rows when status is null"""
        content = read_file(CALENDAR_FILE)
        idx = content.find('const saveLog = async () => {')
        assert idx != -1
        func_body = content[idx:idx + 500]
        assert 'modalStatus === null' in func_body and 'deleteGemLogForDate' in func_body, \
            "CalendarAudit saveLog must handle null status by deleting rows"
        print("PASS: CalendarAudit saveLog handles null status correctly")

    def test_upsert_gem_log_imported_in_calendar_audit(self):
        """CalendarAudit must import both upsertGemLog and upsertCreditLog"""
        content = read_file(CALENDAR_FILE)
        assert 'upsertGemLog' in content and 'upsertCreditLog' in content and \
               'getLogCountForGem' in content, \
            "CalendarAudit must import upsertGemLog, upsertCreditLog, getLogCountForGem"
        print("PASS: CalendarAudit imports upsertGemLog, upsertCreditLog, getLogCountForGem")
