sap.ui.define([], function () {
    "use strict";

    /*
     * Format – pure number helpers for the Technician Utilization texts.
     */

    /* Backend number to JS number; null, undefined and "" count as 0. */
    function num(v) { return v === null || v === undefined || v === "" ? 0 : Number(v); }

    /* Rounded integer with the browser's thousands separator, e.g. 1234.6 -> "1,235". */
    function int(n) { return Math.round(n).toLocaleString(); }

    /* "▲ 1.5 pp" / "▼ 2": arrow by sign, absolute value with the given decimals and an optional unit. */
    function deltaText(v, decimals, unit) {
        return (v >= 0 ? "▲ " : "▼ ") + Math.abs(v).toFixed(decimals) + (unit || "");
    }

    return { num: num, int: int, deltaText: deltaText };
});
