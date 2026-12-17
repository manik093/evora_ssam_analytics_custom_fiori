sap.ui.define([], function () {
    "use strict";

    /*
     * FilterValidation – pure checks of the filter before loading. Returns a list of errors
     * [{ code, message }] and never shows anything. message null = the action is skipped silently.
     */

    function validateForGo(oFilter) {
        var f = oFilter || {};
        if (f.periodState === "Error") {
            // custom start after end: Go does nothing (the Period field already shows the error state)
            return [{ code: "PERIOD_INVALID", message: null }];
        }
        if (!f.from || !f.to) {
            return [{ code: "PERIOD_MISSING", message: "Select a period first." }];
        }
        return [];
    }

    return { validateForGo: validateForGo };
});
