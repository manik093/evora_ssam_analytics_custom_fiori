sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/Format"
], function (Format) {
    "use strict";

    var num = Format.num, int = Format.int, deltaText = Format.deltaText;

    /*
     * KpiCalculator – pure calculation of the key figure tiles.
     */

    /*
     * Activity rows per technician -> { byUser: { MobileUserInternal: { days, sessions } }, active, daysSum }.
     * A technician counts as active with more than 0 technician-days.
     */
    function summarizeActivity(aRows) {
        var byUser = {}, active = 0, daysSum = 0;
        (aRows || []).forEach(function (a) {
            var d = num(a.TechnicianDays);
            byUser[a.MobileUserInternal] = { days: d, sessions: num(a.NumberOfSessions) };
            if (d > 0) { active++; daysSum += d; }
        });
        return { byUser: byUser, active: active, daysSum: daysSum };
    }

    /*
     * Key figure tile texts and states.
     * o = { registered, neverSynced, newly, active, daysSum, workingDays, target,
     *       prev: { active, daysSum, registered } | null, compareLabel }
     */
    function buildKpi(o) {
        var registered = o.registered, active = o.active, target = o.target;
        var avg = active ? o.daysSum / active : 0;
        var rate = registered ? active / registered * 100 : 0;

        var kpi = {
            registered: int(registered),
            newlyText: "+" + int(o.newly) + " newly registered in period",
            active: int(active),
            rateSubtitle: "Active ÷ Registered in Period · Target " + target + " %",
            rateText: rate.toFixed(1) + " %",
            rateState: rate >= target ? "Success" : "Warning",
            inactive: int(Math.max(registered - active, 0)),
            neverSyncedText: int(o.neverSynced) + " have never synced",
            neverSyncedNum: o.neverSynced,
            avgDays: avg.toFixed(1),
            avgOfText: "of " + o.workingDays + " working days",
            activeDeltaText: "", activeDeltaState: "None",
            avgDeltaText: "", avgDeltaState: "None"
        };
        var sTarget = rate >= target ? "At or above target" : "Below target";
        kpi.rateDeltaText = sTarget;

        if (o.prev) {
            var pActive = o.prev.active;
            var pRate = o.prev.registered ? pActive / o.prev.registered * 100 : 0;
            var pAvg = pActive ? o.prev.daysSum / pActive : 0;
            var sCmp = o.compareLabel;

            kpi.activeDeltaText = deltaText(active - pActive, 0) + " " + sCmp;
            kpi.activeDeltaState = active >= pActive ? "Success" : "Error";
            kpi.rateDeltaText = deltaText(rate - pRate, 1, " pp") + " " + sCmp + " · " + sTarget;
            kpi.avgDeltaText = deltaText(avg - pAvg, 1) + " " + sCmp;
            kpi.avgDeltaState = avg >= pAvg ? "Success" : "Error";
        }
        return kpi;
    }

    return { summarizeActivity: summarizeActivity, buildKpi: buildKpi };
});
