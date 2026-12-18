sap.ui.define([
    "sap/ui/model/odata/v4/ODataUtils",
    "evora/ssamanalyticstool/model/PeriodHelper",
    "evora/ssamanalyticstool/model/SyncRateCalc"
], function (ODataUtils, PeriodHelper, Calc) {
    "use strict";

    /*
     * SyncRateService – all OData requests of the Synchronization Rate tab (KPI 2).
     * Every function returns a promise of plain JSON. Requests run on the "analytics" OData V4 model
     * (autoExpandSelect off, so $apply is sent as written); all requests of one Go are bundled into the
     * same $batch by the "$auto" group.
     *
     * Filters object (built by the controller from the "ui" model):
     *   { from: Date, to: Date, apps: [MobileApplication], syncType: "A"|"I"|"D", techIds: [MobileUserInternal] }
     *
     * Binding rules (handover):
     *   - SyncRateTrend: always exactly one Granularity and one SyncType ("A" for All); no technician dimension.
     *   - SyncSession / SyncSessionDetail: always a SyncDate range (except the version markers);
     *     SyncType only when not All; technician by MobileUserInternal.
     *   - With a technician filter, the trend-based sections read SyncSession instead (loadSyncFacts).
     */

    var DAY_COUNTERS = "NumberOfSyncs,SuccessfulSyncs,FailedSyncs,InProgressSyncs,OpenOverOneDaySyncs,OpenSyncs,CompletedSyncs";

    function quote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
    function and() { return Array.prototype.filter.call(arguments, Boolean).join(" and "); }
    function edm(d) { return PeriodHelper.toEdmDate(d); }
    function anyOf(sProp, aValues, fnLiteral) {
        var f = fnLiteral || quote;
        return aValues && aValues.length
            ? "(" + aValues.map(function (v) { return sProp + " eq " + f(v); }).join(" or ") + ")"
            : "";
    }

    function SyncRateService(oModel) {
        this._oModel = oModel;
        this._sUserType = null;   // Edm type of MobileUserInternal, read from $metadata
    }

    /*
     * Reads the Edm type of MobileUserInternal from $metadata (Edm.Guid → no quotes, Edm.Binary → binary'…',
     * Edm.String → quotes). Called once before the first load.
     */
    SyncRateService.prototype.init = function () {
        var that = this;
        if (this._pInit) { return this._pInit; }
        this._pInit = this._oModel.getMetaModel().requestObject("/SyncSession/MobileUserInternal/$Type")
            .then(function (sType) { that._sUserType = sType || "Edm.String"; })
            .catch(function () { that._sUserType = "Edm.String"; });
        return this._pInit;
    };

    /* Literal of a MobileUserInternal value for $filter, formatted for its Edm type. */
    SyncRateService.prototype.userLiteral = function (vId) {
        try {
            return ODataUtils.formatLiteral(vId, this._sUserType || "Edm.String");
        } catch (e) {
            return quote(vId);
        }
    };

    /* ---------- low-level helpers ---------- */

    SyncRateService.prototype._apply = function (sPath, sApply, mExtra) {
        var mParams = Object.assign({ $apply: sApply }, mExtra || {});
        var oBinding = this._oModel.bindList(sPath, undefined, undefined, undefined, mParams);
        return oBinding.requestContexts(0, Infinity).then(function (aCtx) {
            var aData = aCtx.map(function (c) { return c.getObject(); });
            oBinding.destroy();
            return aData;
        }, function (oError) {
            oBinding.destroy();
            throw oError;
        });
    };

    SyncRateService.prototype._list = function (sPath, mParams, iTop) {
        var oBinding = this._oModel.bindList(sPath, undefined, undefined, undefined, mParams);
        return oBinding.requestContexts(0, iTop || Infinity).then(function (aCtx) {
            var aData = aCtx.map(function (c) { return c.getObject(); });
            oBinding.destroy();
            return aData;
        }, function (oError) {
            oBinding.destroy();
            throw oError;
        });
    };

    /* Filter on the SyncRateTrend entity (no technician, exactly one SyncType). */
    SyncRateService.prototype._trendFilter = function (f, sGranularity, sDateFilter) {
        return and("Granularity eq " + quote(sGranularity), "SyncType eq " + quote(f.syncType || "A"),
            sDateFilter, anyOf("MobileApplication", f.apps));
    };

    /* Filter on SyncSession / SyncSessionDetail; bIgnoreType for section 6. */
    SyncRateService.prototype._sessionFilter = function (f, from, to, bIgnoreType) {
        var that = this;
        return and(
            from ? "SyncDate ge " + edm(from) : "",
            to ? "SyncDate le " + edm(to) : "",
            !bIgnoreType && f.syncType && f.syncType !== "A" ? "SyncType eq " + quote(f.syncType) : "",
            anyOf("MobileApplication", f.apps),
            anyOf("MobileUserInternal", f.techIds, function (v) { return that.userLiteral(v); }));
    };

    function hasTech(f) { return !!(f.techIds && f.techIds.length); }

    /* ---------- value helps ---------- */

    SyncRateService.prototype.loadSyncTypes = function () {
        return this._list("/SyncTypeVH", { $select: "SyncType,SyncTypeText" });
    };

    SyncRateService.prototype.loadTarget = function () {
        /* keys are selected too so the list binding can build its context paths ($top=1 via the length) */
        return this._list("/SyncRateTrend", {
            $select: "Granularity,PeriodKey,MobileApplication,SyncType,TargetSyncRatePct",
            $filter: "Granularity eq 'D' and SyncType eq 'A'"
        }, 1).then(function (a) {
            return a.length ? Number(a[0].TargetSyncRatePct) : null;
        });
    };

    /* ---------- facts per period (sections 3, 4, 5, 7) ---------- */

    /*
     * One row per period with the counters, from SyncRateTrend – or from SyncSession when a technician is
     * filtered. Returned shape (both paths):
     *   [{ PeriodKey, PeriodStartDate, PeriodEndDate, PeriodLabel, NumberOfSyncs, SuccessfulSyncs, FailedSyncs,
     *      InProgressSyncs, OpenOverOneDaySyncs, OpenSyncs, CompletedSyncs, TechnicianDays }]
     *
     * sMode "within": periods starting inside [from, to] (day rows, the key figures);
     * sMode "overlap": periods overlapping [from, to] (trend: edge periods shown complete).
     */
    SyncRateService.prototype.loadSyncFacts = function (f, sGranularity, from, to, sMode) {
        if (hasTech(f)) {
            return this._loadSessionFacts(f, sGranularity, from, to);
        }
        var sDate = sMode === "overlap" && sGranularity !== "D"
            ? and("PeriodEndDate ge " + edm(from), "PeriodStartDate le " + edm(to))
            : and("PeriodStartDate ge " + edm(from), "PeriodStartDate le " + edm(to));
        var sApply = "filter(" + this._trendFilter(f, sGranularity, sDate) + ")/" +
            "groupby((PeriodKey,PeriodStartDate,PeriodEndDate,PeriodLabel),aggregate(" + DAY_COUNTERS + ",TechnicianDays))";
        return this._apply("/SyncRateTrend", sApply, { $orderby: "PeriodStartDate" });
    };

    var SESSION_PERIOD_FIELD = { D: "SyncDate", W: "CalendarYearWeek", M: "CalendarYearMonth", Q: "CalendarYearQuarter", Y: "CalendarYear" };

    /* Technician path: SyncSession grouped by the period field; period dates built in the app. */
    SyncRateService.prototype._loadSessionFacts = function (f, sGranularity, from, to) {
        var sField = SESSION_PERIOD_FIELD[sGranularity] || "SyncDate";
        var sApply = "filter(" + this._sessionFilter(f, from, to) + ")/" +
            "groupby((" + sField + "),aggregate(" + DAY_COUNTERS + ",Technicians))";
        return this._apply("/SyncSession", sApply).then(function (aRows) {
            return aRows.map(function (r) {
                var p = sessionPeriod(sGranularity, r[sField]);
                return Object.assign({}, r, {
                    PeriodKey: p.key, PeriodStartDate: p.start ? Calc.isoDate(p.start) : null,
                    PeriodEndDate: p.end ? Calc.isoDate(p.end) : null, PeriodLabel: p.key,
                    /* per day, technician-days = distinct technicians of that day */
                    TechnicianDays: sGranularity === "D" ? Calc.num(r.Technicians) : 0
                });
            }).sort(function (a, b) { return String(a.PeriodStartDate).localeCompare(String(b.PeriodStartDate)); });
        });
    };

    /* Period key / start / end from a SyncSession group value (SyncDate or CalendarYear… strings). */
    function sessionPeriod(g, v) {
        var s = String(v || "");
        var y = +s.substring(0, 4);
        switch (g) {
            case "D":
                var dd = Calc.parseDate(s);
                return { key: s.replace(/-/g, ""), start: dd, end: dd };
            case "W":
                var w = +s.substring(4);
                var jan4 = new Date(y, 0, 4);
                var mon = Calc.addDays(Calc.mondayOf(jan4), (w - 1) * 7);
                return { key: s, start: mon, end: Calc.addDays(mon, 6) };
            case "M":
                var m = +s.substring(4, 6) - 1;
                return { key: s, start: new Date(y, m, 1), end: new Date(y, m + 1, 0) };
            case "Q":
                var q = +s.substring(4) - 1;
                return { key: s, start: new Date(y, q * 3, 1), end: new Date(y, q * 3 + 3, 0) };
            default:
                return { key: s, start: new Date(y, 0, 1), end: new Date(y, 11, 31) };
        }
    }

    /* ---------- section 3 ---------- */

    /* Distinct technicians, all and with at least one failed sync (request B). */
    SyncRateService.prototype.loadTechnicianCounts = function (f, from, to) {
        var sFilter = this._sessionFilter(f, from, to);
        return Promise.all([
            this._apply("/SyncSession", "filter(" + sFilter + ")/aggregate(Technicians)"),
            this._apply("/SyncSession", "filter(" + and(sFilter, "FailedSyncs eq 1") + ")/aggregate(Technicians)")
        ]).then(function (r) {
            return {
                active: Calc.num(r[0][0] && r[0][0].Technicians),
                withFailure: Calc.num(r[1][0] && r[1][0].Technicians)
            };
        });
    };

    /* Open > 1 day and the oldest one (request C). */
    SyncRateService.prototype.loadOpenOverOneDay = function (f, from, to) {
        var sFilter = and(this._sessionFilter(f, from, to), "SyncStatus eq 'O'");
        return this._apply("/SyncSession", "filter(" + sFilter + ")/aggregate(NumberOfSyncs,FirstSyncDate)")
            .then(function (a) {
                var r = a[0] || {};
                return { count: Calc.num(r.NumberOfSyncs), oldest: Calc.parseDate(r.FirstSyncDate) };
            });
    };

    /* ---------- section 6 ---------- */

    /* Rows per sync type I / D; ignores the Sync Type filter. */
    SyncRateService.prototype.loadInitialDelta = function (f, from, to) {
        if (hasTech(f)) {
            return this._apply("/SyncSession", "filter(" + this._sessionFilter(f, from, to, true) + ")/" +
                "groupby((SyncType),aggregate(NumberOfSyncs,SuccessfulSyncs,FailedSyncs))");
        }
        var sFilter = and("Granularity eq 'D'", "SyncType ne 'A'", "PeriodStartDate ge " + edm(from),
            "PeriodStartDate le " + edm(to), anyOf("MobileApplication", f.apps));
        return this._apply("/SyncRateTrend", "filter(" + sFilter + ")/" +
            "groupby((SyncType),aggregate(NumberOfSyncs,SuccessfulSyncs,FailedSyncs))");
    };

    /* ---------- section 7 ---------- */

    /* Day rates and weekly rows inside the calendar window. */
    SyncRateService.prototype.loadDailyHealth = function (f, oWindow, periodEnd) {
        if (hasTech(f)) {
            var sFilter = this._sessionFilter(f, oWindow.start, periodEnd);
            return Promise.all([
                this._apply("/SyncSession", "filter(" + sFilter + ")/groupby((SyncDate),aggregate(SuccessfulSyncs,FailedSyncs,CompletedSyncs,NumberOfSyncs))"),
                this._apply("/SyncSession", "filter(" + sFilter + ")/groupby((CalendarYearWeek),aggregate(SuccessfulSyncs,FailedSyncs))")
            ]).then(function (r) {
                return {
                    days: r[0].map(function (x) { return Object.assign({ PeriodStartDate: x.SyncDate }, x); }),
                    weeks: r[1].map(function (x) {
                        var p = sessionPeriod("W", x.CalendarYearWeek);
                        return Object.assign({ PeriodStartDate: Calc.isoDate(p.start), PeriodEndDate: Calc.isoDate(p.end) }, x);
                    }).filter(function (x) {
                        return x.PeriodStartDate >= Calc.isoDate(oWindow.start) && x.PeriodEndDate <= Calc.isoDate(periodEnd);
                    })
                };
            });
        }
        return Promise.all([
            this._apply("/SyncRateTrend", "filter(" + this._trendFilter(f, "D",
                and("PeriodStartDate ge " + edm(oWindow.start), "PeriodStartDate le " + edm(periodEnd))) + ")/" +
                "groupby((PeriodStartDate),aggregate(SuccessfulSyncs,FailedSyncs,CompletedSyncs,NumberOfSyncs))"),
            this._apply("/SyncRateTrend", "filter(" + this._trendFilter(f, "W",
                and("PeriodStartDate ge " + edm(oWindow.start), "PeriodEndDate le " + edm(periodEnd))) + ")/" +
                "groupby((PeriodKey,PeriodStartDate,PeriodEndDate),aggregate(SuccessfulSyncs,FailedSyncs))")
        ]).then(function (r) { return { days: r[0], weeks: r[1] }; });
    };

    /* First sync day per application, whole history (the only request without a date filter). */
    SyncRateService.prototype.loadVersionMarkers = function () {
        return this._apply("/SyncSession", "groupby((MobileApplication),aggregate(FirstSyncDate))");
    };

    /* ---------- section 8 ---------- */

    SyncRateService.prototype.loadHourMatrix = function (f, from, to) {
        return this._apply("/SyncSessionDetail", "filter(" + this._sessionFilter(f, from, to) + ")/" +
            "groupby((WeekDay,SyncStartHour),aggregate(NumberOfSyncs,FailedSyncs,CompletedSyncs))");
    };

    /* ---------- section 9 ---------- */

    /* The three technician requests; sparkline limited to the last 31 days of the period. */
    SyncRateService.prototype.loadTechnicians = function (f, from, to) {
        var sFilter = this._sessionFilter(f, from, to);
        var sparkFrom = Calc.daysBetween(from, to) > 30 ? Calc.addDays(to, -30) : from;
        return Promise.all([
            this._apply("/SyncSession", "filter(" + sFilter + ")/" +
                "groupby((MobileUserInternal,MobileUser,TechnicianName,MobileApplication)," +
                "aggregate(NumberOfSyncs,SuccessfulSyncs,FailedSyncs,OpenSyncs,InitialSyncs,ActiveDays))"),
            this._apply("/SyncSessionDetail", "filter(" + and(sFilter, "SyncStatus eq 'S'") + ")/" +
                "groupby((MobileUserInternal),aggregate(LastSuccessfulSyncDateTime))"),
            this._apply("/SyncSession", "filter(" + this._sessionFilter(f, sparkFrom, to) + ")/" +
                "groupby((MobileUserInternal,SyncDate),aggregate(SuccessfulSyncs,FailedSyncs))")
        ]).then(function (r) { return { rows: r[0], last: r[1], daily: r[2] }; });
    };

    /* ---------- section 2 (insight rules) ---------- */

    /* Rule 1: failed syncs per version on the dip day. */
    SyncRateService.prototype.loadDipVersions = function (f, day) {
        return this._apply("/SyncSession", "filter(" + and(this._sessionFilter(f, day, day), "FailedSyncs eq 1") + ")/" +
            "groupby((MobileApplication),aggregate(FailedSyncs))");
    };

    /* Rule 3: day with the most initial syncs. */
    SyncRateService.prototype.loadInitialPeak = function (f, from, to) {
        var sFilter = and(this._sessionFilter(f, from, to, true), "SyncType eq 'I'");
        return this._apply("/SyncSession", "filter(" + sFilter + ")/groupby((SyncDate),aggregate(NumberOfSyncs))")
            .then(function (a) {
                var top = null;
                a.forEach(function (r) { if (!top || Calc.num(r.NumberOfSyncs) > Calc.num(top.NumberOfSyncs)) { top = r; } });
                return top ? { date: Calc.parseDate(top.SyncDate), syncs: Calc.num(top.NumberOfSyncs) } : null;
            });
    };

    /* Rule 4: rate and technicians per application version. */
    SyncRateService.prototype.loadVersions = function (f, from, to) {
        return this._apply("/SyncSession", "filter(" + this._sessionFilter(f, from, to) + ")/" +
            "groupby((MobileApplication),aggregate(SuccessfulSyncs,FailedSyncs,Technicians))");
    };

    /* ---------- technician drill-down (sections 10–12) ---------- */

    /* Filters of the drill-down: one technician, the period and the Sync Type; the application filter does not apply. */
    SyncRateService.prototype._techFilter = function (f, sId, from, to) {
        return this._sessionFilter({ syncType: f.syncType, apps: [], techIds: [sId] }, from, to);
    };

    /* Registration of the technician (KPI 1 entity). Rejects when the technician does not exist. */
    SyncRateService.prototype.loadTechnicianHeader = function (sId) {
        var oCtx = this._oModel.bindContext("/Technician(" + this.userLiteral(sId) + ")", undefined, {
            $select: "MobileUserInternal,MobileUser,TechnicianName,MobileApplication,RegisteredOnDate"
        });
        return oCtx.requestObject().then(function (o) { oCtx.destroy(); return o; },
            function (e) { oCtx.destroy(); throw e; });
    };

    /*
     * Figures of one technician: one aggregate over the period, the failed syncs per day (the number of rows is
     * the number of days with a failed sync) and the last successful sync (date and time).
     */
    SyncRateService.prototype.loadTechnicianFigures = function (f, sId, from, to) {
        var sFilter = this._techFilter(f, sId, from, to);
        return Promise.all([
            this._apply("/SyncSession", "filter(" + sFilter + ")/aggregate(NumberOfSyncs,SuccessfulSyncs,FailedSyncs," +
                "OpenSyncs,OpenOverOneDaySyncs,InitialSyncs,DeltaSyncs,ActiveDays)"),
            this._apply("/SyncSession", "filter(" + and(sFilter, "FailedSyncs eq 1") + ")/groupby((SyncDate),aggregate(FailedSyncs))"),
            this._apply("/SyncSessionDetail", "filter(" + and(sFilter, "SyncStatus eq 'S'") + ")/aggregate(LastSuccessfulSyncDateTime)")
        ]).then(function (r) {
            return { totals: r[0][0] || {}, failedByDay: r[1], last: r[2][0] ? r[2][0].LastSuccessfulSyncDateTime : null };
        });
    };

    /* Section 11: one row per sync of the displayed days (oldest first). */
    SyncRateService.prototype.loadTimeline = function (f, sId, from, to) {
        return this._list("/SyncSessionDetail", {
            $filter: this._techFilter(f, sId, from, to),
            $select: "SyncSessionInternal,SyncDate,SyncStartTime,SyncStatus,SyncStatusText,SyncType,SyncTypeText",
            $orderby: "SyncDate,SyncStartTime"
        }, 5000);
    };

    /* Section 12 export: all sessions of the current filter, newest first (sType "I" / "D" or empty). */
    SyncRateService.prototype.loadSessions = function (f, sId, from, to, sType) {
        var sFilter = and(this._techFilter(f, sId, from, to), sType ? "SyncType eq " + quote(sType) : "");
        return this._list("/SyncSessionDetail", {
            $filter: sFilter,
            $select: "SyncSessionInternal,SyncDate,SyncStartTime,SyncEndTime,SyncStatus,SyncStatusText,SyncStatusCriticality,SyncType,SyncTypeText",
            $orderby: "SyncDate desc,SyncStartTime desc"
        });
    };

    return SyncRateService;
});
