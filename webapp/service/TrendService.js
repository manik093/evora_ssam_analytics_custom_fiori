sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/Queries"
], function (Queries) {
    "use strict";

    /*
     * TrendService – utilization trend per period (entity set UtilizationTrend).
     * create(oReader) with an ODataReader.
     */
    function create(oReader) {
        return {
            /* [{ PeriodKey, PeriodLabel, PeriodStartDate, PeriodEndDate, ActiveTechnicians, RegisteredTechnicians }] */
            getTrend: function (sGranularity, from, to, oCriteria) {
                var q = Queries.trend(sGranularity, from, to, oCriteria);
                return oReader.apply(q.path, q.apply);
            }
        };
    }

    return { create: create };
});
