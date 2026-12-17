sap.ui.define([
    "evora/ssamanalyticstool/util/DateUtil",
    "evora/ssamanalyticstool/model/utilization/Format"
], function (DateUtil, Format) {
    "use strict";

    /*
     * TrendMapper – pure logic of the utilization trend chart.
     */

    var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    /*
     * Start of the time window for a granularity: D = period start, W = 12 weeks, M = 12 months,
     * Q = 8 quarters (from the first of the month), anything else = 365 days before 'to'.
     */
    function windowStart(sGranularity, from, to) {
        switch (sGranularity) {
            case "D": return from;
            case "W": return DateUtil.addDays(to, -7 * 11);
            case "M": return new Date(to.getFullYear(), to.getMonth() - 11, 1);
            case "Q": return new Date(to.getFullYear(), to.getMonth() - 21, 1);
            default: return DateUtil.addDays(to, -365);
        }
    }

    /*
     * Backend rows -> [{ label, active, rate }] sorted by PeriodKey. The period containing 'today' is
     * labelled "Today" (days) or "<label> (current)"; days are labelled like "Mon 7".
     * rate = active / registered in %, one decimal. The input array is not changed.
     */
    function map(aRows, sGranularity, today) {
        var num = Format.num, parseIso = DateUtil.parseIso;
        return (aRows || []).slice().sort(function (a, b) {
            return String(a.PeriodKey).localeCompare(String(b.PeriodKey));
        }).map(function (p) {
            var start = parseIso(p.PeriodStartDate), end = parseIso(p.PeriodEndDate) || start;
            var current = start && start <= today && today <= end;
            var label;
            if (sGranularity === "D" && start) {
                label = current ? "Today" : DAY_NAMES[start.getDay()] + " " + start.getDate();
            } else {
                label = p.PeriodLabel + (current ? " (current)" : "");
            }
            var active = num(p.ActiveTechnicians), registered = num(p.RegisteredTechnicians);
            return {
                label: label,
                active: active,
                rate: registered ? Math.round(active / registered * 1000) / 10 : 0
            };
        });
    }

    return { windowStart: windowStart, map: map };
});
