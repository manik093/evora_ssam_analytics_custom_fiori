sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/Format"
], function (Format) {
    "use strict";

    /*
     * FunnelCalculator – pure adoption funnel (Registered -> Synced -> Active -> Highly active).
     * Percentages are relative to Registered (base 1 when nobody is registered).
     */

    function build(registered, neverSynced, active, highlyActive) {
        var base = registered || 1;
        var synced = Math.max(registered - neverSynced, 0);
        return [
            { label: "Registered", value: registered },
            { label: "Synced at least once", value: synced },
            { label: "Active in period", value: active },
            { label: "Highly active", value: highlyActive }
        ].map(function (s) {
            var pct = Math.round(s.value / base * 100);
            return { label: s.label, pct: pct, valueText: Format.int(s.value) + " · " + pct + " %" };
        });
    }

    function neverSyncedMessage(neverSynced) {
        return Format.int(neverSynced) + " technicians are registered but have never synced – onboarding candidates.";
    }

    return { build: build, neverSyncedMessage: neverSyncedMessage };
});
