sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/Queries"
], function (Queries) {
    "use strict";

    /*
     * TechnicianService – registration figures and the technician list (entity set Technician).
     * All methods return a Promise with the raw backend rows. create(oReader) with an ODataReader.
     */
    function create(oReader) {
        function run(q) { return oReader.apply(q.path, q.apply); }
        return {
            /* [{ RegisteredTechnicians, NeverSyncedTechnicians }] as of today */
            getRegisteredCounts: function (oCriteria) { return run(Queries.registeredCounts(oCriteria)); },
            /* [{ RegisteredTechnicians }] registered between from and to */
            getNewlyRegistered: function (from, to, oCriteria) { return run(Queries.newlyRegistered(from, to, oCriteria)); },
            /* [{ RegisteredTechnicians }] registered on or before 'to' */
            getRegisteredUntil: function (to, oCriteria) { return run(Queries.registeredUntil(to, oCriteria)); },
            /* Technician rows for the activity table */
            getTechnicianList: function (oCriteria) {
                var q = Queries.technicianList(oCriteria);
                return oReader.list(q.path, q.select, q.filter);
            }
        };
    }

    return { create: create };
});
