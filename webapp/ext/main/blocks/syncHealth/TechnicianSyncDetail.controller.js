sap.ui.define([
    "evora/ssamanalyticstool/ext/main/controller/BaseController",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/core/format/NumberFormat",
    "sap/ui/core/format/DateFormat",
    "sap/ui/core/routing/History",
    "sap/m/ColumnListItem",
    "sap/m/Text",
    "sap/m/ObjectStatus",
    "sap/m/MessageBox",
    "evora/ssamanalyticstool/model/PeriodHelper",
    "evora/ssamanalyticstool/model/SyncRateCalc",
    "evora/ssamanalyticstool/model/SyncRateService"
], function (BaseController, JSONModel, Filter, FilterOperator, NumberFormat, DateFormat, History, ColumnListItem, Text,
    ObjectStatus, MessageBox, PeriodHelper, Calc, SyncRateService) {
    "use strict";

    /*
     * TechnicianSyncDetail – drill-down of the Synchronization Rate tab (handover sections 10–12), route "syncTechnician".
     *
     *  - Filters come from the route query (from, to, app, type, seg) so a bookmarked or reloaded URL shows the same
     *    data; the tab's state (list 9, segment, search, target) is read from the app-level "syncShared" model.
     *  - The technician is identified by MobileUserInternal (Edm.Guid), never by MobileUser.
     *  - Never writes names or IDs to the console.
     */

    var oInt = NumberFormat.getIntegerInstance({ groupingEnabled: true });
    var oFloat1 = NumberFormat.getFloatInstance({ minFractionDigits: 1, maxFractionDigits: 1, groupingEnabled: true });
    var oFloatMax1 = NumberFormat.getFloatInstance({ minFractionDigits: 0, maxFractionDigits: 1 });
    var oHHmm = DateFormat.getDateTimeInstance({ pattern: "HH:mm" });
    var oRegDate = DateFormat.getDateInstance({ pattern: "dd MMM yyyy" });

    function int(v) { return v === null || v === undefined ? "–" : oInt.format(Math.round(v)); }
    function dec1(v) { return v === null || v === undefined || isNaN(v) ? "–" : oFloat1.format(Calc.round(v, 1)); }
    function pct(v) { return v === null || v === undefined || isNaN(v) ? "–" : dec1(v) + " %"; }
    function sod(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

    var HEALTH = {
        critical: { text: "sync.healthCritical", state: "Error" },
        below: { text: "sync.healthBelow", state: "Warning" },
        healthy: { text: "sync.healthHealthy", state: "Success" },
        none: { text: "sync.healthNone", state: "None" }
    };

    function emptyModel() {
        return {
            busy: { master: false, header: false, timeline: false, sessions: false },
            error: { page: "", timeline: "", sessions: "" },
            noSyncs: false,
            master: { title: "", subtitle: "", rows: [], footer: "" },
            header: { name: "", initials: "", line: "", health: "none", healthText: "", healthState: "None", outdated: false, openText: "" },
            figures: [],
            tips: [],
            timeline: { days: null, sessions: [], note: "", finding: "" },
            sessions: { title: "", type: "all", counts: { all: 0, initial: 0, delta: 0 }, footer: "" },
            infoStrip: ""
        };
    }

    return BaseController.extend("evora.ssamanalyticstool.ext.main.blocks.syncHealth.TechnicianSyncDetail", {

        /* ---------- lifecycle ---------- */

        onInit: function () {
            if (BaseController.prototype.onInit) {
                BaseController.prototype.onInit.apply(this, arguments);
            }
            this._ui = new JSONModel(emptyModel());
            this._ui.setSizeLimit(10000);
            this.getView().setModel(this._ui, "ui");

            var oComp = this.getAppComponent();
            this._shared = oComp.getModel("syncShared");
            this._model = oComp.getModel("analytics");
            this.getView().setModel(this._model, "analytics");
            this._svc = new SyncRateService(this._model);

            this._attachRoute();
        },

        /* The view can be created while the route is matching: handle the current hash too. */
        _attachRoute: function () {
            var oRouter = this.getAppComponent().getRouter();
            var oRoute = oRouter && oRouter.getRoute("syncTechnician");
            if (!oRoute) { return; }
            oRoute.attachPatternMatched(this._onRouteMatched, this);
            try {
                var oInfo = oRouter.getRouteInfoByHash(oRouter.getHashChanger().getHash());
                if (oInfo && oInfo.name === "syncTechnician") { this._handleRoute(oInfo.arguments || {}); }
            } catch (e) { /* the pattern-matched event will deliver it */ }
        },

        _onRouteMatched: function (oEvent) {
            this._handleRoute(oEvent.getParameter("arguments") || {});
        },

        _config: function () {
            try { return this.getAppComponent().getManifestEntry("/sap.ui5/config") || {}; } catch (e) { return {}; }
        },

        _handleRoute: function (mArgs) {
            /* the same match can arrive twice (view creation + event) */
            var sKey = JSON.stringify(mArgs);
            var iNow = Date.now();
            if (this._sLastRoute === sKey && iNow - this._iLastRoute < 500) { return; }
            this._sLastRoute = sKey;
            this._iLastRoute = iNow;

            /* technician-level data switched off: the route is not reachable */
            if (this._config().showTechnicianLevel === false) {
                this.getAppComponent().getRouter().navTo("TechnicianUtilization", {}, true);
                return;
            }
            var sId = mArgs.technicianId || "";
            try { sId = decodeURIComponent(sId); } catch (e) { /* already decoded */ }
            this._sId = sId;
            this._f = this._filtersFromQuery(mArgs["?query"] || {});
            this._load();
        },

        /* ---------- filters ---------- */

        _filtersFromQuery: function (q) {
            var shared = this._shared.getProperty("/filters") || {};
            var today = sod(new Date());
            var oDefault = PeriodHelper.getPeriod("THIS_MONTH", today);
            var from = Calc.parseDate(q.from) || shared.from || oDefault.start;
            var to = Calc.parseDate(q.to) || shared.to || oDefault.end;
            if (to > today) { to = today; }
            var sApp = q.app !== undefined ? q.app : (shared.apps || []).join(",");
            return {
                from: sod(from),
                to: sod(to),
                apps: sApp ? String(sApp).split(",").filter(Boolean) : [],
                syncType: q.type || shared.syncType || "A",
                seg: q.seg || shared.seg || "all",
                periodDays: PeriodHelper.daysBetween(from, to) + 1
            };
        },

        _query: function (f, sSeg) {
            return {
                from: PeriodHelper.toEdmDate(f.from),
                to: PeriodHelper.toEdmDate(f.to),
                app: f.apps.join(","),
                type: f.syncType,
                seg: sSeg || f.seg
            };
        },

        _t: function (sKey, aArgs) {
            try { return this.getView().getModel("i18n").getResourceBundle().getText(sKey, aArgs); } catch (e) { return sKey; }
        },

        _fail: function (sSection, oError) {
            var iStatus = oError && oError.status;
            if (iStatus === 403 || iStatus === 404) {
                this._ui.setProperty("/error/page", this._t("sync.serviceUnavailable"));
            } else {
                this._ui.setProperty("/error/" + sSection, (oError && oError.message) || String(oError));
            }
            this._ui.setProperty("/busy/" + sSection, false);
        },

        /* ---------- loading ---------- */

        _load: function () {
            var that = this;
            var f = this._f, sId = this._sId, m = this._ui;
            var iToken = this._iToken = (this._iToken || 0) + 1;
            var bCurrent = function () { return that._iToken === iToken; };

            m.setProperty("/error", { page: "", timeline: "", sessions: "" });
            m.setProperty("/busy", { master: true, header: true, timeline: true, sessions: true });
            m.setProperty("/noSyncs", false);
            m.setProperty("/sessions/type", "all");

            var pReady = this._svc.init().then(function () { return that._loadTarget(); });

            /* master list: kept from memory, loaded again only for a deep link / reload */
            var pTechs = pReady.then(function (target) { return that._loadTechs(target); });
            pTechs.then(function (aTechs) {
                if (!bCurrent()) { return; }
                that._renderMaster(aTechs);
            }).catch(function (e) { if (bCurrent()) { that._fail("master", e); } });

            /* header + figures + tips */
            var pHeader = pReady.then(function () { return that._svc.loadTechnicianHeader(sId); }).catch(function () { return null; });
            var pFigs = pReady.then(function () { return that._svc.loadTechnicianFigures(f, sId, f.from, f.to); });
            var pVersions = pReady.then(function () {
                return that._svc.loadVersions({ syncType: f.syncType, apps: f.apps, techIds: [] }, f.from, f.to);
            }).catch(function () { return []; });
            Promise.all([pReady, pTechs.catch(function () { return []; }), pHeader, pFigs, pVersions]).then(function (r) {
                if (!bCurrent()) { return; }
                that._renderHeaderAndFigures(r[0], r[1], r[2], r[3], r[4]);
            }).catch(function (e) { if (bCurrent()) { that._fail("header", e); } });

            /* timeline (last 31 days of the period at most) */
            var fromTl = PeriodHelper.daysBetween(f.from, f.to) > 30 ? Calc.addDays(f.to, -30) : f.from;
            pReady.then(function () { return that._svc.loadTimeline(f, sId, fromTl, f.to); }).then(function (aRows) {
                if (!bCurrent()) { return; }
                that._renderTimeline(aRows, fromTl);
            }).catch(function (e) { if (bCurrent()) { that._fail("timeline", e); } });

            /* sessions table: bound directly to the OData list binding */
            pReady.then(function () { if (bCurrent()) { that._bindSessions(); } })
                .catch(function (e) { if (bCurrent()) { that._fail("sessions", e); } });
        },

        _loadTarget: function () {
            var that = this;
            var t = this._shared.getProperty("/target");
            if (t !== null && t !== undefined) { return Promise.resolve(t); }
            var cfg = (this._config().syncRate || {}).fallbackTargetPct;
            return this._svc.loadTarget().catch(function () { return null; }).then(function (r) {
                var target = r !== null ? r : (cfg !== undefined ? cfg : null);
                that._shared.setProperty("/target", target);
                return target;
            });
        },

        /* List 9 data for these filters: from the tab when it has the same filters, else request 1–3 again. */
        _loadTechs: function (target) {
            var f = this._f;
            var sKey = Calc.filterKey(f.from, f.to, f.apps, f.syncType);
            var oShared = this._shared.getProperty("/techs") || {};
            if (oShared.key === sKey && oShared.all && oShared.all.length) {
                return Promise.resolve(oShared.all);
            }
            var that = this;
            return this._svc.loadTechnicians({ syncType: f.syncType, apps: f.apps, techIds: [] }, f.from, f.to).then(function (r) {
                var aAll = Calc.mergeTechnicians(r.rows, r.last, r.daily, target).sort(Calc.compareTechnicians);
                that._shared.setProperty("/techs", { key: sKey, all: aAll, segment: f.seg, search: "" });
                return aAll;
            });
        },

        /* ---------- master list ---------- */

        _masterRows: function (aTechs) {
            var target = this._shared.getProperty("/target");
            var sSeg = this._f.seg;
            var sSearch = ((this._shared.getProperty("/techs") || {}).search || "").toLowerCase();
            var fnSeg = Calc.segmentFilter(sSeg, target);
            return (aTechs || []).filter(function (t) {
                return fnSeg(t) && (!sSearch || String(t.name || "").toLowerCase().indexOf(sSearch) > -1 ||
                    String(t.user || "").toLowerCase().indexOf(sSearch) > -1);
            }).sort(Calc.compareTechnicians);
        },

        _renderMaster: function (aTechs) {
            var that = this;
            var f = this._f;
            var aRows = this._masterRows(aTechs);
            var sSegKey = { all: "sync.segAll", failures: "sync.segFailures", below: "sync.segBelow", open: "sync.segOpen" }[f.seg] || "sync.segAll";
            var sRange = f.from.getMonth() === f.to.getMonth() && f.from.getFullYear() === f.to.getFullYear()
                ? String(f.from.getDate()).padStart(2, "0") + "–" + Calc.fmtDayMonth(f.to)
                : Calc.fmtDayMonth(f.from) + " – " + Calc.fmtDayMonth(f.to);
            this._aMasterRows = aRows.map(function (t) {
                return {
                    id: t.id,
                    name: t.name,
                    sub: that._t("sync.masterSub", [t.user, t.failed]),
                    rateText: pct(t.rate),
                    health: t.health,
                    selected: t.id === that._sId
                };
            });
            this._ui.setProperty("/master/rows", this._aMasterRows);
            this._ui.setProperty("/master/title", this._t("sync.masterTitle", [this._t(sSegKey), aRows.length]));
            this._ui.setProperty("/master/subtitle", this._t("sync.masterSubtitle", [sRange]));
            this._ui.setProperty("/master/footer", this._t("sync.masterFooter", [Math.min(30, aRows.length), aRows.length]));
            this._ui.setProperty("/busy/master", false);
        },

        onMasterUpdated: function () {
            var oList = this.byId("syncMasterList");
            var iTotal = (this._aMasterRows || []).length;
            this._ui.setProperty("/master/footer", this._t("sync.masterFooter", [oList ? Math.min(oList.getItems().length, iTotal) : iTotal, iTotal]));
        },

        /* Another technician: replaces the current history entry, so Back does not walk through every technician. */
        onMasterSelect: function (oEvent) {
            var oItem = oEvent.getParameter("listItem");
            var oCtx = oItem && oItem.getBindingContext("ui");
            if (!oCtx) { return; }
            var sId = oCtx.getProperty("id");
            if (sId === this._sId) { return; }
            this.getAppComponent().getRouter().navTo("syncTechnician", {
                technicianId: encodeURIComponent(sId),
                query: this._query(this._f)
            }, true);
        },

        /* ---------- section 10: header, figures, tips ---------- */

        _renderHeaderAndFigures: function (target, aTechs, oHeader, oFigs, aVersions) {
            var m = this._ui;
            var f = this._f;
            var T = oFigs.totals || {};
            var N = Calc.num(T.NumberOfSyncs), S = Calc.num(T.SuccessfulSyncs), F = Calc.num(T.FailedSyncs);
            var iOpen = Calc.num(T.OpenSyncs), iOver = Calc.num(T.OpenOverOneDaySyncs);
            var iInitial = Calc.num(T.InitialSyncs), iDelta = Calc.num(T.DeltaSyncs), iActive = Calc.num(T.ActiveDays);
            var aFailedByDay = (oFigs.failedByDay || []).map(function (r) {
                return { date: Calc.parseDate(r.SyncDate), failed: Calc.num(r.FailedSyncs) };
            });
            var iFailedDays = aFailedByDay.length;

            /* name, user, application: registration first, list 9 as fallback */
            var oTech = (aTechs || []).filter(function (t) { return t.id === this._sId; }, this)[0] || {};
            var sName = (oHeader && oHeader.TechnicianName) || oTech.name || (oHeader && oHeader.MobileUser) || oTech.user || "";
            var sUser = (oHeader && oHeader.MobileUser) || oTech.user || "";
            var sApp = (oHeader && oHeader.MobileApplication) || oTech.app || "";
            var dReg = oHeader && oHeader.RegisteredOnDate ? Calc.parseDate(oHeader.RegisteredOnDate) : null;

            var rate = Calc.rate(S, F);
            var sHealth = Calc.health(rate, target);
            var oHealth = HEALTH[sHealth];
            var aLine = [sUser];
            if (dReg) { aLine.push(this._t("sync.registered", [oRegDate.format(dReg)])); }
            if (sApp) { aLine.push(sApp); }

            var sNewest = Calc.newestVersion((aVersions || []).map(function (r) { return r.MobileApplication; }));
            var bOutdated = !!sApp && !!sNewest && Calc.compareVersions(sApp, sNewest) < 0;

            m.setProperty("/noSyncs", N === 0);
            m.setProperty("/header", {
                name: sName,
                initials: Calc.initials(sName),
                line: aLine.join(" · "),
                health: sHealth,
                healthText: N === 0 ? "" : this._t(oHealth.text),
                healthState: oHealth.state,
                outdated: bOutdated && N > 0,
                openText: iOpen > 0 ? this._t("sync.tagOpen", [iOpen]) : ""
            });
            this._sUser = sUser;
            m.setProperty("/infoStrip", this._t("sync.infoStrip", [sUser]));

            /* team figures from list 9 */
            var aAll = aTechs || [];
            var tS = 0, tF = 0;
            aAll.forEach(function (t) { tS += t.successful; tF += t.failed; });
            var dLast = Calc.parseTimestamp(oFigs.last);
            var dToday = sod(new Date());
            var sLastNote = this._t("sync.figLastNone");
            if (dLast) {
                var iDiff = PeriodHelper.daysBetween(sod(dLast), dToday);
                sLastNote = iDiff === 0 ? this._t("sync.figToday", [Calc.fmtDayMonth(dLast)])
                    : iDiff === 1 ? this._t("sync.figYesterday", [Calc.fmtDayMonth(dLast)]) : Calc.fmtDayMonth(dLast);
            }
            var rr = rate === null ? null : Calc.round(rate, 1);
            var median = Calc.median(aAll.map(function (t) { return t.initial; }));
            m.setProperty("/figures", [
                { label: this._t("sync.figRate"), value: pct(rate), note: this._t("sync.figTeam", [pct(Calc.rate(tS, tF)), target]),
                    state: rr === null ? "" : rr < Calc.CRITICAL_RATE ? "error" : rr < target ? "warning" : "" },
                { label: this._t("sync.colSyncs"), value: int(N),
                    note: this._t("sync.figPerDay", [dec1(iActive > 0 ? N / iActive : null)]), state: "" },
                { label: this._t("sync.colFailed"), value: int(F), state: F > 0 ? "error" : "",
                    note: this._t("sync.figFailedDays", [iFailedDays, iActive]) },
                { label: this._t("sync.colOpen"), value: int(iOpen), state: "",
                    note: iOpen > 0 ? this._t("sync.figOpenOver", [iOver]) : this._t("sync.figNoneOpen") },
                { label: this._t("sync.colLastSuccessful"), value: dLast ? oHHmm.format(dLast) : "–", note: sLastNote, state: "" },
                { label: this._t("sync.colInitial"), value: int(iInitial), state: "",
                    note: this._t("sync.figMedian", [oFloatMax1.format(median)]) }
            ]);

            /* tips */
            var that = this;
            var sVersion = Calc.versionLabel(sApp);
            var aTips = Calc.techTips({
                activeDays: iActive, failedDays: iFailedDays, failed: F, initial: iInitial, teamMedian: median,
                periodDays: f.periodDays, failedByDay: aFailedByDay
            }).map(function (t) {
                var o = { kind: t.kind, icon: t.kind === "warning" ? "sap-icon://warning" : "sap-icon://message-information" };
                if (t.id === "pattern") {
                    o.title = that._t("sync.tipPatternTitle");
                    o.body = that._t("sync.tipPatternBody", [sVersion]);
                } else if (t.id === "peak") {
                    o.title = that._t("sync.tipPeakTitle", [Calc.fmtDay(t.data.date)]);
                    o.body = that._t("sync.tipPeakBody", [t.data.n, t.data.total]);
                } else {
                    o.title = that._t("sync.tipInitialTitle", [t.data.n, t.data.days]);
                    o.body = that._t("sync.tipInitialBody");
                }
                return o;
            });
            m.setProperty("/tips", aTips);

            m.setProperty("/sessions/counts", { all: N, initial: iInitial, delta: iDelta });
            m.setProperty("/sessions/title", this._t("sync.sessionsTitle", [int(N)]));
            m.setProperty("/busy/header", false);
        },

        /* ---------- section 11: timeline ---------- */

        _renderTimeline: function (aRows, fromTl) {
            var that = this;
            var f = this._f;
            var aSessions = aRows.map(function (r) {
                var d = Calc.parseDate(r.SyncDate);
                var iMin = Calc.timeMinutes(r.SyncStartTime) || 0;
                return {
                    id: r.SyncSessionInternal,
                    date: d,
                    minutes: iMin,
                    status: r.SyncStatus,
                    tip: Calc.fmtDayMonth(d) + " " + Calc.timeHHmm(r.SyncStartTime) + " · " + r.SyncStatusText + " · " + r.SyncTypeText
                };
            });
            var aDays = Calc.earlyFailureDays(aSessions);
            var sFinding = "";
            if (aDays.length) {
                var bSameMonth = aDays.every(function (d) { return d.getMonth() === aDays[0].getMonth(); });
                var aText = aDays.map(function (d) {
                    return bSameMonth ? Calc.WEEKDAYS_SHORT[Calc.weekdayIndex(d)] + " " + d.getDate() : Calc.fmtDay(d);
                });
                var sList = aText.length > 1 ? aText.slice(0, -1).join(", ") + " " + that._t("sync.and") + " " + aText[aText.length - 1] : aText[0];
                if (bSameMonth) { sList += " " + Calc.MONTHS[aDays[0].getMonth()]; }
                sFinding = this._t("sync.tlFinding", [sList]);
            }
            this._ui.setProperty("/timeline", {
                days: { start: fromTl, end: f.to },
                sessions: aSessions,
                note: PeriodHelper.daysBetween(f.from, f.to) > 30 ? this._t("sync.tlLast31") : "",
                finding: sFinding
            });
            this._ui.setProperty("/busy/timeline", false);
        },

        /* ---------- section 12: sessions ---------- */

        _sessionFilter: function (sType) {
            var f = this._f;
            var a = [
                new Filter("MobileUserInternal", FilterOperator.EQ, this._sId),
                new Filter("SyncDate", FilterOperator.GE, PeriodHelper.toEdmDate(f.from)),
                new Filter("SyncDate", FilterOperator.LE, PeriodHelper.toEdmDate(f.to))
            ];
            if (f.syncType && f.syncType !== "A") { a.push(new Filter("SyncType", FilterOperator.EQ, f.syncType)); }
            if (sType) { a.push(new Filter("SyncType", FilterOperator.EQ, sType)); }
            return new Filter({ filters: a, and: true });
        },

        _bindSessions: function () {
            var that = this;
            var oTable = this.byId("syncSessionsTable");
            var oDate = DateFormat.getDateInstance({ pattern: "dd MMM yyyy" });
            if (!this._oSessionTemplate) {
                this._oSessionTemplate = new ColumnListItem({
                    cells: [
                        new Text({ text: { path: "analytics>SyncDate", targetType: "any", formatter: function (v) { return v ? that._fmtDate(v) : "–"; } } }),
                        new Text({ text: { path: "analytics>SyncStartTime", targetType: "any", formatter: Calc.timeHHmm } }),
                        new Text({ text: { path: "analytics>SyncEndTime", targetType: "any", formatter: Calc.timeHHmm } }),
                        new ObjectStatus({
                            text: "{analytics>SyncStatusText}", inverted: true,
                            state: { path: "analytics>SyncStatusCriticality", formatter: function (c) {
                                return { 3: "Success", 2: "Warning", 1: "Error" }[c] || "None";
                            } }
                        }),
                        new Text({ text: "{analytics>SyncTypeText}" })
                    ]
                });
            }
            this._oDateFmt = oDate;
            oTable.unbindItems();
            oTable.bindItems({
                path: "analytics>/SyncSessionDetail",
                template: this._oSessionTemplate,
                templateShareable: true,
                filters: this._sessionFilter(),
                parameters: {
                    $count: true,
                    $select: "SyncSessionInternal,SyncDate,SyncStartTime,SyncEndTime,SyncStatus,SyncStatusText,SyncStatusCriticality,SyncType,SyncTypeText",
                    $orderby: "SyncDate desc,SyncStartTime desc"
                }
            });
            this._ui.setProperty("/busy/sessions", false);
        },

        _fmtDate: function (sIso) {
            /* TEMP debug: remove once the date problem is solved */
            console.log("_fmtDate input:", typeof sIso, JSON.stringify(sIso), "length", String(sIso).length, "parsed:", Calc.parseDate(sIso));
            var d = Calc.parseDate(sIso);
            console.log(d,sIso)
            return d ? (this._oDateFmt || DateFormat.getDateInstance({ pattern: "dd MMM yyyy" })).format(d) : "–";
        },

        /* All / Initial / Delta: filters the table on SyncType. */
        onSessionsType: function () {
            var sType = this._ui.getProperty("/sessions/type");
            var oBinding = this.byId("syncSessionsTable").getBinding("items");
            if (oBinding) { oBinding.filter(this._sessionFilter(sType === "all" ? "" : sType)); }
        },

        onSessionsUpdated: function () {
            var oTable = this.byId("syncSessionsTable");
            var oBinding = oTable.getBinding("items");
            var iTotal = oBinding && oBinding.getLength ? oBinding.getLength() : oTable.getItems().length;
            this._ui.setProperty("/sessions/footer", this._t("sync.sessionsFooter", [Math.min(oTable.getItems().length, iTotal), iTotal]));
            /* title count follows the active filter (All / Initial / Delta) */
            this._ui.setProperty("/sessions/title", this._t("sync.sessionsTitle", [int(iTotal)]));
        },

        onSessionsExport: function () {
            var that = this;
            var f = this._f;
            var sType = this._ui.getProperty("/sessions/type");
            this._svc.loadSessions(f, this._sId, f.from, f.to, sType === "all" ? "" : sType).then(function (aRows) {
                var aData = aRows.map(function (r) {
                    return {
                        date: Calc.parseDate(r.SyncDate), start: Calc.timeHHmm(r.SyncStartTime), end: Calc.timeHHmm(r.SyncEndTime),
                        result: r.SyncStatusText, type: r.SyncTypeText
                    };
                });
                var sUser = that._sUser || "technician";
                sap.ui.require(["sap/ui/export/Spreadsheet", "sap/ui/export/library"], function (Spreadsheet, exportLibrary) {
                    var T = exportLibrary.EdmType;
                    var oSheet = new Spreadsheet({
                        workbook: {
                            columns: [
                                { label: that._t("sync.colDate"), property: "date", type: T.Date },
                                { label: that._t("sync.colStart"), property: "start", type: T.String },
                                { label: that._t("sync.colEnd"), property: "end", type: T.String },
                                { label: that._t("sync.colResult"), property: "result", type: T.String },
                                { label: that._t("sync.colSyncType"), property: "type", type: T.String }
                            ]
                        },
                        dataSource: aData,
                        fileName: "Sync_Sessions_" + sUser + "_" + PeriodHelper.toEdmDate(f.from) + "_" + PeriodHelper.toEdmDate(f.to) + ".xlsx",
                        worker: false
                    });
                    oSheet.build().finally(function () { oSheet.destroy(); });
                });
            }).catch(function (e) { that._fail("sessions", e); });
        },

        /* ---------- back ---------- */

        /*
         * Back to the tab with every filter, the segment, the search and the scroll position as they were:
         * history.go(-1) when the previous hash belongs to the app, otherwise the main route with the Sync Health
         * tab selected (the filters travel in "syncShared.pending").
         */
        onBackToOverview: function () {
            var sPrev = History.getInstance().getPreviousHash();
            var oRouter = this.getAppComponent().getRouter();
            if (sPrev !== undefined && !/^sync\/technician\//.test(sPrev) && this._shared.getProperty("/mainReady")) {
                window.history.go(-1);
                return;
            }
            var f = this._f;
            this._shared.setProperty("/pending", {
                from: f.from, to: f.to, apps: f.apps, syncType: f.syncType, seg: f.seg
            });
            oRouter.navTo("TechnicianUtilization", {}, true);
        }
    });
});
