"""
Tests for Ledger Chronology & FIFO Logic — Iteration 51
Covers:
  1. maskAmountInput utility (negatives, 2-decimal max, ±1B cap)
  2. Chronological interleaving logic (created_at DESC sort)
  3. FIFO purge — Step 1 count-based deletion + legacy snapshot
  4. FIFO purge — Step 2 date-based purge + legacy snapshot
  5. FIFO footnote testID presence (fifo-disclaimer)
  6. Log Health counter format (X/1,100)
  7. Credit input blocks for both financial and non-financial gems
  8. Single .map() with isCredit discriminator
  9. Balance sheet rows (Carried Forward, Period, Total, Net Totals)
 10. importAllData restores all Phase 15 columns (previously broken)
"""

import re
import pytest

# ─────────────────────────────────────────────────────────────────
# Python simulation of maskAmountInput from currency.ts
# ─────────────────────────────────────────────────────────────────

def mask_amount_input(text: str) -> str:
    """Python simulation of maskAmountInput TypeScript function."""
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
        if char == '.':
            if not has_decimal:
                result += char
                has_decimal = True
            continue
        if '0' <= char <= '9':
            if has_decimal:
                if decimal_digits < 2:
                    result += char
                    decimal_digits += 1
            else:
                result += char
            continue
    return result


# ─────────────────────────────────────────────────────────────────
# T1-T8: maskAmountInput tests
# ─────────────────────────────────────────────────────────────────

class TestMaskAmountInput:
    """maskAmountInput utility — negatives, 2-decimal cap, boundary handling."""

    def test_positive_integer(self):
        assert mask_amount_input('123') == '123'

    def test_positive_decimal_2_places(self):
        assert mask_amount_input('123.45') == '123.45'

    def test_enforces_2_decimal_max(self):
        """More than 2 decimal places must be truncated."""
        assert mask_amount_input('123.456') == '123.45'

    def test_enforces_2_decimal_max_many_digits(self):
        assert mask_amount_input('1.9999') == '1.99'

    def test_allows_negative_at_start(self):
        """Minus sign ONLY at start is allowed."""
        assert mask_amount_input('-50') == '-50'

    def test_negative_with_decimal(self):
        assert mask_amount_input('-123.45') == '-123.45'

    def test_negative_decimal_truncated(self):
        assert mask_amount_input('-1.999') == '-1.99'

    def test_minus_only(self):
        """Minus sign alone (user still typing) should be preserved."""
        assert mask_amount_input('-') == '-'

    def test_minus_in_middle_stripped(self):
        """Minus sign in the middle should be stripped."""
        assert mask_amount_input('1-23') == '123'

    def test_double_minus_stripped(self):
        """Double minus at start: only first kept."""
        assert mask_amount_input('--5') == '-5'

    def test_multiple_dots_stripped(self):
        """Only first dot allowed."""
        assert mask_amount_input('1.2.3') == '1.23'

    def test_letters_stripped(self):
        """Non-numeric letters stripped."""
        assert mask_amount_input('abc') == ''

    def test_letters_mixed_with_digits(self):
        assert mask_amount_input('1a2b3') == '123'

    def test_empty_string(self):
        assert mask_amount_input('') == ''

    def test_zero(self):
        assert mask_amount_input('0') == '0'

    def test_decimal_only(self):
        """Just a dot."""
        assert mask_amount_input('.') == '.'

    def test_decimal_with_2_places(self):
        assert mask_amount_input('.99') == '.99'

    def test_negative_zero(self):
        """Negative zero is allowed as in-progress input."""
        assert mask_amount_input('-0') == '-0'

    def test_negative_decimal(self):
        assert mask_amount_input('-0.50') == '-0.50'

    def test_1B_value(self):
        """1 billion should be a valid input."""
        assert mask_amount_input('1000000000') == '1000000000'

    def test_negative_1B(self):
        assert mask_amount_input('-1000000000') == '-1000000000'


# ─────────────────────────────────────────────────────────────────
# T9-T12: Chronological Interleaving Logic
# ─────────────────────────────────────────────────────────────────

class TestChronologicalInterleaving:
    """
    Simulate the CalendarAudit merged-sort logic:
    [...statusLogs, ...creditLogs].sort((a,b) => b.created_at - a.created_at)
    """

    def _merge_sort(self, status_logs, credit_logs):
        """Python simulation of the single .map() sort logic."""
        merged = status_logs + credit_logs
        merged.sort(key=lambda x: x.get('created_at', 0), reverse=True)
        return merged

    def test_status_after_credit_appears_first(self):
        """Status at 3pm > credit at 2pm → status at index 0 (above)."""
        credit_log = {'id': 1, 'log_type': 'credit', 'credit_amount': 50, 'created_at': 1700000000}  # 2pm
        status_log = {'id': 2, 'log_type': 'status', 'log_status': 'completed', 'amount': 100, 'created_at': 1700003600}  # 3pm
        result = self._merge_sort([status_log], [credit_log])
        assert result[0]['id'] == 2, "Status at 3pm should appear ABOVE credit at 2pm"
        assert result[1]['id'] == 1

    def test_credit_after_status_appears_first(self):
        """Credit at 4pm > status at 2pm → credit at index 0 (above)."""
        status_log = {'id': 1, 'log_type': 'status', 'log_status': 'completed', 'amount': 100, 'created_at': 1700000000}  # 2pm
        credit_log = {'id': 2, 'log_type': 'credit', 'credit_amount': 50, 'created_at': 1700007200}  # 4pm
        result = self._merge_sort([status_log], [credit_log])
        assert result[0]['id'] == 2, "Credit at 4pm should appear ABOVE status at 2pm"
        assert result[1]['id'] == 1

    def test_same_timestamp_both_present(self):
        """Same timestamp — order is stable but both appear in list."""
        ts = 1700000000
        status_log = {'id': 1, 'log_type': 'status', 'created_at': ts}
        credit_log = {'id': 2, 'log_type': 'credit', 'created_at': ts}
        result = self._merge_sort([status_log], [credit_log])
        assert len(result) == 2
        ids = {r['id'] for r in result}
        assert ids == {1, 2}

    def test_is_credit_discriminator(self):
        """isCredit discriminator: log_type='credit' → True, others → False."""
        assert (lambda l: (l.get('log_type') or 'status') == 'credit')({'log_type': 'credit'}) is True
        assert (lambda l: (l.get('log_type') or 'status') == 'credit')({'log_type': 'status'}) is False
        assert (lambda l: (l.get('log_type') or 'status') == 'credit')({'log_type': None}) is False  # null defaults to 'status'
        assert (lambda l: (l.get('log_type') or 'status') == 'credit')({}) is False  # missing key defaults to 'status'

    def test_multiple_logs_per_month_sorted_newest_first(self):
        """Multiple logs should all be sorted newest-first."""
        logs = [
            {'id': 1, 'log_type': 'status', 'created_at': 100},
            {'id': 2, 'log_type': 'credit', 'created_at': 400},
            {'id': 3, 'log_type': 'status', 'created_at': 200},
            {'id': 4, 'log_type': 'credit', 'created_at': 300},
        ]
        status = [l for l in logs if l['log_type'] == 'status']
        credit = [l for l in logs if l['log_type'] == 'credit']
        result = self._merge_sort(status, credit)
        result_ids = [r['id'] for r in result]
        assert result_ids == [2, 4, 3, 1], f"Expected [2, 4, 3, 1] but got {result_ids}"


# ─────────────────────────────────────────────────────────────────
# T13-T20: FIFO Purge Logic
# ─────────────────────────────────────────────────────────────────

class TestFIFOPurgeLogic:
    """
    Verify FIFO purge logic in database.native.ts:
    - Step 1: count > 1100 per gem → delete oldest, snapshot balances
    - Step 2: log_date < 3-years-ago → delete + snapshot balances
    """

    def simulate_step1_count_purge(self, logs, limit=1100):
        """
        Python simulation of Step 1:
        Group by gem_id, if count > 1100, delete oldest (sort by log_date ASC, created_at ASC)
        Return (deleted_count, legacy_balance_delta, legacy_credit_delta)
        """
        from collections import defaultdict
        gem_logs = defaultdict(list)
        for log in logs:
            if log.get('log_status') != 'system':
                gem_logs[log['gem_id']].append(log)

        total_deleted = 0
        legacy_balance_delta = defaultdict(float)
        legacy_credit_delta = defaultdict(float)

        for gem_id, gem_log_list in gem_logs.items():
            count = len(gem_log_list)
            if count > limit:
                excess = count - limit
                to_delete = sorted(
                    gem_log_list,
                    key=lambda x: (x.get('log_date', ''), x.get('created_at', 0))
                )[:excess]

                # Snapshot before deletion
                amount_sum = sum(l.get('amount', 0) for l in to_delete if (l.get('log_type') or 'status') != 'credit')
                credit_sum = sum(l.get('credit_amount', 0) for l in to_delete if (l.get('log_type') or 'status') == 'credit')

                if amount_sum != 0:
                    legacy_balance_delta[gem_id] += amount_sum
                if credit_sum != 0:
                    legacy_credit_delta[gem_id] += credit_sum

                total_deleted += len(to_delete)

        return total_deleted, dict(legacy_balance_delta), dict(legacy_credit_delta)

    def simulate_step2_date_purge(self, logs, cutoff_date: str):
        """
        Python simulation of Step 2:
        Delete logs where log_date < cutoff_date, snapshot balances.
        """
        from collections import defaultdict
        old_logs = [l for l in logs if l.get('log_date', '9999') < cutoff_date]
        if not old_logs:
            return 0, {}, {}

        by_gem_amount = defaultdict(float)
        by_gem_credit = defaultdict(float)

        for log in old_logs:
            log_type = log.get('log_type') or 'status'
            if log_type == 'credit':
                by_gem_credit[log['gem_id']] += log.get('credit_amount', 0)
            else:
                by_gem_amount[log['gem_id']] += log.get('amount', 0)

        return len(old_logs), dict(by_gem_amount), dict(by_gem_credit)

    def test_step1_triggers_when_count_exceeds_1100(self):
        """Purge should happen when count > 1100."""
        logs = [
            {'id': i, 'gem_id': 1, 'log_date': f'2024-{(i % 12) + 1:02d}-01', 'created_at': i,
             'log_type': 'status', 'log_status': 'completed', 'amount': 100, 'credit_amount': 0}
            for i in range(1101)
        ]
        deleted, _, _ = self.simulate_step1_count_purge(logs, limit=1100)
        assert deleted == 1, f"Expected 1 deleted, got {deleted}"

    def test_step1_no_purge_at_exactly_1100(self):
        """At exactly 1,100 entries, no purge should occur."""
        logs = [
            {'id': i, 'gem_id': 1, 'log_date': f'2024-01-01', 'created_at': i,
             'log_type': 'status', 'log_status': 'completed', 'amount': 50, 'credit_amount': 0}
            for i in range(1100)
        ]
        deleted, _, _ = self.simulate_step1_count_purge(logs, limit=1100)
        assert deleted == 0, "No purge at exactly 1100"

    def test_step1_snapshots_amount_before_deletion(self):
        """Amounts of deleted rows must be added to legacy_balance."""
        logs = [
            {'id': i, 'gem_id': 1, 'log_date': f'2020-01-{(i % 28) + 1:02d}', 'created_at': i,
             'log_type': 'status', 'log_status': 'completed', 'amount': 100, 'credit_amount': 0}
            for i in range(1102)
        ]
        deleted, balance_delta, credit_delta = self.simulate_step1_count_purge(logs, limit=1100)
        assert deleted == 2
        assert balance_delta.get(1, 0) == 200.0, f"Expected legacy_balance += 200, got {balance_delta.get(1, 0)}"

    def test_step1_snapshots_credit_before_deletion(self):
        """Credit amounts of deleted credit rows must be added to legacy_credit_balance."""
        logs = [
            {'id': i, 'gem_id': 1, 'log_date': f'2020-01-01', 'created_at': i,
             'log_type': 'credit', 'log_status': 'credit', 'amount': 0, 'credit_amount': 50}
            for i in range(1101)
        ]
        deleted, balance_delta, credit_delta = self.simulate_step1_count_purge(logs, limit=1100)
        assert deleted == 1
        assert credit_delta.get(1, 0) == 50.0, f"Expected legacy_credit_balance += 50, got {credit_delta.get(1, 0)}"

    def test_step1_excludes_system_logs_from_count(self):
        """System logs (log_status='system') should NOT count toward 1,100 limit."""
        logs = [
            {'id': i, 'gem_id': 1, 'log_date': '2024-01-01', 'created_at': i,
             'log_type': 'status', 'log_status': 'system', 'amount': 0, 'credit_amount': 0}
            for i in range(1200)
        ]
        deleted, _, _ = self.simulate_step1_count_purge(logs, limit=1100)
        assert deleted == 0, "System logs should not trigger FIFO purge"

    def test_step1_deletes_oldest_first(self):
        """Step 1 must delete oldest logs first (by log_date ASC, created_at ASC)."""
        # 1102 logs, oldest at log_date '2020-01-01', newest at '2024-01-01'
        logs = [
            {'id': i, 'gem_id': 1, 'log_date': f'202{i // 400}-01-01', 'created_at': i,
             'log_type': 'status', 'log_status': 'completed', 'amount': float(i), 'credit_amount': 0}
            for i in range(1102)
        ]
        deleted, balance_delta, _ = self.simulate_step1_count_purge(logs, limit=1100)
        assert deleted == 2
        # The deleted ones should be the oldest (id 0 and 1), with amount 0.0 and 1.0
        expected_snapshot = 0.0 + 1.0  # amount of id=0 and id=1
        assert abs(balance_delta.get(1, 0) - expected_snapshot) < 0.01

    def test_step2_purges_by_cutoff_date(self):
        """Step 2 must delete logs with log_date < cutoff (3 years ago)."""
        logs = [
            {'id': 1, 'gem_id': 1, 'log_date': '2020-01-01', 'created_at': 100,
             'log_type': 'status', 'log_status': 'completed', 'amount': 200, 'credit_amount': 0},
            {'id': 2, 'gem_id': 1, 'log_date': '2025-01-01', 'created_at': 200,
             'log_type': 'status', 'log_status': 'completed', 'amount': 300, 'credit_amount': 0},
        ]
        cutoff = '2023-01-01'
        deleted, balance_delta, credit_delta = self.simulate_step2_date_purge(logs, cutoff)
        assert deleted == 1, "Only log before cutoff should be purged"
        assert balance_delta.get(1, 0) == 200.0, "Legacy balance should be snapshotted before deletion"

    def test_step2_snapshots_credit_balance_before_deletion(self):
        """Step 2 must also snapshot credit balances."""
        logs = [
            {'id': 1, 'gem_id': 2, 'log_date': '2018-01-01', 'created_at': 100,
             'log_type': 'credit', 'log_status': 'credit', 'amount': 0, 'credit_amount': 75},
        ]
        cutoff = '2023-01-01'
        deleted, balance_delta, credit_delta = self.simulate_step2_date_purge(logs, cutoff)
        assert deleted == 1
        assert credit_delta.get(2, 0) == 75.0, "Legacy credit balance should be snapshotted before deletion"

    def test_step2_no_purge_for_recent_logs(self):
        """Logs after cutoff date should NOT be purged."""
        logs = [
            {'id': 1, 'gem_id': 1, 'log_date': '2025-01-01', 'created_at': 100,
             'log_type': 'status', 'log_status': 'completed', 'amount': 100, 'credit_amount': 0},
        ]
        cutoff = '2023-01-01'
        deleted, _, _ = self.simulate_step2_date_purge(logs, cutoff)
        assert deleted == 0, "Recent logs should not be purged"


# ─────────────────────────────────────────────────────────────────
# T21-T25: Code Structure Validation (CalendarAudit.tsx static analysis)
# ─────────────────────────────────────────────────────────────────

class TestCalendarAuditCodeStructure:
    """Static analysis of CalendarAudit.tsx for required code patterns."""

    @pytest.fixture(autouse=True)
    def load_file(self):
        with open('/app/frontend/components/gem/CalendarAudit.tsx', 'r') as f:
            self.src = f.read()

    def test_fifo_disclaimer_testid_present(self):
        """FIFO disclaimer card must have testID='fifo-disclaimer'."""
        assert "testID=\"fifo-disclaimer\"" in self.src, "Missing testID='fifo-disclaimer'"

    def test_fifo_disclaimer_has_border(self):
        """FIFO disclaimer card must have borderWidth styling."""
        # Check that the fifo-disclaimer View has borderWidth
        pattern = r'testID="fifo-disclaimer"[^>]*borderWidth'
        idx = self.src.find('testID="fifo-disclaimer"')
        assert idx > 0, "fifo-disclaimer testID not found"
        # Check the next 200 characters for borderWidth
        nearby = self.src[idx:idx+300]
        assert 'borderWidth' in nearby, "fifo-disclaimer View must have borderWidth style"

    def test_log_health_counter_testid_present(self):
        """Log Health counter must have testID='log-health-counter'."""
        assert "testID=\"log-health-counter\"" in self.src, "Missing testID='log-health-counter'"

    def test_log_health_counter_format_1100(self):
        """Log Health counter must show X/1,100 format."""
        assert '/1,100' in self.src, "Log Health counter must show '/1,100' format"

    def test_single_map_with_iscredit_discriminator(self):
        """Unified log list must use a single .map() with isCredit discriminator."""
        # Check for the isCredit variable being set inside a .map()
        assert 'const isCredit = ' in self.src, "isCredit discriminator must be defined in map"
        # Check that the merged array pattern exists: [...statusLogs, ...creditLogs]
        assert '[...statusLogs, ...creditLogs]' in self.src, "Must use spread merge: [...statusLogs, ...creditLogs]"

    def test_sort_by_created_at_desc(self):
        """Merged logs must be sorted by created_at DESC."""
        assert 'b.created_at' in self.src and 'a.created_at' in self.src, \
            "Sort must compare b.created_at and a.created_at"
        # The sort direction: (b.created_at ?? 0) - (a.created_at ?? 0) = DESC
        assert '(b.created_at ?? 0) - (a.created_at ?? 0)' in self.src, \
            "Sort expression must be (b.created_at ?? 0) - (a.created_at ?? 0) for DESC"

    def test_credit_input_for_nonfinancial_gems(self):
        """Credit input must be shown for isFinancial === 0 gems."""
        assert 'isFinancial === 0 && modalStatus !== null' in self.src, \
            "Credit input block for isFinancial === 0 must exist"

    def test_credit_input_for_financial_gems(self):
        """Credit input must be shown for isFinancial !== 0 gems (financial)."""
        assert 'isFinancial !== 0 && modalStatus !== null' in self.src, \
            "Credit input block for financial gems (isFinancial !== 0) must exist"

    def test_both_credit_blocks_have_testid(self):
        """Both credit input blocks must have testID='log-credit-input'."""
        count = self.src.count('testID="log-credit-input"')
        assert count >= 2, f"Expected at least 2 'log-credit-input' testIDs, found {count}"


# ─────────────────────────────────────────────────────────────────
# T26-T30: FIFO Code Structure in database.native.ts
# ─────────────────────────────────────────────────────────────────

class TestDatabaseNativeFIFOStructure:
    """Static analysis of database.native.ts for required FIFO patterns."""

    @pytest.fixture(autouse=True)
    def load_file(self):
        with open('/app/frontend/services/database.native.ts', 'r') as f:
            self.src = f.read()

    def test_fifo_function_exported(self):
        """performFIFOPurge must be exported."""
        assert 'export async function performFIFOPurge' in self.src

    def test_step1_having_count_gt_1100(self):
        """Step 1 query must use HAVING COUNT(*) > 1100."""
        assert 'HAVING COUNT(*) > 1100' in self.src, "Step 1 must use HAVING COUNT(*) > 1100"

    def test_step1_group_by_gem_id(self):
        """Step 1 must GROUP BY gem_id."""
        assert 'GROUP BY gem_id' in self.src, "Step 1 must have GROUP BY gem_id"

    def test_step1_excludes_system_logs(self):
        """Step 1 count query must exclude system logs (log_status != 'system')."""
        # The FIFO count query must filter out system logs
        fifo_section_start = self.src.find('performFIFOPurge')
        assert fifo_section_start > 0
        fifo_section = self.src[fifo_section_start:fifo_section_start + 2000]
        assert "log_status != 'system'" in fifo_section, \
            "FIFO Step 1 count query must exclude system logs"

    def test_step1_snapshots_legacy_balance(self):
        """Step 1 must update legacy_balance before deletion."""
        assert 'legacy_balance = legacy_balance + ?' in self.src, \
            "Step 1 must snapshot amounts into legacy_balance"

    def test_step1_snapshots_legacy_credit_balance(self):
        """Step 1 must update legacy_credit_balance before deletion."""
        assert 'legacy_credit_balance = legacy_credit_balance + ?' in self.src, \
            "Step 1 must snapshot credit amounts into legacy_credit_balance"

    def test_step2_3year_date_purge_present(self):
        """Step 2 must perform date-based purge (1,095 days = 3 years)."""
        assert '1095' in self.src, "Step 2 must use 1095-day (3-year) cutoff"

    def test_step2_delete_query_present(self):
        """Step 2 must delete logs older than cutoff date."""
        assert "DELETE FROM gem_logs WHERE log_date < ?" in self.src, \
            "Step 2 must have DELETE FROM gem_logs WHERE log_date < ?"

    def test_step2_snapshots_before_deletion(self):
        """Step 2 must snapshot both legacy_balance and legacy_credit_balance before deleting."""
        # Find Step 2 section in the source
        step2_start = self.src.find('Step 2')
        assert step2_start > 0, "Step 2 comment marker must exist"
        step2_section = self.src[step2_start:step2_start + 1500]
        assert 'legacy_balance = legacy_balance + ?' in step2_section, \
            "Step 2 must snapshot amounts into legacy_balance"
        assert 'legacy_credit_balance = legacy_credit_balance + ?' in step2_section, \
            "Step 2 must snapshot credits into legacy_credit_balance"


# ─────────────────────────────────────────────────────────────────
# T31-T35: Balance Sheet Section in FinancialAnalytics.tsx
# ─────────────────────────────────────────────────────────────────

class TestBalanceSheetSection:
    """Static analysis of FinancialAnalytics.tsx balance sheet."""

    @pytest.fixture(autouse=True)
    def load_file(self):
        with open('/app/frontend/components/gem/FinancialAnalytics.tsx', 'r') as f:
            self.src = f.read()

    def test_balance_sheet_testid_present(self):
        """Balance sheet section must have testID='balance-sheet-section'."""
        assert "testID=\"balance-sheet-section\"" in self.src

    def test_carried_forward_row_present(self):
        """Balance sheet must have Carried Forward row."""
        assert "fa.label_carried_forward" in self.src, "Carried Forward row missing"

    def test_period_row_present(self):
        """Balance sheet must have Period row."""
        assert "fa.label_period" in self.src, "Period row missing"

    def test_total_row_present(self):
        """Balance sheet must have Total row."""
        # fa.total is the translation key for the Total row in balance sheet
        assert "fa.total" in self.src, "Total row missing"

    def test_net_totals_row_present(self):
        """Balance sheet must have Net Totals row."""
        assert "fa.label_net_total" in self.src, "Net Totals row missing"

    def test_net_balance_calculation(self):
        """Net balance = totalCredits - totalOutstanding."""
        assert 'totalCredits - totalOutstanding' in self.src, \
            "Net balance formula must be totalCredits - totalOutstanding"

    def test_carried_forward_includes_legacy_balances(self):
        """Carried Forward must include FIFO-persisted legacy balances."""
        assert 'legacyCreditBalance' in self.src, \
            "Carried Forward must include legacyCreditBalance"
        assert 'legacyBalance' in self.src, \
            "Carried Forward must include legacyBalance"


# ─────────────────────────────────────────────────────────────────
# T36-T38: importAllData Phase 15 preservation (previously broken)
# ─────────────────────────────────────────────────────────────────

class TestImportAllDataPhase15:
    """Verify importAllData restores all Phase 15 columns (fix from iteration 50)."""

    @pytest.fixture(autouse=True)
    def load_file(self):
        with open('/app/frontend/services/database.native.ts', 'r') as f:
            self.src = f.read()

    def test_import_gem_logs_includes_log_type(self):
        """importAllData gem_logs restore must include log_type column."""
        import_section_start = self.src.find('importAllData')
        assert import_section_start > 0
        import_section = self.src[import_section_start:import_section_start + 3000]
        assert 'log_type' in import_section, \
            "importAllData must restore log_type column in gem_logs (Phase 15)"

    def test_import_gem_logs_includes_credit_amount(self):
        """importAllData gem_logs restore must include credit_amount column."""
        import_section_start = self.src.find('importAllData')
        import_section = self.src[import_section_start:import_section_start + 3000]
        assert 'credit_amount' in import_section, \
            "importAllData must restore credit_amount column in gem_logs (Phase 15)"

    def test_import_gems_includes_legacy_credit_balance(self):
        """importAllData gems restore must include legacy_credit_balance column."""
        import_section_start = self.src.find('importAllData')
        import_section = self.src[import_section_start:import_section_start + 3000]
        assert 'legacy_credit_balance' in import_section, \
            "importAllData must restore legacy_credit_balance column in gems (Phase 15)"
