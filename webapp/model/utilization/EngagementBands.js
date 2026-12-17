sap.ui.define([], function () {
    "use strict";

    /*
     * EngagementBands – pure engagement band logic (Highly active / Regular / Occasional / Inactive).
     */

    var BAND_COLORS = ["#36A41D", "#1873B4", "#E9A23B", "#D20A0A"];

    /* Minimum active days for "Highly active" and "Regular" (Regular needs at least 1 day). */
    function limits(workingDays, highRatio, regularRatio) {
        return {
            highMin: Math.ceil(highRatio * workingDays),
            regMin: Math.max(Math.ceil(regularRatio * workingDays), 1)
        };
    }

    function bandOf(days, oLimits) {
        if (days <= 0) { return "Inactive"; }
        if (days >= oLimits.highMin) { return "Highly active"; }
        if (days >= oLimits.regMin) { return "Regular"; }
        return "Occasional";
    }

    function emptyCounts() {
        return { "Highly active": 0, "Regular": 0, "Occasional": 0, "Inactive": 0 };
    }

    /* "3 days", "1 day", "2–5 days" or "–" for an empty range. */
    function rangeText(lo, hi) {
        if (hi < lo) { return "–"; }
        return lo === hi ? lo + " day" + (lo === 1 ? "" : "s") : lo + "–" + hi + " days";
    }

    /* Rows for the donut chart and its legend. */
    function buildBands(mCounts, oLimits, workingDays) {
        return [
            { band: "Highly active", count: mCounts["Highly active"], range: oLimits.highMin + "+ of " + workingDays + " days", color: BAND_COLORS[0] },
            { band: "Regular", count: mCounts["Regular"], range: rangeText(oLimits.regMin, oLimits.highMin - 1), color: BAND_COLORS[1] },
            { band: "Occasional", count: mCounts["Occasional"], range: rangeText(1, oLimits.regMin - 1), color: BAND_COLORS[2] },
            { band: "Inactive", count: mCounts["Inactive"], range: "0 days", color: BAND_COLORS[3] }
        ];
    }

    function bandNote(highRatio, regularRatio) {
        return "Band limits are set in the app configuration (default " +
            Math.round(highRatio * 100) + " % / " + Math.round(regularRatio * 100) + " % of working days).";
    }

    return {
        BAND_COLORS: BAND_COLORS,
        limits: limits,
        bandOf: bandOf,
        emptyCounts: emptyCounts,
        rangeText: rangeText,
        buildBands: buildBands,
        bandNote: bandNote
    };
});
