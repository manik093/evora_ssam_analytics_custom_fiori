sap.ui.define([], function () {
    "use strict";

    /*
     * ValueHelpMapper – pure preparation of the filter bar value helps. Input rows are never changed.
     */

    var GRANULARITY_ORDER = { D: 1, W: 2, M: 3, Q: 4 };

    /* New array sorted day, week, month, quarter; unknown granularities last. */
    function sortGranularities(aRows) {
        return (aRows || []).slice().sort(function (a, b) {
            return (GRANULARITY_ORDER[a.Granularity] || 9) - (GRANULARITY_ORDER[b.Granularity] || 9);
        });
    }

    /*
     * The Technician set has one row per user and application, so MobileUser can repeat.
     * Duplicate keys break MultiComboBox selection/tokens, so keep one entry per user and fall back
     * to the user id when no name is available (an empty text renders an empty token).
     * Returns new objects sorted by name; rows without MobileUser are dropped.
     */
    function uniqueTechnicians(aRows) {
        var mSeen = {};
        var aTechs = [];
        (aRows || []).forEach(function (t) {
            if (!t.MobileUser || mSeen[t.MobileUser]) { return; }
            mSeen[t.MobileUser] = true;
            aTechs.push(Object.assign({}, t, { TechnicianName: t.TechnicianName || t.MobileUser }));
        });
        aTechs.sort(function (a, b) { return a.TechnicianName.localeCompare(b.TechnicianName); });
        return aTechs;
    }

    return { sortGranularities: sortGranularities, uniqueTechnicians: uniqueTechnicians };
});
