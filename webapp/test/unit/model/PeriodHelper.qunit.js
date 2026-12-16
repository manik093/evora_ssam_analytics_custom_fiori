/* QUnit tests for PeriodHelper – every row of the examples table in the filter handover. */
sap.ui.define([
    "evora/ssamanalyticstool/model/PeriodHelper"
], function (PeriodHelper) {
    "use strict";

    var D = function (y, m, d) { return new Date(y, m - 1, d); };   // m is 1-based here

    /* [label, today, type, custom, period, previous, lastYear] */
    var EXAMPLES = [
        ["Tue 15 Dec 2026 Today", D(2026, 12, 15), "TODAY", null, "15 Dec 2026", "14 Dec 2026", "15 Dec 2025"],
        ["Tue 15 Dec 2026 This Week", D(2026, 12, 15), "THIS_WEEK", null, "14 Dec 2026 – 15 Dec 2026", "07 Dec 2026 – 08 Dec 2026", "15 Dec 2025 – 16 Dec 2025"],
        ["Tue 15 Dec 2026 This Month", D(2026, 12, 15), "THIS_MONTH", null, "01 Dec 2026 – 15 Dec 2026", "01 Nov 2026 – 15 Nov 2026", "01 Dec 2025 – 15 Dec 2025"],
        ["Tue 15 Dec 2026 This Quarter", D(2026, 12, 15), "THIS_QUARTER", null, "01 Oct 2026 – 15 Dec 2026", "01 Jul 2026 – 15 Sep 2026", "01 Oct 2025 – 15 Dec 2025"],
        ["Tue 15 Dec 2026 This Year", D(2026, 12, 15), "THIS_YEAR", null, "01 Jan 2026 – 15 Dec 2026", "01 Jan 2025 – 15 Dec 2025", "01 Jan 2025 – 15 Dec 2025"],
        ["Tue 15 Dec 2026 Custom 01-10 Dec", D(2026, 12, 15), "CUSTOM", { start: D(2026, 12, 1), end: D(2026, 12, 10) }, "01 Dec 2026 – 10 Dec 2026", "21 Nov 2026 – 30 Nov 2026", "01 Dec 2025 – 10 Dec 2025"],
        ["Tue 15 Dec 2026 Custom 10-31 Dec (end capped)", D(2026, 12, 15), "CUSTOM", { start: D(2026, 12, 10), end: D(2026, 12, 31) }, "10 Dec 2026 – 15 Dec 2026", "04 Dec 2026 – 09 Dec 2026", "10 Dec 2025 – 15 Dec 2025"],
        ["Mon 1 Mar 2027 This Week", D(2027, 3, 1), "THIS_WEEK", null, "01 Mar 2027", "22 Feb 2027", "02 Mar 2026"],
        ["Wed 31 Mar 2027 This Month", D(2027, 3, 31), "THIS_MONTH", null, "01 Mar 2027 – 31 Mar 2027", "01 Feb 2027 – 28 Feb 2027", "01 Mar 2026 – 31 Mar 2026"],
        ["Fri 1 Jan 2027 This Week", D(2027, 1, 1), "THIS_WEEK", null, "28 Dec 2026 – 01 Jan 2027", "21 Dec 2026 – 25 Dec 2026", "29 Dec 2025 – 02 Jan 2026"],
        ["Wed 30 Jun 2027 This Month", D(2027, 6, 30), "THIS_MONTH", null, "01 Jun 2027 – 30 Jun 2027", "01 May 2027 – 31 May 2027", "01 Jun 2026 – 30 Jun 2026"],
        ["Wed 30 Jun 2027 This Quarter", D(2027, 6, 30), "THIS_QUARTER", null, "01 Apr 2027 – 30 Jun 2027", "01 Jan 2027 – 31 Mar 2027", "01 Apr 2026 – 30 Jun 2026"],
        ["Thu 29 Feb 2028 Today", D(2028, 2, 29), "TODAY", null, "29 Feb 2028", "28 Feb 2028", "28 Feb 2027"],
        ["Thu 29 Feb 2028 This Month", D(2028, 2, 29), "THIS_MONTH", null, "01 Feb 2028 – 29 Feb 2028", "01 Jan 2028 – 31 Jan 2028", "01 Feb 2027 – 28 Feb 2027"]
    ];

    QUnit.module("PeriodHelper");

    EXAMPLES.forEach(function (e) {
        QUnit.test(e[0], function (assert) {
            var oPeriod = PeriodHelper.getPeriod(e[2], e[1], e[3]);
            assert.strictEqual(PeriodHelper.fmtRange(oPeriod), e[4], "Period");
            assert.strictEqual(PeriodHelper.fmtRange(PeriodHelper.getComparison(e[2], oPeriod, "PREVIOUS")), e[5], "Previous Period");
            assert.strictEqual(PeriodHelper.fmtRange(PeriodHelper.getComparison(e[2], oPeriod, "LAST_YEAR")), e[6], "Same Period Last Year");
        });
    });

    QUnit.test("No Comparison returns null and the dash placeholder", function (assert) {
        var oPeriod = PeriodHelper.getPeriod("THIS_MONTH", D(2026, 12, 15));
        assert.strictEqual(PeriodHelper.getComparison("THIS_MONTH", oPeriod, "NONE"), null);
        assert.strictEqual(PeriodHelper.fmtRange(null), "-- --- ---- – -- --- ----");
    });

    QUnit.test("Custom range with start after end is invalid", function (assert) {
        assert.strictEqual(PeriodHelper.getPeriod("CUSTOM", D(2026, 12, 15), { start: D(2026, 12, 10), end: D(2026, 12, 5) }), null);
        assert.strictEqual(PeriodHelper.getPeriod("CUSTOM", D(2026, 12, 15), null), null);
    });

    QUnit.test("toEdmDate uses local date parts", function (assert) {
        assert.strictEqual(PeriodHelper.toEdmDate(new Date(2026, 0, 5)), "2026-01-05");
        assert.strictEqual(PeriodHelper.toEdmDate(new Date(2026, 11, 15)), "2026-12-15");
    });
});
