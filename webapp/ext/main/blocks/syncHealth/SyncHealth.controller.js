sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Component",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/format/NumberFormat",
    "sap/ui/core/format/DateFormat",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/viz/ui5/controls/VizTooltip",
    "evora/ssamanalyticstool/model/PeriodHelper",
    "evora/ssamanalyticstool/model/SyncRateCalc",
    "evora/ssamanalyticstool/model/SyncRateService"
], function (Controller, Component, JSONModel, NumberFormat, DateFormat, MessageBox, MessageToast, VizTooltip, PeriodHelper, Calc, SyncRateService) {
    "use strict";

    /*
     * SyncHealth – controller of the "Sync Health" block (Synchronization Rate, KPI 2).
     *
     * The block view (SyncHealthBlock.view.xml) uses this controller, so the event handlers of its fragments
     * (".onGo", ".onSyncGranularityChange", …) resolve here. Same pattern as the Technician Utilization block.
     *
     * Data lives in the block view's own "ui" JSON model:
     *   /filter (incl. /filter/syncType), /apps, /techList, /syncTypes, /sync/... (everything the sections show).
     * The block loads its data on the first rendering, i.e. when the Sync Health tab is first opened.
     */

    var oInt = NumberFormat.getIntegerInstance({ groupingEnabled: true });
    var oFloat1 = NumberFormat.getFloatInstance({ minFractionDigits: 1, maxFractionDigits: 1, groupingEnabled: true });
    var oDayTime = DateFormat.getDateTimeInstance({ pattern: "dd MMM HH:mm" });
    var oDateTime = DateFormat.getDateTimeInstance({ pattern: "dd MMM yyyy, HH:mm" });
    var oFullDay = DateFormat.getDateInstance({ pattern: "EEE dd MMM yyyy" });

    var COLORS = {
        successful: "rgb(88,153,218)",
        failed: "rgb(187,0,0)",
        open: "rgb(186,195,204)",
        openOverOneDay: "rgb(91,115,140)",
        rateLine: "rgb(232,116,59)",
        initial: "rgb(0,128,120)",
        delta: "rgb(88,153,218)",
        text: "rgb(19,30,41)"
    };

    var SECTIONS = ["insights", "kpi", "trend", "initialDelta", "daily", "hours", "techs"];

    function int(v) { return v === null || v === undefined ? "–" : oInt.format(Math.round(v)); }
    function dec1(v) { return v === null || v === undefined || isNaN(v) ? "–" : oFloat1.format(Calc.round(v, 1)); }
    function pct(v) { return v === null || v === undefined || isNaN(v) ? "–" : dec1(v) + " %"; }
    function arrow(v) { return v >= 0 ? "▲ " : "▼ "; }
    function esc(s) {
        return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
        });
    }
    function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

    /* State of a comparison line: bUpIsGood → up Success / down sDownState, otherwise the reverse. */
    function deltaState(v, bUpIsGood, sBadState) {
        if (v === null || v === undefined || Math.abs(v) < 1e-9) { return "None"; }
        var bGood = bUpIsGood ? v > 0 : v < 0;
        return bGood ? "Success" : (sBadState || "Error");
    }

    function emptySync() {
        var busy = {}, error = {};
        SECTIONS.forEach(function (s) { busy[s] = false; error[s] = ""; });
        return {
            loaded: false,
            asOf: "",
            target: null,
            appliedSyncType: "A",
            noData: false,
            showTechLevel: true,
            busy: busy,
            error: error,
            insights: [],
            kpi: { rate: null, cmp: false },
            trend: { granularity: "D", rows: [], subtitle: "", targetText: "", dayEnabled: true },
            outcomes: { segments: [], legend: [], centerValue: "" },
            initDelta: { mode: "syncs", data: null, segments: [], legend: [], centerValue: "", centerLabel: "",
                rateTitle: "", rateHtml: "", calloutHtml: "" },
            daily: { html: "", facts: {} },
            hours: { mode: "volume", matrix: null, html: "", subtitle: "" },
            techs: { all: [], rows: [], counts: { all: 0, failures: 0, below: 0, open: 0 }, segment: "all",
                search: "", title: "", footer: "" }
        };
    }

    return Controller.extend("evora.ssamanalyticstool.ext.main.blocks.syncHealth.SyncHealth", {

        /* ---------- lifecycle ---------- */

        /* Creates the "ui" model of the block. */
        onInit: function () {
            var today = startOfDay(new Date());
            this._syncUi = new JSONModel({
                currentDate: today,
                filter: {
                    from: today, to: today, periodType: "THIS_MONTH", periodState: "None", periodHint: "",
                    compare: "PREVIOUS", comparison: null, comparisonText: "", comparisonHint: "",
                    apps: [], techs: [], syncType: "A"
                },
                apps: [],
                techList: [],
                syncTypes: [
                    { SyncType: "A", SyncTypeText: "All" },
                    { SyncType: "I", SyncTypeText: "Initial" },
                    { SyncType: "D", SyncTypeText: "Delta" }
                ],
                sync: emptySync()
            });
            this._syncUi.setSizeLimit(10000);
            this.getView().setModel(this._syncUi, "ui");
            this._syncCustom = null;
            this._syncSetFilters("THIS_MONTH", "PREVIOUS");
            this._syncSetupChart();
            this._syncInitShared();
        },

        /* ---------- hand-over to / from the technician drill-down ---------- */

        /*
         * Returns the app component. A plain controller has no getAppComponent() like the FPM PageController has,
         * so the owner chain of the block view is followed up to the AppComponent (it holds the router, the
         * "syncShared" model and the manifest config). Falls back to the direct owner.
         */
        _getAppComponent: function () {
            var oOwner = Component.getOwnerComponentFor(this.getView());
            var oComp = oOwner;
            while (oComp && !oComp.isA("sap.fe.core.AppComponent")) {
                oComp = Component.getOwnerComponentFor(oComp);
            }
            return oComp || oOwner;
        },

        /* The scrollable page of the main view that hosts this block (null if not found). */
        _getPage: function () {
            var o = this.getView().getParent();
            while (o && !(o.isA && o.isA("sap.m.Page"))) { o = o.getParent && o.getParent(); }
            return o || null;
        },

        _syncShared: function () {
            try { return this._getAppComponent().getModel("syncShared"); } catch (e) { return null; }
        },

        /*
         * Marks the block as created, restores the scroll position when the drill-down returns via the main route and
         * applies filters the drill-down left in "pending" (deep link / reload: the block did not exist yet).
         * Main.controller selects the Sync Health tab in that case, the block then loads with these filters.
         */
        _syncInitShared: function () {
            var oShared = this._syncShared();
            if (!oShared) { return; }
            oShared.setProperty("/mainReady", true);

            try {
                var oRoute = this._getAppComponent().getRouter().getRoute("TechnicianUtilization");
                if (oRoute) { oRoute.attachPatternMatched(this._syncOnMainRoute, this); }
            } catch (e) { /* no router */ }

            var p = oShared.getProperty("/pending");
            if (!p) { return; }
            oShared.setProperty("/pending", null);
            this._syncCustom = { start: p.from, end: p.to };
            this._syncUi.setProperty("/filter/apps", (p.apps || []).slice());
            this._syncUi.setProperty("/filter/syncType", p.syncType || "A");
            this._syncUi.setProperty("/sync/techs/segment", p.seg || "all");
            this._syncUi.setProperty("/filter/from", p.from);
            this._syncUi.setProperty("/filter/to", p.to);
            this._syncSetFilters("CUSTOM", this._syncUi.getProperty("/filter/compare"));
        },

        /* Back from the drill-down through the main route: scroll position as it was. */
        _syncOnMainRoute: function () {
            var oShared = this._syncShared();
            var iTop = oShared && oShared.getProperty("/scrollTop");
            if (iTop === null || iTop === undefined) { return; }
            oShared.setProperty("/scrollTop", null);
            var oPage = this._getPage();
            setTimeout(function () { if (oPage) { oPage.scrollTo(iTop, 0); } }, 50);
        },

        /* Runs once before the first rendering (first open of the tab) and starts the initial load. */
        onBeforeRendering: function () {
            if (this._pSyncStarted) { return; }
            this._pSyncStarted = this._syncStart();
        },

        onExit: function () {
            if (this._oTrendTooltip) {
                this._oTrendTooltip.destroy();
                this._oTrendTooltip = null;
            }
            try {
                var oRoute = this._getAppComponent().getRouter().getRoute("TechnicianUtilization");
                if (oRoute) { oRoute.detachPatternMatched(this._syncOnMainRoute, this); }
            } catch (e) { /* no router */ }
        },

        /* First open: texts, configuration, value helps and target, then the first load. */
        _syncStart: function () {
            var that = this;
            var f = this._syncUi.getProperty("/filter");
            this._syncSetFilters(f.periodType, f.compare);   // i18n texts are available now
            this._syncSetTrendAxisTitles();
            this._syncUi.setProperty("/sync/showTechLevel", this._syncConfig().showTechnicianLevel !== false);
            this._syncService = new SyncRateService(this._syncModel());
            return this._syncService.init()
                .then(function () { return that._syncLoadValueHelps(); })
                .then(function () { return that._syncLoadAll(); })
                .catch(function (oError) { that._syncFatal(oError); });
        },

        _syncModel: function () {
            return this.getView().getModel("analytics") || this._getAppComponent().getModel("analytics");
        },

        /* sap.ui5/config: showTechnicianLevel (default true) and syncRate settings. */
        _syncConfig: function () {
            try {
                var oComp = this._getAppComponent();
                var m = oComp.getManifestEntry("/sap.ui5/config") || {};
                return { showTechnicianLevel: m.showTechnicianLevel, syncRate: m.syncRate || {} };
            } catch (e) {
                return { showTechnicianLevel: true, syncRate: {} };
            }
        },

        /* i18n text with fallback to the key (the i18n model may not be ready in onInit). */
        _t: function (sKey, aArgs) {
            try {
                return this.getView().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
            } catch (e) {
                return sKey;
            }
        },

        /* ---------- value helps ---------- */

        _syncLoadValueHelps: function () {
            var that = this;
            var oModel = this._syncModel();
            var list = function (sPath, sSelect) {
                var b = oModel.bindList(sPath, undefined, undefined, undefined, { $select: sSelect });
                return b.requestContexts(0, Infinity).then(function (a) {
                    var r = a.map(function (c) { return c.getObject(); });
                    b.destroy();
                    return r;
                });
            };
            return Promise.all([
                list("/MobileApplicationVH", "MobileApplication"),
                list("/Technician", "MobileUserInternal,MobileUser,TechnicianName"),
                this._syncService.loadSyncTypes().catch(function () { return null; }),
                this._syncService.loadTarget().catch(function () { return null; })
            ]).then(function (r) {
                that._syncUi.setProperty("/apps", r[0]);

                /* one entry per MobileUser for the filter; all registrations (MobileUserInternal) kept for the requests */
                var mIds = {}, aTechs = [];
                r[1].forEach(function (t) {
                    if (!t.MobileUser) { return; }
                    if (!mIds[t.MobileUser]) {
                        mIds[t.MobileUser] = [];
                        aTechs.push({ MobileUser: t.MobileUser, TechnicianName: t.TechnicianName || t.MobileUser });
                    }
                    if (t.MobileUserInternal !== undefined && t.MobileUserInternal !== null) {
                        mIds[t.MobileUser].push(t.MobileUserInternal);
                    }
                });
                aTechs.sort(function (a, b) { return a.TechnicianName.localeCompare(b.TechnicianName); });
                that._syncTechIds = mIds;
                that._syncUi.setProperty("/techList", aTechs);

                if (r[2] && r[2].length) {
                    var order = { A: 1, I: 2, D: 3 };
                    r[2].sort(function (a, b) { return (order[a.SyncType] || 9) - (order[b.SyncType] || 9); });
                    that._syncUi.setProperty("/syncTypes", r[2]);
                }
                var cfgTarget = that._syncConfig().syncRate.fallbackTargetPct;
                that._syncUi.setProperty("/sync/target", r[3] !== null ? r[3] : (cfgTarget !== undefined ? cfgTarget : null));
            });
        },

        /* ---------- filter bar (shared fragment handlers) ---------- */

        _syncSetFilters: function (sType, sMode) {
            var m = this._syncUi;
            var oPeriod = PeriodHelper.getPeriod(sType, m.getProperty("/currentDate"), this._syncCustom);
            var oComp = PeriodHelper.getComparison(sType, oPeriod, sMode);
            m.setProperty("/filter/periodType", sType);
            m.setProperty("/filter/compare", sMode);
            if (oPeriod) {
                m.setProperty("/filter/from", oPeriod.start);
                m.setProperty("/filter/to", oPeriod.end);
            }
            m.setProperty("/filter/periodState", oPeriod ? "None" : "Error");
            m.setProperty("/filter/comparison", oComp);
            m.setProperty("/filter/comparisonText", PeriodHelper.fmtRange(oComp));
            var sTypeText = this._t("xtit.periodType_" + sType);
            m.setProperty("/filter/periodHint", !oPeriod ? "" : sType === "CUSTOM"
                ? this._t("xtit.periodHintCustom", [PeriodHelper.daysBetween(oPeriod.start, oPeriod.end) + 1])
                : this._t("xtit.periodHintFixed", [PeriodHelper.daysBetween(oPeriod.start, oPeriod.end) + 1, sTypeText]));
            m.setProperty("/filter/comparisonHint", oComp
                ? this._t("xtit.comparisonHint", [PeriodHelper.daysBetween(oComp.start, oComp.end) + 1])
                : this._t("xtit.notApplicable"));
        },

        onFilterChange: function () {
            var f = this._syncUi.getProperty("/filter");
            if (f.periodType === "CUSTOM" && f.from && f.to) {
                this._syncCustom = { start: f.from, end: f.to };
            }
            this._syncSetFilters(f.periodType, f.compare);
        },

        onCustomRangeChange: function (oEvent) {
            var oSrc = oEvent.getSource();
            this._syncCustom = { start: oSrc.getDateValue(), end: oSrc.getSecondDateValue() };
            this._syncSetFilters("CUSTOM", this._syncUi.getProperty("/filter/compare"));
        },

        /* Go: data reloads only here. */
        onGo: function () {
            var f = this._syncUi.getProperty("/filter");
            if (f.periodState === "Error") { return; }
            if (!f.from || !f.to) {
                MessageToast.show(this._t("sync.selectPeriod"));
                return;
            }
            if (!this._syncService) { return; }   // first load still running
            this._syncLoadAll();
        },

        /* Filter object for the service, built from the filter bar. */
        _syncFilters: function () {
            var f = this._syncUi.getProperty("/filter");
            var today = startOfDay(new Date());
            var mIds = this._syncTechIds || {};
            var aIds = [];
            (f.techs || []).forEach(function (u) { aIds = aIds.concat(mIds[u] || []); });
            var to = startOfDay(f.to) > today ? today : startOfDay(f.to);
            return {
                from: startOfDay(f.from),
                to: to,
                today: today,
                periodType: f.periodType,
                apps: (f.apps || []).slice(),
                syncType: f.syncType || "A",
                techIds: aIds,
                hasTechFilter: (f.techs || []).length > 0,
                prev: f.comparison ? { from: f.comparison.start, to: f.comparison.end } : null
            };
        },

        /* ---------- loading ---------- */

        _syncBusy: function (sSection, bBusy) { this._syncUi.setProperty("/sync/busy/" + sSection, bBusy); },

        /* Error inside one card; the other cards keep working. 403 / missing binding → one MessageBox for the tab. */
        _syncSectionError: function (sSection, oError) {
            this._syncBusy(sSection, false);
            var iStatus = oError && oError.status;
            if (iStatus === 403 || iStatus === 404) {
                this._syncFatal(oError);
                return;
            }
            this._syncUi.setProperty("/sync/error/" + sSection, (oError && oError.message) || String(oError));
        },

        _syncFatal: function () {
            SECTIONS.forEach(function (s) { this._syncBusy(s, false); }, this);
            if (this._bSyncFatalShown) { return; }
            this._bSyncFatalShown = true;
            MessageBox.error(this._t("sync.serviceUnavailable"));
        },

        /*
         * One Go: all requests start in parallel and go out in one $batch ("$auto" group);
         * each section renders as soon as its data arrives.
         */
        _syncLoadAll: function () {
            var that = this;
            var f = this._syncFilters();
            var svc = this._syncService;
            var target = this._syncUi.getProperty("/sync/target");
            this._syncFilter = f;
            this._bSyncFatalShown = false;

            SECTIONS.forEach(function (s) {
                that._syncBusy(s, true);
                that._syncUi.setProperty("/sync/error/" + s, "");
            });
            this._syncUi.setProperty("/sync/appliedSyncType", f.syncType);
            this._syncUi.setProperty("/sync/asOf", this._t("sync.asOf", [oDateTime.format(new Date())]));

            /* trend granularity default per Period Type (Day only up to 13 months back) */
            var bDay = Calc.dayGranularityAvailable(f.from, f.today);
            var g = Calc.defaultGranularity(f.periodType, f.from, f.to);
            if (g === "D" && !bDay) { g = "W"; }
            this._syncUi.setProperty("/sync/trend/dayEnabled", bDay);
            this._syncUi.setProperty("/sync/trend/granularity", g);

            /* section 3 (+4 Day, 5, insight 1): day rows A for period and comparison period */
            var pDays = svc.loadSyncFacts(f, "D", f.from, f.to, "within");
            var pPrevDays = f.prev ? svc.loadSyncFacts(f, "D", f.prev.from, f.prev.to, "within") : Promise.resolve(null);
            var pCounts = svc.loadTechnicianCounts(f, f.from, f.to);
            var pPrevCounts = f.prev ? svc.loadTechnicianCounts(f, f.prev.from, f.prev.to) : Promise.resolve(null);
            var pOpen = svc.loadOpenOverOneDay(f, f.from, f.to);

            var pKpi = Promise.all([pDays, pPrevDays, pCounts, pPrevCounts, pOpen]).then(function (r) {
                that._syncRenderKpi(r[0], r[1], r[2], r[3], r[4], f, target);
                that._syncBusy("kpi", false);
                return { days: r[0], counts: r[2] };
            }).catch(function (e) { that._syncSectionError("kpi", e); return null; });

            /* section 4 */
            var pTrend = this._syncLoadTrend(g, pDays);

            /* section 6 */
            var pInit = svc.loadInitialDelta(f, f.from, f.to).then(function (aRows) {
                var data = Calc.initialDelta(aRows);
                that._syncUi.setProperty("/sync/initDelta/data", data);
                that._syncRenderInitialDelta();
                that._syncBusy("initialDelta", false);
                return data;
            }).catch(function (e) { that._syncSectionError("initialDelta", e); return null; });

            /* section 7 (version markers are loaded once per session: whole history) */
            var oWindow = Calc.calendarWindow(f.to);
            this._pSyncVersions = this._pSyncVersions || svc.loadVersionMarkers().catch(function () { return []; });
            Promise.all([svc.loadDailyHealth(f, oWindow, f.to), this._pSyncVersions]).then(function (r) {
                that._syncRenderCalendar(r[0], r[1], oWindow, f, target);
                that._syncBusy("daily", false);
            }).catch(function (e) { that._syncSectionError("daily", e); });

            /* section 8: last 4 weeks up to the period end */
            var hoursFrom = Calc.addDays(f.to, -27);
            svc.loadHourMatrix(f, hoursFrom, f.to).then(function (aRows) {
                that._syncUi.setProperty("/sync/hours/matrix", Calc.hourMatrix(aRows, 4, 1));
                that._syncUi.setProperty("/sync/hours/subtitle", that._t("sync.hoursSubtitle",
                    [Calc.fmtDayMonth(hoursFrom), Calc.fmtDayMonth(f.to)]));
                that._syncRenderHours();
                that._syncBusy("hours", false);
            }).catch(function (e) { that._syncSectionError("hours", e); });

            /* section 9 */
            var bTechLevel = this._syncUi.getProperty("/sync/showTechLevel");
            var pTechs = bTechLevel ? svc.loadTechnicians(f, f.from, f.to).then(function (r) {
                var aTechs = Calc.mergeTechnicians(r.rows, r.last, r.daily, target);
                that._syncSetTechnicians(aTechs, f);
                that._syncBusy("techs", false);
                return aTechs;
            }).catch(function (e) { that._syncSectionError("techs", e); return null; }) : Promise.resolve(null);
            if (!bTechLevel) { this._syncBusy("techs", false); }

            /* section 2 (insights): rule 3 peak and rule 4 versions in parallel, rule 1 needs the dip day first */
            var pPeak = f.syncType === "A" ? svc.loadInitialPeak(f, f.from, f.to).catch(function () { return null; }) : Promise.resolve(null);
            var pVersions = svc.loadVersions(f, f.from, f.to).catch(function () { return []; });
            var pDip = pKpi.then(function (k) {
                if (!k) { return { dip: null, versions: null }; }
                var dayRows = that._syncDayRows(k.days);
                var t = Calc.sumRows(k.days);
                var dip = Calc.findDipDay(dayRows, Calc.rate(t.SuccessfulSyncs, t.FailedSyncs));
                return dip ? svc.loadDipVersions(f, dip.date).then(function (a) { return { dip: dip, versions: a }; },
                    function () { return { dip: dip, versions: null }; }) : { dip: null, versions: null };
            });

            return Promise.all([pKpi, pTrend, pInit, pTechs, pPeak, pVersions, pDip]).then(function (r) {
                that._syncRenderInsights(r[0], r[2], r[3], r[4], r[5], r[6], f, target);
                that._syncBusy("insights", false);
                that._syncUi.setProperty("/sync/loaded", true);
            }).catch(function (e) { that._syncSectionError("insights", e); });
        },

        /* Day rows as { date, successful, failed } for the insight rules. */
        _syncDayRows: function (aRows) {
            return (aRows || []).map(function (r) {
                return { date: Calc.parseDate(r.PeriodStartDate), successful: Calc.num(r.SuccessfulSyncs), failed: Calc.num(r.FailedSyncs) };
            });
        },

        /* ---------- section 3 + 5: key figures and outcomes ---------- */

        _syncRenderKpi: function (aDays, aPrevDays, oCounts, oPrevCounts, oOpen, f, target) {
            var m = this._syncUi;
            var tot = Calc.sumRows(aDays);
            var k = Calc.keyFigures(tot, target);
            var bCmp = !!(f.prev && aPrevDays);
            var p = bCmp ? Calc.keyFigures(Calc.sumRows(aPrevDays), target) : null;
            /* Selected text of the "Compare with" dropdown in the filter bar (e.g. "Previous period"). */
            var oCompareSelect = this.byId("fCompare");
            var oCompareItem = oCompareSelect && oCompareSelect.getSelectedItem();
            var sCompareText = oCompareItem ? oCompareItem.getText() : "";
            /* Shown in the key figure delta lines instead of the comparison period range. */
            var sVs = bCmp ? this._t("sync.vs", [sCompareText || PeriodHelper.fmtRange({ start: f.prev.from, end: f.prev.to })]) : "";

            m.setProperty("/sync/noData", tot.NumberOfSyncs === 0);

            var kpi = {
                cmp: bCmp,
                rate: k.rate === null ? null : Calc.round(k.rate, 1),
                onTarget: k.onTarget,
                statusText: k.onTarget ? this._t("sync.onTarget") : this._t("sync.belowTarget", [dec1(target)]),
                gapHtml: k.completed === 0 ? ""
                    : k.gap <= 0 ? esc(this._t("sync.targetReached"))
                        : esc(this._t("sync.gapPrefix")) + " <strong>" + esc(this._t("sync.gapStrong", [int(k.gap)])) +
                          "</strong> " + esc(this._t("sync.gapSuffix")),
                totalText: int(k.total),
                failedText: int(k.failed),
                affectedText: int(oCounts.withFailure),
                affectedOfText: this._t("sync.ofActive", [int(oCounts.active)]),
                perDayText: dec1(k.syncsPerTechDay),
                openText: int(oOpen.count),
                openNote: oOpen.count > 0 && oOpen.oldest ? this._t("sync.oldestSince", [Calc.fmtDayMonth(oOpen.oldest)])
                    : this._t("sync.none"),
                openNoteState: oOpen.count > 0 ? "Error" : "Success"
            };

            if (bCmp) {
                var dRate = k.rate !== null && p.rate !== null ? Calc.round(k.rate, 1) - Calc.round(p.rate, 1) : null;
                kpi.rateDeltaText = dRate === null ? "" : arrow(dRate) + dec1(Math.abs(dRate)) + " pp " + sVs;
                kpi.rateDeltaState = deltaState(dRate, true, "Error");

                var dTotal = Calc.relDelta(k.total, p.total);
                kpi.totalDeltaText = dTotal === null ? "" : arrow(dTotal) + dec1(Math.abs(dTotal)) + " % " + sVs;
                kpi.totalDeltaState = deltaState(dTotal, true, "Warning");

                var dFailed = k.failed - p.failed;
                kpi.failedDeltaText = arrow(dFailed) + int(Math.abs(dFailed)) + " " + sVs;
                kpi.failedDeltaState = deltaState(dFailed, false, "Error");

                var dAff = oPrevCounts ? oCounts.withFailure - oPrevCounts.withFailure : null;
                kpi.affectedDeltaText = dAff === null ? "" : arrow(dAff) + int(Math.abs(dAff)) + " " + sVs;
                kpi.affectedDeltaState = deltaState(dAff, false, "Error");

                var dPer = k.syncsPerTechDay !== null && p.syncsPerTechDay !== null
                    ? Calc.round(k.syncsPerTechDay, 1) - Calc.round(p.syncsPerTechDay, 1) : null;
                kpi.perDayDeltaText = dPer === null ? "" : arrow(dPer) + dec1(Math.abs(dPer)) + " " + sVs;
                kpi.perDayDeltaState = deltaState(dPer, true, "Warning");
            }
            m.setProperty("/sync/kpi", kpi);
            this._syncKpi = { rate: k.rate, active: oCounts.active };

            /* section 5 */
            var o = Calc.outcomes(tot);
            var mColor = { successful: COLORS.successful, failed: COLORS.failed, inProgress: COLORS.open, openOverOneDay: COLORS.openOverOneDay };
            var mLabel = { successful: "sync.successful", failed: "sync.failed", inProgress: "sync.inProgress", openOverOneDay: "sync.openOverOneDay" };
            var that = this;
            m.setProperty("/sync/outcomes", {
                segments: o.segments.map(function (s) { return { value: s.value, color: mColor[s.key] }; }),
                centerValue: int(o.total),
                legend: o.segments.map(function (s) {
                    return { label: that._t(mLabel[s.key]), color: mColor[s.key], countText: int(s.value), shareText: pct(s.share) };
                })
            });
        },

        /* ---------- section 4: trend ---------- */

        onSyncGranularityChange: function () {
            if (!this._syncFilter) { return; }
            this._syncBusy("trend", true);
            this._syncUi.setProperty("/sync/error/trend", "");
            this._syncLoadTrend(this._syncUi.getProperty("/sync/trend/granularity"), null);
        },

        /* Loads (or, for Day after Go, reuses request A) and renders the trend. */
        _syncLoadTrend: function (g, pDays) {
            var that = this;
            var f = this._syncFilter;
            var target = this._syncUi.getProperty("/sync/target");
            var p = g === "D" && pDays ? pDays : this._syncService.loadSyncFacts(f, g, f.from, f.to, "overlap");
            return p.then(function (aRows) {
                var rows = aRows.map(function (r) {
                    var start = Calc.parseDate(r.PeriodStartDate);
                    var rr = Calc.rate(r.SuccessfulSyncs, r.FailedSyncs);
                    return {
                        label: Calc.trendLabel(g, start, r.PeriodKey, f.today),
                        successful: Calc.num(r.SuccessfulSyncs),
                        failed: Calc.num(r.FailedSyncs),
                        open: Calc.num(r.OpenSyncs),
                        rate: rr === null ? null : Calc.round(rr, 1)   // null = gap in the line
                    };
                });
                that._syncUi.setProperty("/sync/trend/rows", rows);
                console.log(rows);
                that._syncUi.setProperty("/sync/trend/subtitle", that._t("sync.trendSubtitle",
                    [that._t("sync.unit_" + g), dec1(target)]));
                that._syncUi.setProperty("/sync/trend/targetText", that._t("sync.targetLabel", [dec1(target)]));
                that._syncApplyTrendScale(rows.map(function (x) { return x.rate; }), target);
                that._syncBusy("trend", false);
                return rows;
            }).catch(function (e) { that._syncSectionError("trend", e); return null; });
        },

        _syncSetupChart: function () {
            var oChart = this.byId("syncTrendChart");
            if (!oChart) { return; }
            /* hover tooltip: the viz property alone is not enough, a VizTooltip has to be connected to the chart */
            if (!this._oTrendTooltip) {
                this._oTrendTooltip = new VizTooltip({});
                this._oTrendTooltip.connect(oChart.getVizUid());
            }
            oChart.setVizProperties({
                title: { visible: false },
                legend: { visible: false },
                tooltip: { visible: true },
                interaction: { selectability: { mode: "NONE" } },
                plotArea: {
                    dataLabel: { visible: false },
                    primaryValuesColorPalette: [COLORS.successful, COLORS.failed, COLORS.open],
                    secondaryValuesColorPalette: [COLORS.rateLine],
                    dataShape: { primaryAxis: ["bar", "bar", "bar"], secondaryAxis: ["line"] },
                    line: { width: 2.5, marker: { visible: true, shape: "circle", size: 6 } }
                },
                valueAxis: { title: { visible: false } },
                valueAxis2: { title: { visible: false }, label: { formatString: '0"%"' } },
                categoryAxis: { title: { visible: false } }
            });
        },

        /* Axis titles of the trend (left: number of syncs, right: synchronization rate); needs the i18n model. */
        _syncSetTrendAxisTitles: function () {
            var oChart = this.byId("syncTrendChart");
            if (!oChart) { return; }
            oChart.setVizProperties({
                valueAxis: { title: { visible: true, text: this._t("sync.trendAxisSyncs") } },
                /* same color as the sync rate line */
                valueAxis2: {
                    title: {
                        visible: true,
                        text: this._t("sync.trendAxisRate"),
                        applyAxislineColor: false,
                        style: { color: COLORS.rateLine }
                    }
                }
            });
        },

        /* Axis 2 from floor(min(rate, target) − 2) to 100 and the target as dotted reference line. */
        _syncApplyTrendScale: function (aRates, target) {
            var oChart = this.byId("syncTrendChart");
            if (!oChart || target === null || target === undefined) { return; }
            oChart.setVizProperties({
                plotArea: {
                    secondaryScale: { fixedRange: true, minValue: Calc.rateAxisMin(aRates, target), maxValue: 100 },
                    referenceLine: {
                        line: {
                            valueAxis2: [{
                                value: target, visible: true, color: COLORS.text, type: "dotted", size: 1,
                                label: { text: this._t("sync.targetLabel", [dec1(target)]), visible: true }
                            }]
                        }
                    }
                }
            });
        },

        /* ---------- section 6: initial vs. delta ---------- */

        onSyncInitialDeltaMode: function () {
            this._syncRenderInitialDelta();
        },

        _syncRenderInitialDelta: function () {
            var m = this._syncUi;
            var data = m.getProperty("/sync/initDelta/data");
            if (!data) { return; }
            var target = m.getProperty("/sync/target");
            var sMode = m.getProperty("/sync/initDelta/mode");
            var mVal = { syncs: "syncs", successful: "successful", failed: "failed" }[sMode];
            var mShare = { syncs: "shareSyncs", successful: "shareSuccessful", failed: "shareFailed" }[sMode];

            var aRows = [
                { label: this._t("sync.delta"), color: COLORS.delta, value: data.delta[mVal], share: data.delta[mShare] },
                { label: this._t("sync.initial"), color: COLORS.initial, value: data.initial[mVal], share: data.initial[mShare] }
            ];
            m.setProperty("/sync/initDelta/segments", data.hasInitial
                ? aRows.map(function (r) { return { value: r.value, color: r.color }; })
                : [{ value: Math.max(data.delta[mVal], 1), color: COLORS.delta }]);
            m.setProperty("/sync/initDelta/legend", aRows.map(function (r) {
                return { label: r.label, color: r.color, countText: int(r.value), shareText: pct(r.share) };
            }));
            m.setProperty("/sync/initDelta/centerValue", int(data.total[mVal]));
            m.setProperty("/sync/initDelta/centerLabel", this._t("sync.center_" + sMode));
            m.setProperty("/sync/initDelta/rateTitle", this._t("sync.rateTitle", [dec1(target)]));

            var bInitBelow = data.initial.rate !== null && Calc.round(data.initial.rate, 1) < target;
            m.setProperty("/sync/initDelta/rateHtml",
                esc(this._t("sync.delta")) + " <strong>" + esc(pct(data.delta.rate)) + "</strong> · " +
                esc(this._t("sync.initial")) + " <strong" + (bInitBelow ? " style=\"color:rgb(187,0,0)\"" : "") + ">" +
                esc(pct(data.initial.rate)) + "</strong>");

            var sCallout;
            if (!data.hasInitial) {
                sCallout = esc(this._t("sync.noInitial"));
            } else if (data.kRaw === null || data.kRaw < 1.5) {
                sCallout = esc(this._t("sync.similarRate"));
            } else {
                sCallout = "<strong>" + esc(this._t("sync.initialFailK", [data.k])) + "</strong> " +
                    esc(this._t("sync.initialFailShares", [dec1(data.initial.shareSyncs), dec1(data.initial.shareFailed)]));
            }
            m.setProperty("/sync/initDelta/calloutHtml", sCallout);
        },

        /* ---------- section 7: calendar ---------- */

        _syncRenderCalendar: function (oData, aVersions, oWindow, f, target) {
            var that = this;
            var cal = Calc.buildCalendar(oData.days, oWindow, f.today, target, aVersions);
            var facts = Calc.calendarFacts(cal.cells, f.today, target, oData.weeks, cal.allMarkers);
            var DAYS = Calc.WEEKDAYS_SHORT;

            var h = '<div class="ssamCal"><div class="ssamCalGrid">';
            /* month labels */
            h += '<div class="ssamCalLbl"></div>';
            cal.months.forEach(function (sMonth) { h += '<div class="ssamCalMonth">' + esc(sMonth) + "</div>"; });
            /* 7 rows (Mon–Sun) × 12 weeks */
            for (var wd = 0; wd < 7; wd++) {
                h += '<div class="ssamCalLbl">' + (wd % 2 === 0 ? esc(DAYS[wd]) : "") + "</div>";
                for (var w = 0; w < 12; w++) {
                    var c = cal.weeks[w][wd];
                    var tip = oFullDay.format(c.date) + (c.future ? ""
                        : c.completed ? " · " + pct(c.rate) + " · " + that._t("sync.calTipCounts", [int(c.syncs), int(c.failed)])
                            : " · " + that._t("sync.calNoCompleted"));
                    h += '<div class="ssamCalCell ssamCal-' + c.band + '" title="' + esc(tip) + '"></div>';
                }
            }
            /* version markers under the week columns */
            h += '<div class="ssamCalLbl"></div>';
            var mMarker = {};
            cal.markers.forEach(function (mk) { mMarker[mk.week] = mk; });
            for (var wk = 0; wk < 12; wk++) {
                var mk = mMarker[wk];
                if (mk) {
                    var tipM = [mk.shown].concat(mk.others).map(function (x) {
                        return that._t("sync.calMarker", [Calc.fmtDayMonth(x.date), x.version]);
                    }).join("\n");
                    h += '<div class="ssamCalMarker" title="' + esc(tipM) + '">▲</div>';
                } else {
                    h += "<div></div>";
                }
            }
            h += "</div>";
            if (cal.markers.length) {
                h += '<div class="ssamCalMarkerTexts">' + cal.markers.map(function (mk2) {
                    return "<div>▲ " + esc(that._t("sync.calMarker", [Calc.fmtDayMonth(mk2.shown.date), mk2.shown.version])) + "</div>";
                }).join("") + "</div>";
            }
            /* legend */
            var aLegend = [
                ["b1", "≥ " + dec1(target) + " %"], ["b2", "96 – < " + dec1(target) + " %"], ["b3", "94 – < 96 %"],
                ["b4", "< 94 %"], ["none", that._t("sync.calLegendNone")]
            ];
            h += '<div class="ssamCalLegend">' + aLegend.map(function (l) {
                return '<span><i class="ssamCalCell ssamCal-' + l[0] + '"></i>' + esc(l[1]) + "</span>";
            }).join("") + "</div></div>";
            this._syncUi.setProperty("/sync/daily/html", h);

            this._syncUi.setProperty("/sync/daily/facts", {
                belowText: this._t("sync.factOf", [facts.belowTarget, facts.workingDaysWithData]),
                worstText: facts.worst ? Calc.fmtDay(facts.worst.date) + " · " + pct(facts.worst.rate) : "–",
                worstNote: facts.worstRollout ? this._t("sync.factRollout", [facts.worstRollout.days, facts.worstRollout.version]) : "",
                bestText: facts.bestWeek ? this._syncFmtWeek(facts.bestWeek.start, facts.bestWeek.end) + " · " + pct(facts.bestWeek.rate) : "–",
                runText: this._t("sync.factRunDays", [facts.run])
            });
        },

        /* "16–20 Nov" or "30 Nov–4 Dec" */
        _syncFmtWeek: function (start, end) {
            if (!start) { return "–"; }
            var M = Calc.MONTHS;
            return start.getMonth() === end.getMonth()
                ? start.getDate() + "–" + end.getDate() + " " + M[end.getMonth()]
                : start.getDate() + " " + M[start.getMonth()] + "–" + end.getDate() + " " + M[end.getMonth()];
        },

        /* ---------- section 8: hour heatmap ---------- */

        onSyncHourMode: function () {
            this._syncRenderHours();
        },

        _syncRenderHours: function () {
            var that = this;
            var aMatrix = this._syncUi.getProperty("/sync/hours/matrix");
            if (!aMatrix) { return; }
            var bFail = this._syncUi.getProperty("/sync/hours/mode") === "failure";
            var DAYS = Calc.WEEKDAYS_SHORT;

            var h = '<div class="ssamHeat"><div class="ssamHeatGrid">';
            aMatrix.forEach(function (row, wd) {
                h += '<div class="ssamCalLbl">' + esc(DAYS[wd]) + "</div>";
                row.forEach(function (c) {
                    var hh = String(c.hour).padStart(2, "0");
                    var tip = DAYS[wd] + " " + hh + ":00–" + hh + ":59 · " + that._t("sync.heatTipAvg", [dec1(c.avg)]) +
                        (c.failPct === null ? "" : " · " + that._t("sync.heatTipFailed", [dec1(c.failPct)]));
                    h += '<div class="ssamHeatCell ssamHeat-' + (bFail ? c.failureBand : c.volumeBand) + '" title="' + esc(tip) + '"></div>';
                });
            });
            /* hour labels 00:00, 03:00 … 21:00 */
            h += '<div class="ssamCalLbl"></div>';
            for (var hr = 0; hr < 24; hr++) {
                h += '<div class="ssamHeatHour">' + (hr % 3 === 0 ? String(hr).padStart(2, "0") + ":00" : "") + "</div>";
            }
            h += "</div>";

            var aLegend = bFail
                ? [["f1", "< 3 %"], ["f2", "3–5 %"], ["f3", "5–8 %"], ["f4", "8 %+"], ["f0", this._t("sync.heatNotEnough")]]
                : [["v1", "1–9"], ["v2", "10–29"], ["v3", "30–59"], ["v4", "60+"]];
            h += '<div class="ssamCalLegend"><span>' + esc(this._t(bFail ? "sync.heatLegendFailed" : "sync.heatLegendVolume")) + "</span>" +
                aLegend.map(function (l) {
                    return '<span><i class="ssamHeatCell ssamHeat-' + l[0] + '"></i>' + esc(l[1]) + "</span>";
                }).join("") + "</div>";
            if (bFail) {
                var oFind = Calc.hourFinding(aMatrix);
                if (oFind) {
                    var h1 = String(oFind.hour).padStart(2, "0"), h2 = String(oFind.hour + 2).padStart(2, "0");
                    h += '<div class="ssamHeatFinding">' + esc(this._t("sync.heatFinding",
                        [this._t("sync.weekday_" + oFind.weekday), h1, h2, dec1(oFind.pct)])) + "</div>";
                }
            }
            h += "</div>";
            this._syncUi.setProperty("/sync/hours/html", h);
        },

        /* ---------- section 9: technician list ---------- */

        _syncSetTechnicians: function (aTechs, f) {
            var that = this;
            var target = this._syncUi.getProperty("/sync/target");
            var mHealth = {
                critical: { text: "sync.healthCritical", state: "Error", color: "Error" },
                below: { text: "sync.healthBelow", state: "Warning", color: "Critical" },
                healthy: { text: "sync.healthHealthy", state: "Success", color: "Good" },
                none: { text: "sync.healthNone", state: "None", color: "Neutral" }
            };
            var first = Calc.daysBetween(f.from, f.to) > 30 ? Calc.addDays(f.to, -30) : f.from;
            var aRows = aTechs.map(function (t) {
                var h = mHealth[t.health];
                return Object.assign(t, {
                    healthText: that._t(h.text),
                    healthState: h.state,
                    rateText: pct(t.rate),
                    rateExport: t.rate === null ? null : Calc.round(t.rate, 1),
                    rateBar: t.rate === null ? 0 : Math.max(50, Calc.round(t.rate, 1)),
                    rateColor: h.color,
                    syncsText: int(t.syncs),
                    lastText: t.lastSuccessful ? oDayTime.format(t.lastSuccessful) : "–",
                    lastExport: t.lastSuccessful ? oDateTime.format(t.lastSuccessful) : "",
                    sparkPoints: t.spark.map(function (p) {
                        return { x: Calc.daysBetween(first, p.date), y: Math.max(50, Calc.round(p.rate, 1)) };
                    })
                });
            }).sort(Calc.compareTechnicians);
            this._syncUi.setProperty("/sync/techs/all", aRows);
            this._syncUi.setProperty("/sync/techs/counts", Calc.segmentCounts(aRows, target));
            this._syncApplyTechFilter();
        },

        onSyncTechFilter: function () {
            this._syncApplyTechFilter();
        },

        /* Segment + search on the loaded technicians (client-side). */
        _syncApplyTechFilter: function () {
            var m = this._syncUi;
            var target = m.getProperty("/sync/target");
            var fnSeg = Calc.segmentFilter(m.getProperty("/sync/techs/segment"), target);
            var q = (m.getProperty("/sync/techs/search") || "").toLowerCase();
            var rows = m.getProperty("/sync/techs/all").filter(function (t) {
                if (!fnSeg(t)) { return false; }
                return !q || String(t.name || "").toLowerCase().indexOf(q) > -1 || String(t.user || "").toLowerCase().indexOf(q) > -1;
            });
            m.setProperty("/sync/techs/rows", rows);
            m.setProperty("/sync/techs/title", this._t("sync.techTitle", [rows.length]));
            this._syncUpdateTechFooter();
        },

        onSyncTechTableUpdated: function () {
            this._syncUpdateTechFooter();
        },

        _syncUpdateTechFooter: function () {
            var oTable = this.byId("syncTechTable");
            var iTotal = this._syncUi.getProperty("/sync/techs/rows").length;
            var iVisible = oTable ? Math.min(oTable.getItems().length, iTotal) : iTotal;
            this._syncUi.setProperty("/sync/techs/footer", this._t("sync.techFooter", [iVisible, iTotal]));
            console.log("method trigerred");
        },

        onSyncTechExport: function () {
            var that = this;
            var aRows = this._syncUi.getProperty("/sync/techs/rows");
            var f = this._syncFilter;
            sap.ui.require(["sap/ui/export/Spreadsheet", "sap/ui/export/library"], function (Spreadsheet, exportLibrary) {
                var T = exportLibrary.EdmType;
                var oSheet = new Spreadsheet({
                    workbook: {
                        columns: [
                            { label: that._t("sync.colTechnician"), property: "name", type: T.String },
                            { label: that._t("sync.colUser"), property: "user", type: T.String },
                            { label: that._t("sync.colHealth"), property: "healthText", type: T.String },
                            { label: that._t("sync.colRate"), property: "rateExport", type: T.Number, scale: 1 },
                            { label: that._t("sync.colSyncs"), property: "syncs", type: T.Number },
                            { label: that._t("sync.colFailed"), property: "failed", type: T.Number },
                            { label: that._t("sync.colInitial"), property: "initial", type: T.Number },
                            { label: that._t("sync.colOpen"), property: "open", type: T.Number },
                            { label: that._t("sync.colLastSuccessful"), property: "lastExport", type: T.String },
                            { label: that._t("sync.colVersion"), property: "version", type: T.String }
                        ]
                    },
                    dataSource: aRows,
                    fileName: "Sync_Rate_Technicians_" + PeriodHelper.toEdmDate(f.from) + "_" + PeriodHelper.toEdmDate(f.to) + ".xlsx",
                    worker: false
                });
                oSheet.build().finally(function () { oSheet.destroy(); });
            });
        },

        /*
         * Opens the technician drill-down (route "syncTechnician", sections 10–12) with the filters in the query.
         * The technician is identified by MobileUserInternal. The tab's state (list 9, segment, search, target) goes
         * to the app-level "syncShared" model so the drill-down needs no reload. Never logs names or IDs.
         */
        onSyncTechnicianPress: function (oEvent) {
            /* the link sits inside a navigation row: handle one press only */
            var now = Date.now();
            if (this._iSyncLastPress && now - this._iSyncLastPress < 400) { return; }
            this._iSyncLastPress = now;

            var oCtx = oEvent.getSource().getBindingContext("ui");
            if (!oCtx) { return; }
            var t = oCtx.getObject();
            var f = this._syncFilter;
            var oShared = this._syncShared();
            var oRouter = null;
            try { oRouter = this._getAppComponent().getRouter(); } catch (e) { /* no router */ }
            if (!oRouter || !oRouter.getRoute("syncTechnician") || this._syncConfig().showTechnicianLevel === false) {
                MessageToast.show(this._t("sync.drillDownPending"));
                return;
            }
            var sSeg = this._syncUi.getProperty("/sync/techs/segment");
            this._syncUi.setProperty("/sync/techs/order", this._syncUi.getProperty("/sync/techs/rows").map(function (r) { return r.id; }));
            if (oShared) {
                oShared.setProperty("/techs", {
                    /* a technician filter narrows list 9 to one row: let the drill-down load the full list */
                    key: f.hasTechFilter ? "" : Calc.filterKey(f.from, f.to, f.apps, f.syncType),
                    all: this._syncUi.getProperty("/sync/techs/all"),
                    segment: sSeg,
                    search: this._syncUi.getProperty("/sync/techs/search") || ""
                });
                oShared.setProperty("/filters", { from: f.from, to: f.to, apps: f.apps, syncType: f.syncType, seg: sSeg });
                oShared.setProperty("/target", this._syncUi.getProperty("/sync/target"));
                var oPage = this._getPage();
                oShared.setProperty("/scrollTop", oPage && oPage.getScrollDelegate() ? oPage.getScrollDelegate().getScrollTop() : null);
            }
            oRouter.navTo("syncTechnician", {
                technicianId: encodeURIComponent(t.id),
                query: {
                    from: PeriodHelper.toEdmDate(f.from),
                    to: PeriodHelper.toEdmDate(f.to),
                    app: f.apps.join(","),
                    type: f.syncType,
                    seg: sSeg
                }
            });
        },

        /* ---------- section 2: insights ---------- */

        _syncRenderInsights: function (oKpi, oInit, aTechs, oPeak, aVersions, oDip, f, target) {
            var that = this;
            var R = Calc.INSIGHT_RULES;
            var bTechLevel = this._syncUi.getProperty("/sync/showTechLevel");
            var periodRate = this._syncKpi ? this._syncKpi.rate : null;

            if (this._syncUi.getProperty("/sync/noData") || !oKpi) {
                this._syncUi.setProperty("/sync/insights", [this._syncFallbackInsight()]);
                return;
            }

            var aCards = Calc.insights({
                periodRate: periodRate,
                target: target,
                syncTypeAll: f.syncType === "A",
                dayRows: this._syncDayRows(oKpi.days),
                dipVersions: oDip && oDip.versions,
                technicians: bTechLevel ? aTechs : null,
                activeTechnicians: oKpi.counts.active,
                initialDelta: oInit,
                initialPeak: oPeak,
                versions: aVersions
            }, R);

            var aOut = aCards.map(function (c) {
                var d = c.data;
                switch (c.id) {
                    case "dip":
                        return {
                            kind: "warning",
                            title: that._t("sync.insDipTitle", [Calc.fmtDay(d.date), dec1(d.rate)]),
                            body: that._t("sync.insDipBody", [dec1(d.gap)]) +
                                (d.version ? " " + that._t("sync.insDipVersion", [dec1(d.share), d.version]) : "")
                        };
                    case "topTechnicians":
                        return {
                            kind: "info",
                            title: that._t("sync.insTopTitle", [d.n, dec1(d.share)]),
                            body: that._t("sync.insTopBody", [dec1(d.techShare)]),
                            link: "syncTechCard",
                            linkText: that._t("sync.insTopLink")
                        };
                    case "initial":
                        return {
                            kind: "warning",
                            title: that._t("sync.insInitialTitle", [dec1(d.rate)]),
                            body: that._t("sync.insInitialBody", [int(d.syncs), dec1(d.share), int(d.failed), dec1(d.deltaRate)]) +
                                (d.peak ? " " + that._t("sync.insInitialPeak", [int(d.peak.syncs), Calc.fmtDay(d.peak.date)]) : ""),
                            link: "syncInitialDeltaCard",
                            linkText: that._t("sync.insInitialLink")
                        };
                    default:
                        return {
                            kind: "info",
                            title: that._t("sync.insVersionTitle", [d.version, dec1(d.rate)]),
                            body: that._t("sync.insVersionBody", [int(d.technicians), dec1(d.diff), d.newest])
                        };
                }
            });
            this._syncUi.setProperty("/sync/insights", aOut.length ? aOut : [this._syncFallbackInsight()]);
        },

        _syncFallbackInsight: function () {
            return { kind: "info", title: this._t("sync.insNoneTitle"), body: this._t("sync.insNoneBody") };
        },

        /* Card links scroll to section 9 or 6. */
        onSyncInsightLink: function (oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("ui");
            var sId = oCtx && oCtx.getProperty("link");
            var oTarget = sId && this.byId(sId);
            var oPage = this._getPage();
            if (oTarget && oPage) { oPage.scrollToElement(oTarget, 300); }
        }
    });
});
