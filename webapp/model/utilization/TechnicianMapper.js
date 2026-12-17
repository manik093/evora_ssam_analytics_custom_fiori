sap.ui.define([
    "evora/ssamanalyticstool/util/DateUtil",
    "evora/ssamanalyticstool/model/utilization/Format",
    "evora/ssamanalyticstool/model/utilization/EngagementBands"
], function (DateUtil, Format, EngagementBands) {
    "use strict";

    /*
     * TechnicianMapper – pure mapping of the backend technician list to the table rows.
     */

    /*
     * rows        backend Technician rows
     * byUser      activity per MobileUserInternal ({ days, sessions }), see KpiCalculator.summarizeActivity
     * oLimits     engagement band limits, see EngagementBands.limits
     * staleDays   days since last sync above which the value is shown as error
     * fnFormatDate Date -> display text (e.g. "05 Dec 2026")
     * Returns { technicians, bandCounts }; technicians sorted by days since last sync, never-synced first.
     */
    function map(aRows, byUser, oLimits, staleDays, fnFormatDate) {
        var num = Format.num, iso = DateUtil.toIso, parseIso = DateUtil.parseIso;
        var counts = EngagementBands.emptyCounts();

        var technicians = (aRows || []).map(function (t) {
            var a = byUser[t.MobileUserInternal] || { days: 0, sessions: 0 };
            var band = EngagementBands.bandOf(a.days, oLimits);
            counts[band]++;
            var never = t.HasNeverSynced === true;
            var lastSync = parseIso(t.LastSyncDate);
            var daysSince = never || !lastSync ? null : num(t.DaysSinceLastSync);
            var regOn = parseIso(t.RegisteredOnDate);
            return {
                name: t.TechnicianName,
                user: t.MobileUser,
                app: t.MobileApplication,
                status: never ? "Never Synced" : (a.days > 0 ? "Active" : "Inactive"),
                statusState: never ? "Error" : (a.days > 0 ? "Success" : "Warning"),
                statusKey: never ? "never" : (a.days > 0 ? "active" : "inactive"),
                engagement: band,
                activeDays: a.days,
                syncs: a.sessions,
                lastSyncText: lastSync ? fnFormatDate(lastSync) : "–",
                lastSyncIso: lastSync ? iso(lastSync) : "",
                daysSince: daysSince,
                daysSinceText: daysSince === null ? "–" : String(daysSince),
                daysSinceState: daysSince !== null && daysSince > staleDays ? "Error" : "None",
                registeredOnText: regOn ? fnFormatDate(regOn) : "",
                registeredOnIso: regOn ? iso(regOn) : ""
            };
        });
        technicians.sort(function (a, b) {
            var av = a.daysSince === null ? Infinity : a.daysSince;
            var bv = b.daysSince === null ? Infinity : b.daysSince;
            return bv - av;
        });
        return { technicians: technicians, bandCounts: counts };
    }

    return { map: map };
});
