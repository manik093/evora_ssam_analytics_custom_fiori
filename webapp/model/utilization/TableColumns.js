sap.ui.define([], function () {
    "use strict";

    /*
     * TableColumns – pure logic of the optional table columns (column chooser, table variant, export).
     * The Technician column is always shown and is not listed here.
     */

    var COLUMNS = [
        { key: "status", textKey: "xtit.tableColStatus", fallback: "Status", exports: ["status"] },
        { key: "engagement", textKey: "xtit.tableColEngagement", fallback: "Engagement", exports: ["engagement"] },
        { key: "activeDays", textKey: "xtit.tableColActiveDays", fallback: "Active Days", exports: ["activeDays"] },
        { key: "syncs", textKey: "xtit.tableColSyncs", fallback: "Syncs", exports: ["syncs"] },
        { key: "lastSync", textKey: "xtit.tableColLastSync", fallback: "Last Sync", exports: ["lastSyncIso"] },
        { key: "daysSince", textKey: "xtit.tableColDaysSinceLastSync", fallback: "Days Since Last Sync", exports: ["daysSince"] },
        { key: "registeredOn", textKey: "xtit.tableColRegisteredOn", fallback: "Registered On", exports: ["registeredOnIso"] }
    ];

    /* All export columns in order; type is the name of the EdmType value. */
    var EXPORT_COLUMNS = [
        { label: "Technician", property: "name", type: "String" },
        { label: "User", property: "user", type: "String" },
        { label: "Mobile Application", property: "app", type: "String" },
        { label: "Status", property: "status", type: "String" },
        { label: "Engagement", property: "engagement", type: "String" },
        { label: "Active Days", property: "activeDays", type: "Number" },
        { label: "Syncs", property: "syncs", type: "Number" },
        { label: "Last Sync", property: "lastSyncIso", type: "String" },
        { label: "Days Since Last Sync", property: "daysSince", type: "Number" },
        { label: "Registered On", property: "registeredOnIso", type: "String" }
    ];

    /* { key: true } for every optional column. */
    function allVisible() {
        var m = {};
        COLUMNS.forEach(function (c) { m[c.key] = true; });
        return m;
    }

    /* Visible columns for saving in a table variant. */
    function toVariant(mCols) {
        return { cols: Object.assign({}, mCols) };
    }

    /* Visibility from a saved variant; columns missing in it stay visible. */
    function fromVariant(oVariant) {
        var mSaved = (oVariant && oVariant.cols) || {};
        var m = {};
        COLUMNS.forEach(function (c) { m[c.key] = mSaved[c.key] !== false; });
        return m;
    }

    /* Entries for the column chooser; fnText(sKey, aArgs, sFallback) translates the label. */
    function buildColList(mCols, fnText) {
        return COLUMNS.map(function (c) {
            return { key: c.key, label: fnText(c.textKey, [], c.fallback), visible: mCols[c.key] !== false };
        });
    }

    /* Visibility from the column chooser entries. */
    function fromColList(aColList) {
        var m = {};
        (aColList || []).forEach(function (c) { m[c.key] = c.visible; });
        return m;
    }

    /* Column chooser entries with every column visible (new objects). */
    function resetColList(aColList) {
        return (aColList || []).map(function (c) { return { key: c.key, label: c.label, visible: true }; });
    }

    /* Export columns without the hidden ones; mEdmType is sap.ui.export.EdmType. */
    function exportColumns(mCols, mEdmType) {
        var mHidden = {};
        COLUMNS.forEach(function (c) {
            if (mCols[c.key] === false) { c.exports.forEach(function (p) { mHidden[p] = true; }); }
        });
        return EXPORT_COLUMNS.filter(function (c) { return !mHidden[c.property]; }).map(function (c) {
            return { label: c.label, property: c.property, type: mEdmType[c.type] };
        });
    }

    return {
        COLUMNS: COLUMNS,
        allVisible: allVisible,
        toVariant: toVariant,
        fromVariant: fromVariant,
        buildColList: buildColList,
        fromColList: fromColList,
        resetColList: resetColList,
        exportColumns: exportColumns
    };
});
