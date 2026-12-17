sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/Queries"
], function (Queries) {
    "use strict";

    /*
     * ActivityService – technician activity (entity set TechnicianActivityDay).
     * All methods return a Promise with the raw backend rows. create(oReader) with an ODataReader.
     */
    function create(oReader) {
        function run(q) { return oReader.apply(q.path, q.apply); }
        return {
            /* [{ MobileUserInternal, TechnicianDays[, NumberOfSessions] }] */
            getByTechnician: function (from, to, oCriteria, bWithSessions) {
                return run(Queries.activityByTechnician(from, to, oCriteria, bWithSessions));
            },
            /* [{ WeekDay, WeekDayName, TechnicianDays }] */
            getByWeekday: function (from, to, oCriteria) {
                return run(Queries.activityByWeekday(from, to, oCriteria));
            }
        };
    }

    return { create: create };
});
