sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/Format"
], function (Format) {
    "use strict";

    /*
     * WeekdayMapper – pure mapping of the activity-by-weekday rows to chart data.
     */

    /* [{ order, day (3-letter name, or the weekday number when no name), days }] sorted by weekday. */
    function map(aRows) {
        return (aRows || []).map(function (w) {
            return {
                order: Format.num(w.WeekDay),
                day: (w.WeekDayName || "").substring(0, 3) || w.WeekDay,
                days: Format.num(w.TechnicianDays)
            };
        }).sort(function (a, b) { return a.order - b.order; });
    }

    /* Card subtitle; fnFormatShort: Date -> e.g. "05 Dec". */
    function subtitle(weekFrom, to, fnFormatShort) {
        return "Technician-days per weekday · last 4 weeks (" + fnFormatShort(weekFrom) + " – " + fnFormatShort(to) + ")";
    }

    return { map: map, subtitle: subtitle };
});
