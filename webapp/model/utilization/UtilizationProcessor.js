sap.ui.define([
    "evora/ssamanalyticstool/util/DateUtil",
    "evora/ssamanalyticstool/model/utilization/Format",
    "evora/ssamanalyticstool/model/utilization/FilterCalculator",
    "evora/ssamanalyticstool/model/utilization/KpiCalculator",
    "evora/ssamanalyticstool/model/utilization/EngagementBands",
    "evora/ssamanalyticstool/model/utilization/TechnicianMapper",
    "evora/ssamanalyticstool/model/utilization/FunnelCalculator",
    "evora/ssamanalyticstool/model/utilization/WeekdayMapper",
    "evora/ssamanalyticstool/model/utilization/TableFilter"
], function (DateUtil, Format, FilterCalculator, KpiCalculator, EngagementBands, TechnicianMapper,
             FunnelCalculator, WeekdayMapper, TableFilter) {
    "use strict";

    var num = Format.num, int = Format.int;

    /*
     * UtilizationProcessor – turns the raw backend results of one load into the data shown in the UI:
     * KPI tiles, engagement bands, funnel, weekday chart and technician table. Pure.
     *
     * o = {
     *   registeredRows, newlyRows, activityRows,   backend rows (current period)
     *   prevActivityRows, prevRegisteredRows,      backend rows of the comparison period (null = none)
     *   technicianRows, weekdayRows,
     *   range, weekFrom,                            see FilterCalculator.range
     *   config,                                     see UtilizationConfig
     *   formatDate, formatShortDate                 Date -> text
     * }
     * Returns the values for the ui model in the order they are set:
     * { kpi, bands, totalRegisteredText, bandNote, funnel, neverSyncedMessage, weekday, weekdaySubtitle, technicians, counts }
     */
    function process(o) {
        var r = o.range;
        var cfg = o.config;
        var highRatio = cfg.engagementBands.highlyActiveRatio;
        var regularRatio = cfg.engagementBands.regularRatio;

        var reg = o.registeredRows[0] || {};
        var registered = num(reg.RegisteredTechnicians);
        var neverSynced = num(reg.NeverSyncedTechnicians);
        var newly = num(o.newlyRows[0] && o.newlyRows[0].RegisteredTechnicians);

        var current = KpiCalculator.summarizeActivity(o.activityRows);
        var wDays = Math.max(DateUtil.workingDays(r.from, r.to), 1);

        var prev = null;
        if (r.prev && o.prevActivityRows) {
            var p = KpiCalculator.summarizeActivity(o.prevActivityRows);
            prev = {
                active: p.active,
                daysSum: p.daysSum,
                registered: num(o.prevRegisteredRows && o.prevRegisteredRows[0] && o.prevRegisteredRows[0].RegisteredTechnicians)
            };
        }

        var kpi = KpiCalculator.buildKpi({
            registered: registered,
            neverSynced: neverSynced,
            newly: newly,
            active: current.active,
            daysSum: current.daysSum,
            workingDays: wDays,
            target: cfg.utilizationTargetPct,
            prev: prev,
            compareLabel: prev ? FilterCalculator.compareLabel(r.prev) : ""
        });

        var oLimits = EngagementBands.limits(wDays, highRatio, regularRatio);
        var mapped = TechnicianMapper.map(o.technicianRows, current.byUser, oLimits, cfg.staleSyncDays, o.formatDate);
        var technicians = mapped.technicians;

        return {
            kpi: kpi,
            bands: EngagementBands.buildBands(mapped.bandCounts, oLimits, wDays),
            totalRegisteredText: int(technicians.length) + " registered",
            bandNote: EngagementBands.bandNote(highRatio, regularRatio),
            funnel: FunnelCalculator.build(registered, neverSynced, current.active, mapped.bandCounts["Highly active"]),
            neverSyncedMessage: FunnelCalculator.neverSyncedMessage(neverSynced),
            weekday: WeekdayMapper.map(o.weekdayRows),
            weekdaySubtitle: WeekdayMapper.subtitle(o.weekFrom, r.to, o.formatShortDate),
            technicians: technicians,
            counts: TableFilter.counts(technicians)
        };
    }

    return { process: process };
});
