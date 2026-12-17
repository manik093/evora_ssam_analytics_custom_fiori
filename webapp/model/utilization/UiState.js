sap.ui.define([], function () {
    "use strict";

    /*
     * UiState – the view-local "ui" model of the Technician Utilization block.
     * createInitial() is pure; applyPatch() is the one helper that writes into a model.
     */

    /* Initial content of the "ui" model. today = start of the current day, cols = column visibility. */
    function createInitial(today, mCols) {
        return {
            busy: false,
            asOf: "",
            currentDate: today,
            filter: {
                from: today,
                to: today,
                periodType: "THIS_MONTH",
                periodState: "None",
                periodHint: "",
                compare: "PREVIOUS",
                comparison: null,
                comparisonText: "",
                comparisonHint: "",
                apps: [],
                techs: []
            },
            apps: [],
            techList: [],
            granularities: [],
            granularity: "D",
            kpi: {},
            trend: [],
            trendNote: false,
            bands: [],
            bandNote: "",
            totalRegisteredText: "",
            weekday: [],
            weekdaySubtitle: "Technician-days per weekday · last 4 weeks",
            funnel: [],
            neverSyncedMessage: "",
            technicians: [],
            rows: [],
            cols: mCols,
            colList: [],
            tableFilter: "all",
            search: "",
            counts: { all: 0, inactive: 0, never: 0, active: 0 },
            rowCount: 0
        };
    }

    /*
     * Sets every entry of mPatch below sBasePath ("" = root, "/filter", ...) in the given JSON model,
     * in the order of the keys. Values are replaced, never changed in place.
     */
    function applyPatch(oModel, sBasePath, mPatch) {
        Object.keys(mPatch).forEach(function (sKey) {
            oModel.setProperty(sBasePath + "/" + sKey, mPatch[sKey]);
        });
    }

    return { createInitial: createInitial, applyPatch: applyPatch };
});
