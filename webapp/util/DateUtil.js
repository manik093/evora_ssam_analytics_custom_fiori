sap.ui.define([], function () {
    "use strict";

    /*
     * DateUtil – shared pure date helpers. All dates are LOCAL calendar dates.
     * Never use toISOString() for these dates: it converts to UTC and can shift the day.
     */

    function pad(n) { return String(n).padStart(2, "0"); }

    /* Local date as yyyy-MM-dd (also the literal format of Edm.Date in OData $filter). */
    function toIso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }

    /* yyyy-MM-dd (or a longer ISO string) to a local Date at 00:00; null for an empty value. */
    function parseIso(s) {
        if (!s) { return null; }
        var p = String(s).substring(0, 10).split("-");
        return new Date(+p[0], +p[1] - 1, +p[2]);
    }

    function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

    function addDays(d, n) { var r = new Date(d); r.setDate(r.getDate() + n); return r; }

    function minDate(a, b) { return a < b ? a : b; }

    /* Number of Monday–Friday days from 'from' to 'to', both included. Public holidays are not considered. */
    function workingDays(from, to) {
        var n = 0;
        for (var d = new Date(from); d <= to; d = addDays(d, 1)) {
            var w = d.getDay();
            if (w !== 0 && w !== 6) { n++; }
        }
        return n;
    }

    return {
        toIso: toIso,
        parseIso: parseIso,
        startOfDay: startOfDay,
        addDays: addDays,
        minDate: minDate,
        workingDays: workingDays
    };
});
