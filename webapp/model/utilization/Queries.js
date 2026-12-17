sap.ui.define([
    "evora/ssamanalyticstool/util/ODataQuery",
    "evora/ssamanalyticstool/util/DateUtil"
], function (ODataQuery, DateUtil) {
    "use strict";

    /*
     * Queries – pure builders for all requests of the Technician Utilization block.
     * Each function returns { path, apply } (aggregation) or { path, select, filter } (plain list).
     * criteria = { apps: [MobileApplication], techs: [MobileUser] } (empty = no restriction).
     */

    var anyOf = ODataQuery.anyOf, and = ODataQuery.and, filterStep = ODataQuery.filterStep, quote = ODataQuery.quote;
    var iso = DateUtil.toIso;

    function appFilter(c) { return anyOf("MobileApplication", c && c.apps); }
    function techFilter(c) { return anyOf("MobileUser", c && c.techs); }

    function activityFilter(from, to, c) {
        return and("ActivityDate ge " + iso(from), "ActivityDate le " + iso(to), appFilter(c), techFilter(c));
    }

    var VALUE_HELPS = {
        apps: { path: "/MobileApplicationVH", select: "MobileApplication" },
        granularities: { path: "/GranularityVH", select: "Granularity,GranularityText" },
        techs: { path: "/Technician", select: "MobileUser,TechnicianName" }
    };

    /* Registered and never-synced technicians (as of today). */
    function registeredCounts(c) {
        return {
            path: "/Technician",
            apply: filterStep(and(appFilter(c), techFilter(c))) + "aggregate(RegisteredTechnicians,NeverSyncedTechnicians)"
        };
    }

    /* Technicians registered between from and to. */
    function newlyRegistered(from, to, c) {
        return {
            path: "/Technician",
            apply: filterStep(and("RegisteredOnDate ge " + iso(from), "RegisteredOnDate le " + iso(to),
                appFilter(c), techFilter(c))) + "aggregate(RegisteredTechnicians)"
        };
    }

    /* Technicians registered on or before the given date. */
    function registeredUntil(to, c) {
        return {
            path: "/Technician",
            apply: filterStep(and("RegisteredOnDate le " + iso(to), appFilter(c), techFilter(c))) +
                "aggregate(RegisteredTechnicians)"
        };
    }

    /* Activity per technician; bWithSessions adds NumberOfSessions to the aggregate. */
    function activityByTechnician(from, to, c, bWithSessions) {
        return {
            path: "/TechnicianActivityDay",
            apply: "filter(" + activityFilter(from, to, c) + ")/" +
                "groupby((MobileUserInternal),aggregate(" + (bWithSessions ? "TechnicianDays,NumberOfSessions" : "TechnicianDays") + "))"
        };
    }

    /* Activity per weekday. */
    function activityByWeekday(from, to, c) {
        return {
            path: "/TechnicianActivityDay",
            apply: "filter(" + activityFilter(from, to, c) + ")/" +
                "groupby((WeekDay,WeekDayName),aggregate(TechnicianDays))"
        };
    }

    /* Technician list for the table. */
    function technicianList(c) {
        return {
            path: "/Technician",
            select: "MobileUserInternal,MobileUser,TechnicianName,MobileApplication,RegisteredOnDate,LastSyncDate,DaysSinceLastSync,HasNeverSynced",
            filter: and(appFilter(c), techFilter(c))
        };
    }

    /*
     * Utilization trend. PeriodKey is grouped together with PeriodLabel: grouping by the label alone
     * fails in RAP ("Context element PERIODKEY for element PERIODLABEL not in result").
     * The technician filter is not applied (the trend data has no technician breakdown).
     */
    function trend(sGranularity, from, to, c) {
        return {
            path: "/UtilizationTrend",
            apply: "filter(" + and("Granularity eq " + quote(sGranularity), "PeriodEndDate ge " + iso(from),
                "PeriodStartDate le " + iso(to), appFilter(c)) + ")/" +
                "groupby((PeriodKey,PeriodLabel,PeriodStartDate,PeriodEndDate),aggregate(ActiveTechnicians,RegisteredTechnicians))"
        };
    }

    return {
        VALUE_HELPS: VALUE_HELPS,
        registeredCounts: registeredCounts,
        newlyRegistered: newlyRegistered,
        registeredUntil: registeredUntil,
        activityByTechnician: activityByTechnician,
        activityByWeekday: activityByWeekday,
        technicianList: technicianList,
        trend: trend
    };
});
