sap.ui.define([
    "evora/ssamanalyticstool/model/PeriodHelper",
    "evora/ssamanalyticstool/util/DateUtil"
], function (PeriodHelper, DateUtil) {
    "use strict";

    /*
     * FilterCalculator – pure derivation of the filter bar state and of the date range used for loading.
     */

    /*
     * New values for /filter after a change of period type, compare mode or custom dates.
     * fnText(sKey, aArgs, sFallback) returns a translated text. from/to are only included when the period is valid.
     */
    function buildFilterState(sType, sMode, today, oCustom, fnText) {
        var oPeriod = PeriodHelper.getPeriod(sType, today, oCustom);
        var oComp = PeriodHelper.getComparison(sType, oPeriod, sMode);
        var m = { periodType: sType, compare: sMode };
        if (oPeriod) {
            m.from = oPeriod.start;
            m.to = oPeriod.end;
        }
        m.periodState = oPeriod ? "None" : "Error";
        m.comparison = oComp;
        m.comparisonText = PeriodHelper.fmtRange(oComp);

        var sTypeText = fnText("xtit.periodType_" + sType, [], sType);
        m.periodHint = !oPeriod ? "" : sType === "CUSTOM"
            ? fnText("xtit.periodHintCustom", [PeriodHelper.daysBetween(oPeriod.start, oPeriod.end) + 1], "{0} days")
            : fnText("xtit.periodHintFixed", [PeriodHelper.daysBetween(oPeriod.start, oPeriod.end) + 1, sTypeText], "{0} days · set by {1}");
        m.comparisonHint = oComp
            ? fnText("xtit.comparisonHint", [PeriodHelper.daysBetween(oComp.start, oComp.end) + 1], "{0} days")
            : fnText("xtit.notApplicable", [], "Not applicable – no comparison selected");
        return m;
    }

    /*
     * Active date range for loading: start, end (never later than today), today and the comparison
     * period already calculated in the filter (null = no comparison). now = current date/time.
     */
    function range(oFilter, now) {
        var today = DateUtil.startOfDay(now);
        var from = DateUtil.startOfDay(oFilter.from);
        var to = DateUtil.minDate(DateUtil.startOfDay(oFilter.to), today);
        var c = oFilter.comparison;
        return { from: from, to: to, today: today, prev: c ? { from: c.start, to: c.end } : null };
    }

    /* Short text naming the compared dates, e.g. "vs. 01 Nov 2026 – 15 Nov 2026"; "" without comparison. */
    function compareLabel(oPrev) {
        return oPrev ? "vs. " + PeriodHelper.fmtRange({ start: oPrev.from, end: oPrev.to }) : "";
    }

    /* Filter criteria passed to the services. */
    function criteria(oFilter) {
        return { apps: oFilter.apps, techs: oFilter.techs };
    }

    return { buildFilterState: buildFilterState, range: range, compareLabel: compareLabel, criteria: criteria };
});
