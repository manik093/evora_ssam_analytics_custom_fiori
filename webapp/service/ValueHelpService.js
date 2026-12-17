sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/Queries"
], function (Queries) {
    "use strict";

    /*
     * ValueHelpService – value helps of the filter bar (raw backend rows).
     * create(oReader) with an ODataReader.
     */
    function create(oReader) {
        var VH = Queries.VALUE_HELPS;
        return {
            getMobileApplications: function () { return oReader.list(VH.apps.path, VH.apps.select); },
            getGranularities: function () { return oReader.list(VH.granularities.path, VH.granularities.select); },
            getTechnicians: function () { return oReader.list(VH.techs.path, VH.techs.select); }
        };
    }

    return { create: create };
});
