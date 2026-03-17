"""
CalendarAudit.tsx — 3 fixes verification tests (Iteration 52)
Tests cover:
1. Sort fix: log_date DESC primary, created_at DESC secondary
2. Rolling Outstanding: gemLegacyBalance + costsUpToMonth - gemLegacyCreditBalance - creditsUpToMonth
3. periodCreditsTotal from creditLogs in month
4. Month summary second row only for isFinancial !== 0
5. Rolling outstanding color logic (green <= 0, amber > 0)
6. locale key ca.month_outstanding in en.ts
7. All 15 locale files have month_outstanding key
8. gemLegacyBalance/gemLegacyCreditBalance loaded via getGem in loadData()
9. loadData() fetches 5 items in Promise.all including getGem(gemId)
10. fa.label_credits reused for Credits label
"""

import pytest
import re
import os

CALENDAR_AUDIT_PATH = "/app/frontend/components/gem/CalendarAudit.tsx"
EN_LOCALE_PATH = "/app/frontend/i18n/locales/en.ts"
LOCALES_DIR = "/app/frontend/i18n/locales"

LOCALE_FILES = [
    "ar.ts", "bn.ts", "de.ts", "en.ts", "es.ts", "fr.ts", "hi.ts",
    "ja.ts", "ko.ts", "mr.ts", "pt.ts", "ru.ts", "ta.ts", "te.ts", "zh.ts"
]

def read_file(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


# ── Fix 1: Sort comparator ──────────────────────────────────────────────────

class TestSortFix:
    """Sort: log_date DESC primary, created_at DESC secondary"""

    def test_sort_primary_checks_log_date_not_equal(self):
        """Sort comparator checks b.log_date !== a.log_date first (primary key)"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "b.log_date !== a.log_date" in content, \
            "Sort comparator must check b.log_date !== a.log_date as primary key"

    def test_sort_primary_uses_localecompare(self):
        """Primary sort uses localeCompare for date string comparison (DESC)"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "b.log_date.localeCompare(a.log_date)" in content, \
            "Primary sort must use b.log_date.localeCompare(a.log_date) for DESC order"

    def test_sort_secondary_uses_created_at(self):
        """Secondary sort falls back to created_at DESC"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "(b.created_at ?? 0) - (a.created_at ?? 0)" in content, \
            "Secondary sort must use (b.created_at ?? 0) - (a.created_at ?? 0)"

    def test_sort_comment_indicates_date_chronology(self):
        """Sort block has a comment indicating log_date DESC (date chronology)"""
        content = read_file(CALENDAR_AUDIT_PATH)
        # Looking for any comment near the sort indicating log_date DESC behavior
        assert "log_date DESC" in content or "newest date first" in content or \
               "date chronology" in content or "actual log date descending" in content, \
            "Sort block should be documented with a comment about log_date DESC"

    def test_sort_on_merged_status_credit_logs(self):
        """Sort is applied to merged [...statusLogs, ...creditLogs] array"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "[...statusLogs, ...creditLogs]" in content, \
            "Sort must operate on [...statusLogs, ...creditLogs] merged array"

    def test_sort_logic_simulation(self):
        """Simulate sort: a Mar 8 entry (edited recently) stays at Mar 8, not top"""
        logs = [
            {"log_date": "2025-03-10", "created_at": 1741600000},
            {"log_date": "2025-03-08", "created_at": 1741700000},  # edited LATER but older date
            {"log_date": "2025-03-09", "created_at": 1741550000},
        ]

        def sort_key(a, b):
            # Replicate the actual comparator from CalendarAudit.tsx
            if b["log_date"] != a["log_date"]:
                return (1 if b["log_date"] > a["log_date"] else -1)
            return (b["created_at"] or 0) - (a["created_at"] or 0)

        import functools
        sorted_logs = sorted(logs, key=functools.cmp_to_key(sort_key))

        # Mar 8 edited most recently BUT should NOT be at top — log_date is primary
        assert sorted_logs[0]["log_date"] == "2025-03-10", \
            "Mar 10 (newest date) should be first, not Mar 8 (recently edited)"
        assert sorted_logs[1]["log_date"] == "2025-03-09", \
            "Mar 9 should be second"
        assert sorted_logs[2]["log_date"] == "2025-03-08", \
            "Mar 8 (recently edited but older date) should be LAST — date is primary sort key"

    def test_sort_secondary_for_same_date(self):
        """For same log_date, most recently edited (created_at DESC) comes first"""
        logs = [
            {"log_date": "2025-03-08", "created_at": 1741600000},  # older created_at
            {"log_date": "2025-03-08", "created_at": 1741700000},  # newer created_at (edited)
        ]

        import functools

        def sort_key(a, b):
            if b["log_date"] != a["log_date"]:
                return (1 if b["log_date"] > a["log_date"] else -1)
            return (b["created_at"] or 0) - (a["created_at"] or 0)

        sorted_logs = sorted(logs, key=functools.cmp_to_key(sort_key))
        assert sorted_logs[0]["created_at"] == 1741700000, \
            "Same date: most recently edited (highest created_at) should be first"


# ── Fix 2: Rolling Outstanding Calculation ──────────────────────────────────

class TestRollingOutstanding:
    """Rolling Outstanding = gemLegacyBalance + costsUpToMonth - gemLegacyCreditBalance - creditsUpToMonth"""

    def test_rolling_outstanding_formula_present(self):
        """Rolling outstanding formula: gemLegacyBalance + costsUpToMonth - gemLegacyCreditBalance - creditsUpToMonth"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "gemLegacyBalance + costsUpToMonth - gemLegacyCreditBalance - creditsUpToMonth" in content, \
            "Rolling outstanding formula must be: gemLegacyBalance + costsUpToMonth - gemLegacyCreditBalance - creditsUpToMonth"

    def test_month_end_str_is_31(self):
        """monthEndStr uses -31 suffix for safe string comparison"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "`${monthKey}-31`" in content or "${monthKey}-31" in content, \
            "monthEndStr must be `${monthKey}-31` for safe string comparison (always > any day in month)"

    def test_costs_up_to_month_filter(self):
        """costsUpToMonth filters non-credit, completed logs where log_date <= monthEndStr"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "costsUpToMonth" in content, "costsUpToMonth variable must exist"
        # Check it uses completed filter
        assert "log_status === 'completed'" in content or "log_status==='completed'" in content, \
            "costsUpToMonth must only include completed status logs"

    def test_credits_up_to_month_filter(self):
        """creditsUpToMonth filters credit-type logs where log_date <= monthEndStr"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "creditsUpToMonth" in content, "creditsUpToMonth variable must exist"

    def test_rolling_outstanding_uses_round_currency(self):
        """Rolling outstanding is wrapped in roundCurrency()"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "roundCurrency(gemLegacyBalance" in content, \
            "rollingOutstanding must be wrapped in roundCurrency()"

    def test_rolling_outstanding_formula_simulation(self):
        """Simulate rolling outstanding calculation with known values"""
        def round_currency(val):
            return round(val, 2)

        # Test case 1: no legacy, costs only
        legacy_balance = 0
        legacy_credit_balance = 0
        costs_up_to_month = 500.0
        credits_up_to_month = 200.0
        result = round_currency(legacy_balance + costs_up_to_month - legacy_credit_balance - credits_up_to_month)
        assert result == 300.0, f"Expected 300.0, got {result}"

        # Test case 2: with legacy balances
        legacy_balance = 100.0
        legacy_credit_balance = 50.0
        costs_up_to_month = 400.0
        credits_up_to_month = 150.0
        result = round_currency(legacy_balance + costs_up_to_month - legacy_credit_balance - credits_up_to_month)
        assert result == 300.0, f"Expected 300.0, got {result}"

        # Test case 3: surplus (credits > costs) → negative outstanding
        legacy_balance = 0
        legacy_credit_balance = 0
        costs_up_to_month = 100.0
        credits_up_to_month = 200.0
        result = round_currency(legacy_balance + costs_up_to_month - legacy_credit_balance - credits_up_to_month)
        assert result == -100.0, f"Expected -100.0 (surplus/green), got {result}"

    def test_month_end_str_is_safe_comparison(self):
        """monthEndStr = YYYY-MM-31 is always >= any day in the month (string compare)"""
        month_key = "2025-02"
        month_end_str = f"{month_key}-31"
        # All days in Feb 2025
        feb_days = [f"2025-02-{str(d).zfill(2)}" for d in range(1, 29)]
        for day in feb_days:
            assert day <= month_end_str, \
                f"{day} should be <= {month_end_str} (monthEndStr safe comparison)"


# ── Fix 3: periodCreditsTotal ────────────────────────────────────────────────

class TestPeriodCreditsTotal:
    """periodCreditsTotal = sum of credit_amount from creditLogs in the month"""

    def test_period_credits_formula_present(self):
        """periodCreditsTotal is computed from creditLogs.credit_amount"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "periodCreditsTotal" in content, "periodCreditsTotal variable must exist"
        assert "creditLogs.reduce" in content, \
            "periodCreditsTotal must use creditLogs.reduce()"
        assert "credit_amount" in content, \
            "periodCreditsTotal must sum credit_amount field"

    def test_period_credits_simulation(self):
        """Simulate periodCreditsTotal calculation"""
        def round_currency(val):
            return round(val, 2)

        credit_logs = [
            {"credit_amount": 50.0},
            {"credit_amount": 30.0},
            {"credit_amount": -10.0},
        ]
        period_credits_total = round_currency(sum(l["credit_amount"] for l in credit_logs))
        assert period_credits_total == 70.0, f"Expected 70.0, got {period_credits_total}"

    def test_period_credits_from_month_only(self):
        """periodCreditsTotal uses creditLogs (already filtered to current month)"""
        content = read_file(CALENDAR_AUDIT_PATH)
        # creditLogs = monthLogs.filter(l => (l.log_type ?? 'status') === 'credit');
        # periodCreditsTotal = roundCurrency(creditLogs.reduce(...))
        assert "creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0)" in content, \
            "periodCreditsTotal must use creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0))"

    def test_period_credits_uses_round_currency(self):
        """periodCreditsTotal is wrapped in roundCurrency()"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "roundCurrency(creditLogs.reduce" in content, \
            "periodCreditsTotal must be wrapped in roundCurrency()"


# ── Fix 4: Month Summary Second Row isFinancial ─────────────────────────────

class TestMonthSummaryFinancialRow:
    """Second row visible only for isFinancial !== 0 gems"""

    def test_second_row_conditional_is_financial(self):
        """Month summary second row wrapped in {isFinancial !== 0 && (...)}"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "isFinancial !== 0 && (" in content, \
            "Second row must be conditionally rendered with {isFinancial !== 0 && (...)}"

    def test_second_row_shows_period_credits(self):
        """Second row renders periodCreditsTotal"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "periodCreditsTotal" in content, \
            "Second row must show periodCreditsTotal"

    def test_second_row_shows_rolling_outstanding(self):
        """Second row renders rollingOutstanding"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "rollingOutstanding" in content, \
            "Second row must show rollingOutstanding"


# ── Fix 5: Rolling Outstanding Color ────────────────────────────────────────

class TestRollingOutstandingColor:
    """Green (#22C55E) when <= 0 (surplus), amber (#F59E0B) when > 0 (owed)"""

    def test_color_green_when_lte_zero(self):
        """Color is green (#22C55E) when rollingOutstanding <= 0"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "rollingOutstanding <= 0 ? '#22C55E' : '#F59E0B'" in content, \
            "Color must be #22C55E when rollingOutstanding <= 0, #F59E0B when > 0"

    def test_color_amber_when_gt_zero(self):
        """Color is amber (#F59E0B) when rollingOutstanding > 0"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "#F59E0B" in content, \
            "Amber color #F59E0B must be used for outstanding > 0"

    def test_color_logic_simulation(self):
        """Simulate color logic for various outstanding values"""
        def get_color(rolling_outstanding):
            return '#22C55E' if rolling_outstanding <= 0 else '#F59E0B'

        assert get_color(-100) == '#22C55E', "Negative outstanding → green (surplus)"
        assert get_color(0) == '#22C55E', "Zero outstanding → green (fully paid)"
        assert get_color(0.01) == '#F59E0B', "Positive outstanding → amber (owed)"
        assert get_color(500) == '#F59E0B', "Large positive outstanding → amber"


# ── Fix 6: locale key ca.month_outstanding in en.ts ────────────────────────

class TestLocaleKeyEnglish:
    """ca.month_outstanding key exists in en.ts"""

    def test_month_outstanding_key_in_en_ts(self):
        """en.ts has ca.month_outstanding key"""
        content = read_file(EN_LOCALE_PATH)
        assert "month_outstanding" in content, \
            "en.ts must have month_outstanding key in ca section"

    def test_month_outstanding_value_in_en_ts(self):
        """en.ts ca.month_outstanding has a non-empty string value"""
        content = read_file(EN_LOCALE_PATH)
        match = re.search(r"month_outstanding:\s*'([^']+)'", content)
        assert match, "month_outstanding must have a string value"
        assert len(match.group(1)) > 0, "month_outstanding value must not be empty"
        assert match.group(1) == "Outstanding", \
            f"Expected 'Outstanding', got '{match.group(1)}'"

    def test_month_outstanding_is_in_ca_section(self):
        """ca.month_outstanding is inside the ca: {} section"""
        content = read_file(EN_LOCALE_PATH)
        # Find ca: { ... } section
        ca_match = re.search(r'ca:\s*\{([^}]+(?:\{[^}]*\}[^}]*)*)\}', content, re.DOTALL)
        assert ca_match, "Must find ca: {} section in en.ts"
        ca_content = ca_match.group(1)
        assert "month_outstanding" in ca_content, \
            "month_outstanding must be inside the ca: {} section"


# ── Fix 7: All 15 locale files have month_outstanding ───────────────────────

class TestAllLocalesMonthOutstanding:
    """All 15 locale files have ca.month_outstanding key"""

    @pytest.mark.parametrize("filename", LOCALE_FILES)
    def test_locale_file_has_month_outstanding(self, filename):
        """Each locale file must contain month_outstanding key"""
        path = os.path.join(LOCALES_DIR, filename)
        assert os.path.exists(path), f"Locale file {filename} must exist"
        content = read_file(path)
        assert "month_outstanding" in content, \
            f"{filename} must have month_outstanding key"

    def test_all_15_locale_files_present(self):
        """Exactly 15 locale files exist"""
        existing = [f for f in LOCALE_FILES
                    if os.path.exists(os.path.join(LOCALES_DIR, f))]
        assert len(existing) == 15, \
            f"Expected 15 locale files, found {len(existing)}: {existing}"

    def test_month_outstanding_has_value_in_all_locales(self):
        """Each locale file's month_outstanding has a non-empty string value"""
        for filename in LOCALE_FILES:
            path = os.path.join(LOCALES_DIR, filename)
            content = read_file(path)
            match = re.search(r"month_outstanding:\s*'([^']*)'", content)
            assert match, f"{filename}: month_outstanding must have a string value"
            assert len(match.group(1)) > 0, \
                f"{filename}: month_outstanding value must not be empty"


# ── Fix 8: gemLegacyBalance/gemLegacyCreditBalance state loading ────────────

class TestGemLegacyBalanceState:
    """gemLegacyBalance and gemLegacyCreditBalance loaded via getGem in loadData()"""

    def test_gem_legacy_balance_state(self):
        """gemLegacyBalance state variable declared with useState(0)"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "gemLegacyBalance" in content, "gemLegacyBalance state must exist"
        assert "useState(0)" in content, "gemLegacyBalance initialized to 0"

    def test_gem_legacy_credit_balance_state(self):
        """gemLegacyCreditBalance state variable declared"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "gemLegacyCreditBalance" in content, \
            "gemLegacyCreditBalance state must exist"

    def test_set_gem_legacy_balance_from_gem_meta(self):
        """setGemLegacyBalance called with gemMeta.legacy_balance"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "setGemLegacyBalance(gemMeta.legacy_balance ?? 0)" in content, \
            "setGemLegacyBalance must be called with gemMeta.legacy_balance ?? 0"

    def test_set_gem_legacy_credit_balance_from_gem_meta(self):
        """setGemLegacyCreditBalance called with gemMeta.legacy_credit_balance"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "setGemLegacyCreditBalance((gemMeta as any).legacy_credit_balance ?? 0)" in content, \
            "setGemLegacyCreditBalance must be set from gemMeta.legacy_credit_balance ?? 0"

    def test_gem_legacy_balance_guarded_by_gem_meta_check(self):
        """Legacy balance setters are guarded by if (gemMeta) check"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "if (gemMeta)" in content, \
            "Legacy balance setters must be inside if (gemMeta) guard"


# ── Fix 9: loadData() Promise.all with 5 items ──────────────────────────────

class TestLoadDataPromiseAll:
    """loadData() fetches 5 items in Promise.all including getGem(gemId)"""

    def test_promise_all_has_5_items(self):
        """Promise.all destructures exactly 5 items [l, a, allL, cnt, gemMeta]"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "[l, a, allL, cnt, gemMeta]" in content, \
            "Promise.all must destructure exactly 5 items: [l, a, allL, cnt, gemMeta]"

    def test_promise_all_includes_get_gem(self):
        """Promise.all includes getGem(gemId) call"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "getGem(gemId)" in content, \
            "Promise.all must include getGem(gemId)"

    def test_get_gem_import_present(self):
        """getGem is imported from database service"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "import { getGem }" in content or "getGem } from" in content, \
            "getGem must be imported from database service"

    def test_load_data_includes_all_5_fetches(self):
        """loadData Promise.all includes all 5 async calls"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "getLogsForRange(gemId, start, end)" in content, "Must include getLogsForRange"
        assert "getAudit(gemId)" in content, "Must include getAudit"
        assert "getLogsForGem(gemId)" in content, "Must include getLogsForGem"
        assert "getLogCountForGem(gemId)" in content, "Must include getLogCountForGem"
        assert "getGem(gemId)" in content, "Must include getGem"


# ── Fix 10: fa.label_credits reused for Credits label ───────────────────────

class TestFaLabelCreditsReused:
    """fa.label_credits is used for Credits column label (not a new key)"""

    def test_fa_label_credits_used_in_month_summary(self):
        """Month summary Credits label uses t('fa.label_credits')"""
        content = read_file(CALENDAR_AUDIT_PATH)
        assert "t('fa.label_credits')" in content, \
            "Month summary Credits label must use t('fa.label_credits') (reused, not new key)"

    def test_no_new_credits_key_in_ca(self):
        """ca section does NOT have a new 'credits' key (fa.label_credits is reused)"""
        content = read_file(EN_LOCALE_PATH)
        # Find ca: section and check there's no ca.credits key
        ca_match = re.search(r'ca:\s*\{([^}]+(?:\{[^}]*\}[^}]*)*)\}', content, re.DOTALL)
        if ca_match:
            ca_content = ca_match.group(1)
            # There should not be a standalone 'credits:' key in ca section
            # (only month_outstanding was added, fa.label_credits is reused)
            assert "label_credits:" not in ca_content, \
                "ca section must NOT have a new label_credits key (fa.label_credits is reused)"

    def test_fa_label_credits_key_exists(self):
        """fa.label_credits key exists in en.ts"""
        content = read_file(EN_LOCALE_PATH)
        assert "label_credits:" in content, "fa.label_credits key must exist in en.ts"
        match = re.search(r"label_credits:\s*'([^']+)'", content)
        assert match, "fa.label_credits must have a string value"
        assert match.group(1) == "Credits", \
            f"Expected 'Credits', got '{match.group(1)}'"

    def test_fa_label_credits_in_all_15_locales(self):
        """fa.label_credits exists in all 15 locale files"""
        for filename in LOCALE_FILES:
            path = os.path.join(LOCALES_DIR, filename)
            content = read_file(path)
            assert "label_credits:" in content, \
                f"{filename}: fa.label_credits key must exist"
