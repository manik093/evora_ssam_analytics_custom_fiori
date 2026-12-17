sap.ui.define([], function () {
    "use strict";

    /*
     * TableFilter – pure filtering of the technician table rows.
     */

    /*
     * Rows matching the status key ("all" = every row) and the search text
     * (case-insensitive substring of name or user). Returns a new array.
     */
    function apply(aTechnicians, sStatusKey, sSearch) {
        var sQuery = (sSearch || "").toLowerCase();
        return (aTechnicians || []).filter(function (t) {
            if (sStatusKey !== "all" && t.statusKey !== sStatusKey) { return false; }
            if (sQuery) {
                return (t.name || "").toLowerCase().indexOf(sQuery) > -1 ||
                    (t.user || "").toLowerCase().indexOf(sQuery) > -1;
            }
            return true;
        });
    }

    /* Row counts for the status buttons. */
    function counts(aTechnicians) {
        var a = aTechnicians || [];
        function count(sKey) { return a.filter(function (t) { return t.statusKey === sKey; }).length; }
        return { all: a.length, inactive: count("inactive"), never: count("never"), active: count("active") };
    }

    return { apply: apply, counts: counts };
});
