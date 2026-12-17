sap.ui.define([], function () {
    "use strict";

    /*
     * FilterVariant – pure mapping between the filter state and the JSON saved in a filter bar variant.
     * Date conversion is passed in (fnFormatIso: Date -> "yyyy-MM-dd", fnParseIso: "yyyy-MM-dd" -> Date).
     */

    /* Current filter values as plain JSON (dates as yyyy-MM-dd). */
    function toVariant(oFilter, fnFormatIso) {
        var f = oFilter;
        return {
            periodType: f.periodType,
            from: f.from ? fnFormatIso(f.from) : null,
            to: f.to ? fnFormatIso(f.to) : null,
            compare: f.compare,
            apps: (f.apps || []).slice(),
            techs: (f.techs || []).slice()
        };
    }

    /*
     * Saved variant to filter values: { periodType, compare, apps, techs, custom }.
     * custom is the saved range for Custom Date Range, otherwise null (= keep the last custom range).
     * Returns null for an empty variant.
     */
    function fromVariant(oVariant, fnParseIso) {
        if (!oVariant) { return null; }
        var sType = oVariant.periodType || "THIS_MONTH";
        return {
            periodType: sType,
            compare: oVariant.compare || "PREVIOUS",
            apps: oVariant.apps || [],
            techs: oVariant.techs || [],
            custom: sType === "CUSTOM" && oVariant.from && oVariant.to
                ? { start: fnParseIso(oVariant.from), end: fnParseIso(oVariant.to) }
                : null
        };
    }

    return { toVariant: toVariant, fromVariant: fromVariant };
});
