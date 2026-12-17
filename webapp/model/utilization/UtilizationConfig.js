sap.ui.define([], function () {
    "use strict";

    /*
     * UtilizationConfig – settings of the Technician Utilization block
     * (manifest: sap.ui5/config/technicianUtilization) with built-in defaults.
     */

    function defaults() {
        return {
            utilizationTargetPct: 85,
            engagementBands: { highlyActiveRatio: 0.75, regularRatio: 0.25 },
            staleSyncDays: 30
        };
    }

    /* The manifest entry when present, otherwise the defaults (no merge of single values). */
    function resolve(oManifestEntry) {
        return oManifestEntry || defaults();
    }

    return { defaults: defaults, resolve: resolve };
});
