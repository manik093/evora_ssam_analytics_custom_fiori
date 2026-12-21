sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Component",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/format/DateFormat",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/core/Fragment",
    "sap/ui/comp/smartvariants/PersonalizableInfo",
    "evora/ssamanalyticstool/model/PeriodHelper"
], function (Controller, Component, JSONModel, DateFormat, MessageBox, MessageToast, Fragment, PersonalizableInfo, PeriodHelper) {
    "use strict";

    /* ---------- helpers ---------- */
    var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var GRANULARITY_ORDER = { D: 1, W: 2, M: 3, Q: 4 };
    var BAND_COLORS = ["#36A41D", "#1873B4", "#E9A23B", "#D20A0A"];

    var oMedium = DateFormat.getDateInstance({ pattern: "dd MMM yyyy" });
    var oIsoDay = DateFormat.getDateInstance({ pattern: "yyyy-MM-dd" });
    var VARIANT_KEY = "evora.ssamanalyticstool.TechnicianUtilization.FilterBar";
    var TABLE_VARIANT_KEY = "evora.ssamanalyticstool.TechnicianActivity.Table";
    var oShort = DateFormat.getDateInstance({ pattern: "dd MMM" });
    var oDateTime = DateFormat.getDateTimeInstance({ pattern: "dd MMM yyyy, HH:mm" });

    /* Optional table columns the user can add or remove (the Technician column is always shown) */
    var TABLE_COLUMNS = [
        { key: "status", textKey: "xtit.tableColStatus", fallback: "Status", exports: ["status"] },
        { key: "engagement", textKey: "xtit.tableColEngagement", fallback: "Engagement", exports: ["engagement"] },
        { key: "activeDays", textKey: "xtit.tableColActiveDays", fallback: "Active Days", exports: ["activeDays"] },
        { key: "syncs", textKey: "xtit.tableColSyncs", fallback: "Syncs", exports: ["syncs"] },
        { key: "lastSync", textKey: "xtit.tableColLastSync", fallback: "Last Sync", exports: ["lastSyncIso"] },
        { key: "daysSince", textKey: "xtit.tableColDaysSinceLastSync", fallback: "Days Since Last Sync", exports: ["daysSince"] },
        { key: "registeredOn", textKey: "xtit.tableColRegisteredOn", fallback: "Registered On", exports: ["registeredOnIso"] }
    ];

    function pad(n) { return String(n).padStart(2, "0"); }
    function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    function parseIso(s) {
        if (!s) { return null; }
        var p = String(s).substring(0, 10).split("-");
        return new Date(+p[0], +p[1] - 1, +p[2]);
    }
    function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
    function addDays(d, n) { var r = new Date(d); r.setDate(r.getDate() + n); return r; }
    function minDate(a, b) { return a < b ? a : b; }
    function quote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
    function anyOf(sProp, aValues) {
        return aValues && aValues.length
            ? "(" + aValues.map(function (v) { return sProp + " eq " + quote(v); }).join(" or ") + ")"
            : "";
    }
    function and() { return Array.prototype.filter.call(arguments, Boolean).join(" and "); }
    function filterStep(s) { return s ? "filter(" + s + ")/" : ""; }
    function num(v) { return v === null || v === undefined || v === "" ? 0 : Number(v); }
    function int(n) { return Math.round(n).toLocaleString(); }
    function workingDays(from, to) {
        var n = 0;
        for (var d = new Date(from); d <= to; d = addDays(d, 1)) {
            var w = d.getDay();
            if (w !== 0 && w !== 6) { n++; }
        }
        return n;
    }
    function deltaText(v, decimals, unit) {
        return (v >= 0 ? "▲ " : "▼ ") + Math.abs(v).toFixed(decimals) + (unit || "");
    }

    return Controller.extend("evora.ssamanalyticstool.ext.main.blocks.technicalUtilization.TechnicalUtilization", {

        /* ---------- lifecycle ---------- */
        /*
         * Creates the view-local "ui" JSON model (filters, KPIs, chart and table data) and attaches it to the view.
         * Also applies the chart settings and limits the period picker so no future date can be selected.
         */
        onInit: function () {
            var today = startOfDay(new Date());
            this._ui = new JSONModel({
                busy: false,
                asOf: "",
                currentDate:today,
                filter: {
                    from: today,
                    to: today,
                    periodType: "THIS_MONTH",
                    periodState: "None",
                    periodHint: "",
                    compare: "PREVIOUS",
                    comparison: null,
                    comparisonText: "",
                    comparisonHint: "",
                    apps: [],
                    techs: []
                },
                apps: [],
                techList: [],
                granularities: [],
                granularity: "D",
                kpi: {},
                trend: [],
                trendNote: false,
                bands: [],
                bandNote: "",
                totalRegisteredText: "",
                weekday: [],
                weekdaySubtitle: "Technician-days per weekday · last 4 weeks",
                funnel: [],
                neverSyncedMessage: "",
                technicians: [],
                rows: [],
                cols: this._loadColumnSettings(),
                colList: [],
                tableFilter: "all",
                search: "",
                counts: { all: 0, inactive: 0, never: 0, active: 0 },
                rowCount: 0
            });
            this._ui.setSizeLimit(10000);
            this.getView().setModel(this._ui, "ui");
            this._setupCharts();
            this._custom = null;   // last custom range, kept for the next switch to Custom Date Range
            this._setFilters("THIS_MONTH", "PREVIOUS");
        },
        /*
         * Runs once before the first rendering and starts the initial load.
         * It first loads the value helps (apps, granularities, technicians) and then all analytics data.
         */
        onBeforeRendering: function () {
            if (this._started) { return; }
            this._started = true;
            // The i18n model is not yet available in onInit, so the hint texts were built with fallbacks. Rebuild them now.
            var f = this._ui.getProperty("/filter");
            this._setFilters(f.periodType, f.compare);
            this._setTrendAxisTitles();
            this._setupVariants();
            this._loadValueHelps()
                .then(this._loadAll.bind(this))
                .catch(this._showError.bind(this));
        },

        /* ---------- variant management ---------- */
        /*
         * Connects the SmartVariantManagement control to the filter bar. The filter bar is registered as the
         * personalizable control: it hands over its current filter values (fetchVariant) and takes a saved variant back (applyVariant).
         * The variants are stored by the personalization service under the persistency key.
         */
        _setupVariants: function () {
            var that = this;
            this._registerVariants("ssamVariants", "ssamFilterBar", VARIANT_KEY,
                function () { return that._fetchFilterVariant(); },
                function (oVariant) { that._applyFilterVariant(oVariant); });
            this._registerVariants("ssamTableVariants", "techTable", TABLE_VARIANT_KEY,
                function () { return that._fetchTableVariant(); },
                function (oVariant) { that._applyTableVariant(oVariant); });
        },

        /*
         * Registers a control as personalizable control of a SmartVariantManagement control: the control hands over
         * its current settings (fnFetch) and takes a saved variant back (fnApply).
         */
        _registerVariants: function (sVariantsId, sControlId, sKey, fnFetch, fnApply) {
            var oVariants = this.byId(sVariantsId);
            var oControl = this.byId(sControlId);
            if (!oVariants || !oControl) { return; }

            // SmartVariantManagement reads the key of a personalizable control by its property name
            var fnGetProperty = oControl.getProperty;
            oControl.getProperty = function (sName) {
                return sName === "persistencyKey" ? sKey : fnGetProperty.apply(this, arguments);
            };
            oControl.getPersistencyKey = function () { return sKey; };
            oControl.fetchVariant = fnFetch;
            oControl.applyVariant = fnApply;
            oControl.getCurrentVariantId = function () { return oVariants.getCurrentVariantId(); };
            oControl.setCurrentVariantId = function (sId) { oVariants.setCurrentVariantId(sId); };

            oVariants.addPersonalizableControl(new PersonalizableInfo({
                type: "table",
                keyName: "persistencyKey",
                dataSource: "",
                control: oControl
            }));
            oVariants.initialise(function () { /* variants loaded, the default variant is applied by the control */ }, oControl);
        },

        /* Visible table columns for saving in a variant. */
        _fetchTableVariant: function () {
            return { cols: Object.assign({}, this._ui.getProperty("/cols")) };
        },

        /* Shows and hides the table columns as saved in the variant; columns missing in it stay visible. */
        _applyTableVariant: function (oVariant) {
            var mSaved = (oVariant && oVariant.cols) || {};
            var m = {};
            TABLE_COLUMNS.forEach(function (c) { m[c.key] = mSaved[c.key] !== false; });
            this._ui.setProperty("/cols", m);
        },

        /* Current filter values as plain JSON (dates as yyyy-MM-dd) for saving in a variant. */
        _fetchFilterVariant: function () {
            var f = this._ui.getProperty("/filter");
            return {
                periodType: f.periodType,
                from: f.from ? oIsoDay.format(f.from) : null,
                to: f.to ? oIsoDay.format(f.to) : null,
                compare: f.compare,
                apps: (f.apps || []).slice(),
                techs: (f.techs || []).slice()
            };
        },

        /* Writes a saved variant into the filters and recalculates the period texts. Data is reloaded with Go. */
        _applyFilterVariant: function (oVariant) {
            if (!oVariant) { return; }
            var sType = oVariant.periodType || "THIS_MONTH";
            if (sType === "CUSTOM" && oVariant.from && oVariant.to) {
                this._custom = { start: oIsoDay.parse(oVariant.from), end: oIsoDay.parse(oVariant.to) };
            }
            this._ui.setProperty("/filter/apps", oVariant.apps || []);
            this._ui.setProperty("/filter/techs", oVariant.techs || []);
            this._setFilters(sType, oVariant.compare || "PREVIOUS");
        },

        /* ---------- configuration ---------- */
        /*
         * Reads the technicianUtilization settings from the manifest (target %, engagement band ratios, stale sync days).
         * Falls back to built-in defaults if the manifest entry or the app component is not available.
         */
        _getConfig: function () {
            var oDefault = {
                utilizationTargetPct: 85,
                engagementBands: { highlyActiveRatio: 0.75, regularRatio: 0.25 },
                staleSyncDays: 30
            };
            try {
                return this._getAppComponent().getManifestEntry("/sap.ui5/config/technicianUtilization") || oDefault;
            } catch (e) {
                return oDefault;
            }
        },

        /*
         * Returns the app component that owns this block view.
         * Needed because a plain controller has no getAppComponent() like the FPM PageController has.
         */
        _getAppComponent: function () {
            return Component.getOwnerComponentFor(this.getView());
        },

        /*
         * Returns the OData V4 "analytics" model, first from the view and otherwise from the app component.
         * All aggregated ($apply) and list requests of this block run on this model.
         */
        _getModel: function () {
            return this.getView().getModel("analytics") || this._getAppComponent().getModel("analytics");
        },

        /* ---------- OData helpers ($apply queries run on the "analytics" model) ---------- */
        /*
         * Runs an aggregation query ($apply) on the given entity set of the analytics model.
         * Returns a promise with the plain result rows and destroys the temporary list binding afterwards.
         */
        _apply: function (sPath, sApply) {
            var oBinding = this._getModel().bindList(sPath, undefined, undefined, undefined, { $apply: sApply });
            return oBinding.requestContexts(0, 10000).then(function (aCtx) {
                var aData = aCtx.map(function (c) { return c.getObject(); });
                oBinding.destroy();
                return aData;
            });
        },

        /*
         * Reads a plain list from an entity set with $select and an optional $filter.
         * Returns a promise with the plain result rows and destroys the temporary list binding afterwards.
         */
        _list: function (sPath, sSelect, sFilter) {
            var mParams = { $select: sSelect };
            if (sFilter) { mParams.$filter = sFilter; }
            var oBinding = this._getModel().bindList(sPath, undefined, undefined, undefined, mParams);
            return oBinding.requestContexts(0, 10000).then(function (aCtx) {
                var aData = aCtx.map(function (c) { return c.getObject(); });
                oBinding.destroy();
                return aData;
            });
        },

        /*
         * Common error handler for failed requests: stops the busy indicator of the block.
         * Shows the error message in a MessageBox.
         */
        _showError: function (oError) {
            this._ui.setProperty("/busy", false);
            MessageBox.error((oError && oError.message) || String(oError));
        },

        /* ---------- value helps ---------- */
        /*
         * Loads the data for the filter controls: mobile applications, granularities and technicians.
         * Granularities are sorted from day to quarter and technicians alphabetically by name before they are set in the ui model.
         */
        _loadValueHelps: function () {
            var that = this;
            return Promise.all([
                this._list("/MobileApplicationVH", "MobileApplication"),
                this._list("/GranularityVH", "Granularity,GranularityText"),
                this._list("/Technician", "MobileUser,TechnicianName")
            ]).then(function (r) {
                that._ui.setProperty("/apps", r[0]);
                r[1].sort(function (a, b) {
                    return (GRANULARITY_ORDER[a.Granularity] || 9) - (GRANULARITY_ORDER[b.Granularity] || 9);
                });
                that._ui.setProperty("/granularities", r[1]);
                // The Technician set has one row per user and application, so MobileUser can repeat.
                // Duplicate keys break MultiComboBox selection/tokens, so keep one entry per user and
                // fall back to the user id when no name is available (an empty text renders an empty token).
                var mSeen = {};
                var aTechs = r[2].filter(function (t) {
                    if (!t.MobileUser || mSeen[t.MobileUser]) { return false; }
                    mSeen[t.MobileUser] = true;
                    t.TechnicianName = t.TechnicianName || t.MobileUser;
                    return true;
                });
                aTechs.sort(function (a, b) { return a.TechnicianName.localeCompare(b.TechnicianName); });
                that._ui.setProperty("/techList", aTechs);
            });
        },

        /* ---------- periods ---------- */
        /*
         * Builds the active date range from the filter: start, end (never later than today) and today.
         * The comparison period is the one already calculated by PeriodHelper and shown in the filter bar (null = no comparison).
         */
        _range: function () {
            var f = this._ui.getProperty("/filter");
            var today = startOfDay(new Date());
            var from = startOfDay(f.from);
            var to = minDate(startOfDay(f.to), today);
            var c = f.comparison;
            return { from: from, to: to, today: today, prev: c ? { from: c.start, to: c.end } : null };
        },

        /*
         * Returns a translated text from the i18n model; falls back to the given English text with {0}, {1} filled in.
         */
        _text: function (sKey, aArgs, sFallback) {
            try {
                return this.getView().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
            } catch (e) {
                return sFallback.replace(/\{(\d+)\}/g, function (m, i) { return (aArgs || [])[+i]; });
            }
        },

        /*
         * Calculates period and comparison period with PeriodHelper and writes them, the hint lines and the
         * state of the Period field into the ui model. Called on every change of Period Type, custom dates and Compare With.
         * The data itself is only reloaded with Go.
         */
        _setFilters: function (sType, sMode) {
            var m = this._ui;
            var today = m.getProperty("/currentDate");
            var oPeriod = PeriodHelper.getPeriod(sType, today, this._custom);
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

            var sTypeText = this._text("xtit.periodType_" + sType, [], sType);
            m.setProperty("/filter/periodHint", !oPeriod ? "" : sType === "CUSTOM"
                ? this._text("xtit.periodHintCustom", [PeriodHelper.daysBetween(oPeriod.start, oPeriod.end) + 1], "{0} days")
                : this._text("xtit.periodHintFixed", [PeriodHelper.daysBetween(oPeriod.start, oPeriod.end) + 1, sTypeText], "{0} days · set by {1}"));
            m.setProperty("/filter/comparisonHint", oComp
                ? this._text("xtit.comparisonHint", [PeriodHelper.daysBetween(oComp.start, oComp.end) + 1], "{0} days")
                : this._text("xtit.notApplicable", [], "Not applicable – no comparison selected"));
        },

        /*
         * Period Type or Compare With changed. When switching to Custom Date Range for the first time the field is
         * prefilled with the current month (this month's dates).
         */
        onFilterChange: function () {
            var f = this._ui.getProperty("/filter");
            if (f.periodType === "CUSTOM" && f.from && f.to) {
                // Switching to Custom Date Range keeps the dates currently shown in the Period field
                this._custom = { start: f.from, end: f.to };
            }
            this._setFilters(f.periodType, f.compare);
        },

        /* Custom dates edited: remember them and recalculate. */
        onCustomRangeChange: function (oEvent) {
            var oSrc = oEvent.getSource();
            this._custom = { start: oSrc.getDateValue(), end: oSrc.getSecondDateValue() };
            this._setFilters("CUSTOM", this._ui.getProperty("/filter/compare"));
        },

        /*
         * Short text used in the KPI deltas, naming the selected "Compare with" option, e.g. "vs. Previous period".
         */
        _compareLabel: function (oPrev) {
            /* Selected text of the "Compare with" dropdown in the filter bar (e.g. "Previous period"). */
            var oCompareSelect = this.byId("fCompare");
            var oCompareItem = oCompareSelect && oCompareSelect.getSelectedItem();
            var sCompareText = oCompareItem ? oCompareItem.getText() : "";
            /* Shown in the key figure delta lines instead of the comparison period range. */
            return oPrev ? "vs. " + (sCompareText || PeriodHelper.fmtRange({ start: oPrev.from, end: oPrev.to })) : "";
        },

        /* ---------- main load ---------- */
        /*
         * Handler of the Go button: checks that a period is selected, otherwise shows a message toast.
         * If the period is valid, all data is reloaded with the current filters.
         */
        onGo: function () {
            var f = this._ui.getProperty("/filter");
            if (f.periodState === "Error") { return; }   // custom start after end: Go does nothing
            if (!f.from || !f.to) {
                MessageToast.show("Select a period first.");
                return;
            }
            this._loadAll();
        },

        /*
         * Builds the filters from the UI and loads in parallel: KPIs, activity per technician, comparison data, technician list and weekday data.
         * When all requests are done, the result is processed into the ui model and the busy indicator and as-of text are updated.
         */
        _loadAll: function () {
            var that = this;
            var f = this._ui.getProperty("/filter");
            var r = this._range();
            var sApp = anyOf("MobileApplication", f.apps);
            var sTech = anyOf("MobileUser", f.techs);
            var fActivity = function (a, b) {
                return and("ActivityDate ge " + iso(a), "ActivityDate le " + iso(b), sApp, sTech);
            };
            var weekFrom = addDays(r.to, -27);

            this._ui.setProperty("/busy", true);
            this._loadTrend();

            return Promise.all([
                /* 0 registered + never synced (as of today) */
                this._apply("/Technician", filterStep(and(sApp, sTech)) +
                    "aggregate(RegisteredTechnicians,NeverSyncedTechnicians)"),
                /* 1 newly registered in period */
                this._apply("/Technician", filterStep(and("RegisteredOnDate ge " + iso(r.from),
                    "RegisteredOnDate le " + iso(r.to), sApp, sTech)) + "aggregate(RegisteredTechnicians)"),
                /* 2 activity per technician in period */
                this._apply("/TechnicianActivityDay", "filter(" + fActivity(r.from, r.to) + ")/" +
                    "groupby((MobileUserInternal),aggregate(TechnicianDays,NumberOfSessions))"),
                /* 3 activity per technician in comparison period */
                r.prev ? this._apply("/TechnicianActivityDay", "filter(" + fActivity(r.prev.from, r.prev.to) + ")/" +
                    "groupby((MobileUserInternal),aggregate(TechnicianDays))") : Promise.resolve(null),
                /* 4 registered at end of comparison period */
                r.prev ? this._apply("/Technician", filterStep(and("RegisteredOnDate le " + iso(r.prev.to), sApp, sTech)) +
                    "aggregate(RegisteredTechnicians)") : Promise.resolve(null),
                /* 5 technician list */
                this._list("/Technician",
                    "MobileUserInternal,MobileUser,TechnicianName,MobileApplication,RegisteredOnDate,LastSyncDate,DaysSinceLastSync,HasNeverSynced",
                    and(sApp, sTech)),
                /* 6 activity by weekday, last 4 weeks */
                this._apply("/TechnicianActivityDay", "filter(" + fActivity(weekFrom, r.to) + ")/" +
                    "groupby((WeekDay,WeekDayName),aggregate(TechnicianDays))")
            ]).then(function (res) {
                that._process(res, r, weekFrom);
                that._ui.setProperty("/asOf", "Live data · as of " + oDateTime.format(new Date()));
                that._ui.setProperty("/busy", false);
            }).catch(this._showError.bind(this));
        },

        /*
         * Turns the raw backend results into the data shown in the UI: KPI tiles, engagement bands, funnel, weekday chart and technician table.
         * Uses the manifest configuration (target %, band ratios, stale days) and the comparison period for the delta texts.
         */
        _process: function (res, r, weekFrom) {
            var cfg = this._getConfig();
            var target = cfg.utilizationTargetPct;
            var highRatio = cfg.engagementBands.highlyActiveRatio;
            var regularRatio = cfg.engagementBands.regularRatio;

            var reg = res[0][0] || {};
            var registered = num(reg.RegisteredTechnicians);
            var neverSynced = num(reg.NeverSyncedTechnicians);
            var newly = num(res[1][0] && res[1][0].RegisteredTechnicians);

            /* current period activity */
            var actMap = {}, active = 0, daysSum = 0;
            res[2].forEach(function (a) {
                var d = num(a.TechnicianDays);
                actMap[a.MobileUserInternal] = { days: d, sessions: num(a.NumberOfSessions) };
                if (d > 0) { active++; daysSum += d; }
            });
            var wDays = Math.max(workingDays(r.from, r.to), 1);
            var avg = active ? daysSum / active : 0;
            var rate = registered ? active / registered * 100 : 0;

            /* comparison period */
            var kpi = {
                registered: int(registered),
                newlyText: "+" + int(newly) + " newly registered in period",
                active: int(active),
                rateSubtitle: "Active ÷ Registered in Period · Target " + target + " %",
                rateText: rate.toFixed(1) + " %",
                rateState: rate >= target ? "Success" : "Warning",
                inactive: int(Math.max(registered - active, 0)),
                neverSyncedText: int(neverSynced) + " have never synced",
                neverSyncedNum: neverSynced,
                avgDays: avg.toFixed(1),
                avgOfText: "of " + wDays + " working days",
                activeDeltaText: "", activeDeltaState: "None",
                avgDeltaText: "", avgDeltaState: "None"
            };
            var sTarget = rate >= target ? "At or above target" : "Below target";
            kpi.rateDeltaText = sTarget;

            if (r.prev && res[3]) {
                var pActive = 0, pDays = 0;
                res[3].forEach(function (a) {
                    var d = num(a.TechnicianDays);
                    if (d > 0) { pActive++; pDays += d; }
                });
                var pRegistered = num(res[4] && res[4][0] && res[4][0].RegisteredTechnicians);
                var pRate = pRegistered ? pActive / pRegistered * 100 : 0;
                var pAvg = pActive ? pDays / pActive : 0;
                var sCmp = this._compareLabel(r.prev);

                kpi.activeDeltaText = deltaText(active - pActive, 0) + " " + sCmp;
                kpi.activeDeltaState = active >= pActive ? "Success" : "Error";
                kpi.rateDeltaText = deltaText(rate - pRate, 1, " pp") +" " + sCmp +" · " + sTarget;
                kpi.avgDeltaText = deltaText(avg - pAvg, 1) + " " + sCmp;
                kpi.avgDeltaState = avg >= pAvg ? "Success" : "Error";
                console.log(deltaText(active - pActive, 0) , sCmp)
            }
            this._ui.setProperty("/kpi", kpi);

            /* engagement bands */
            var highMin = Math.ceil(highRatio * wDays);
            var regMin = Math.max(Math.ceil(regularRatio * wDays), 1);
            var bandOf = function (days) {
                if (days <= 0) { return "Inactive"; }
                if (days >= highMin) { return "Highly active"; }
                if (days >= regMin) { return "Regular"; }
                return "Occasional";
            };
            var counts = { "Highly active": 0, "Regular": 0, "Occasional": 0, "Inactive": 0 };

            var today = r.today;
            var staleDays = cfg.staleSyncDays;
            var technicians = res[5].map(function (t) {
                var a = actMap[t.MobileUserInternal] || { days: 0, sessions: 0 };
                var band = bandOf(a.days);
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
                    lastSyncText: lastSync ? oMedium.format(lastSync) : "–",
                    lastSyncIso: lastSync ? iso(lastSync) : "",
                    daysSince: daysSince,
                    daysSinceText: daysSince === null ? "–" : String(daysSince),
                    daysSinceState: daysSince !== null && daysSince > staleDays ? "Error" : "None",
                    registeredOnText: regOn ? oMedium.format(regOn) : "",
                    registeredOnIso: regOn ? iso(regOn) : ""
                };
            });
            technicians.sort(function (a, b) {
                var av = a.daysSince === null ? Infinity : a.daysSince;
                var bv = b.daysSince === null ? Infinity : b.daysSince;
                return bv - av;
            });

            var rangeText = function (lo, hi) {
                if (hi < lo) { return "–"; }
                return lo === hi ? lo + " day" + (lo === 1 ? "" : "s") : lo + "–" + hi + " days";
            };
            this._ui.setProperty("/bands", [
                { band: "Highly active", count: counts["Highly active"], range: highMin + "+ of " + wDays + " days", color: BAND_COLORS[0] },
                { band: "Regular", count: counts["Regular"], range: rangeText(regMin, highMin - 1), color: BAND_COLORS[1] },
                { band: "Occasional", count: counts["Occasional"], range: rangeText(1, regMin - 1), color: BAND_COLORS[2] },
                { band: "Inactive", count: counts["Inactive"], range: "0 days", color: BAND_COLORS[3] }
            ]);
            this._ui.setProperty("/totalRegisteredText", int(technicians.length) + " registered");
            this._ui.setProperty("/bandNote", "Band limits are set in the app configuration (default " +
                Math.round(highRatio * 100) + " % / " + Math.round(regularRatio * 100) + " % of working days).");

            /* funnel */
            var funnelBase = registered || 1;
            var synced = Math.max(registered - neverSynced, 0);
            this._ui.setProperty("/funnel", [
                { label: "Registered", value: registered },
                { label: "Synced at least once", value: synced },
                { label: "Active in period", value: active },
                { label: "Highly active", value: counts["Highly active"] }
            ].map(function (s) {
                var pct = Math.round(s.value / funnelBase * 100);
                return { label: s.label, pct: pct, valueText: int(s.value) + " · " + pct + " %" };
            }));
            this._ui.setProperty("/neverSyncedMessage", int(neverSynced) +
                " technicians are registered but have never synced – onboarding candidates.");

            /* weekday */
            var weekday = res[6].map(function (w) {
                return {
                    order: num(w.WeekDay),
                    day: (w.WeekDayName || "").substring(0, 3) || w.WeekDay,
                    days: num(w.TechnicianDays)
                };
            }).sort(function (a, b) { return a.order - b.order; });
            this._ui.setProperty("/weekday", weekday);
            this._ui.setProperty("/weekdaySubtitle", "Technician-days per weekday · last 4 weeks (" +
                oShort.format(weekFrom) + " – " + oShort.format(r.to) + ")");

            /* table */
            this._ui.setProperty("/technicians", technicians);
            this._ui.setProperty("/counts", {
                all: technicians.length,
                inactive: technicians.filter(function (t) { return t.statusKey === "inactive"; }).length,
                never: technicians.filter(function (t) { return t.statusKey === "never"; }).length,
                active: technicians.filter(function (t) { return t.statusKey === "active"; }).length
            });
            this._applyTableFilter();
        },

        /* ---------- utilization trend ---------- */
        /*
         * Handler of the granularity buttons (day, week, month, quarter) of the trend card.
         * Only the trend chart is reloaded, the other cards are not affected.
         */
        onGranularityChange: function () {
            this._loadTrend();
        },

        /*
         * Loads the utilization trend for the selected granularity and calculates the start of the time window.
         * Maps the rows to chart data (period label, active technicians, utilization rate in %) and shows a note if a technician filter is set.
         */
        _loadTrend: function () {
            var that = this;
            var f = this._ui.getProperty("/filter");
            var g = this._ui.getProperty("/granularity") || "D";
            var r = this._range();
            var to = r.to, from;

            if (g === "D") {
                from = r.from;
            } else if (g === "W") {
                from = addDays(to, -7 * 11);
            } else if (g === "M") {
                from = new Date(to.getFullYear(), to.getMonth() - 11, 1);
            } else if (g === "Q") {
                from = new Date(to.getFullYear(), to.getMonth() - 21, 1);
            } else {
                from = addDays(to, -365);
            }

            this._ui.setProperty("/trendNote", (f.techs || []).length > 0);

            /*
             * PeriodKey is grouped together with PeriodLabel: grouping by the label alone
             * fails in RAP ("Context element PERIODKEY for element PERIODLABEL not in result").
             */
            var sApply = "filter(" + and("Granularity eq " + quote(g), "PeriodEndDate ge " + iso(from),
                "PeriodStartDate le " + iso(to), anyOf("MobileApplication", f.apps)) + ")/" +
                "groupby((PeriodKey,PeriodLabel,PeriodStartDate,PeriodEndDate),aggregate(ActiveTechnicians,RegisteredTechnicians))";

            return this._apply("/UtilizationTrend", sApply).then(function (aRows) {
                var today = r.today;
                var trend = aRows.sort(function (a, b) {
                    return String(a.PeriodKey).localeCompare(String(b.PeriodKey));
                }).map(function (p) {
                    var start = parseIso(p.PeriodStartDate), end = parseIso(p.PeriodEndDate) || start;
                    var current = start && start <= today && today <= end;
                    var label;
                    if (g === "D" && start) {
                        label = current ? "Today" : DAY_NAMES[start.getDay()] + " " + start.getDate();
                    } else {
                        label = p.PeriodLabel + (current ? " (current)" : "");
                    }
                    var active = num(p.ActiveTechnicians), registered = num(p.RegisteredTechnicians);
                    return {
                        label: label,
                        active: active,
                        rate: registered ? Math.round(active / registered * 1000) / 10 : 0
                    };
                });
                that._ui.setProperty("/trend", trend);
            }).catch(this._showError.bind(this));
        },

        /* ---------- table columns (add / remove) ---------- */
        /* All columns are visible by default; the table variant restores a saved selection. */
        _loadColumnSettings: function () {
            var m = {};
            TABLE_COLUMNS.forEach(function (c) { m[c.key] = true; });
            return m;
        },

        /* The column choice changed: mark the table variant as modified so it can be saved. */
        _saveColumnSettings: function () {
            var oVariants = this.byId("ssamTableVariants");
            if (oVariants && oVariants.currentVariantSetModified) { oVariants.currentVariantSetModified(true); }
        },

        /* Opens the column chooser dialog (created once, then reused). */
        onColumnSettings: function () {
            var that = this;
            var mCols = this._ui.getProperty("/cols");
            this._ui.setProperty("/colList", TABLE_COLUMNS.map(function (c) {
                return { key: c.key, label: that._text(c.textKey, [], c.fallback), visible: mCols[c.key] !== false };
            }));
            if (!this._pColumnDialog) {
                this._pColumnDialog = Fragment.load({
                    id: this.getView().getId(),
                    name: "evora.ssamanalyticstool.ext.main.blocks.technicalUtilization.fragments.ColumnSettingsDialog",
                    controller: this
                }).then(function (oDialog) {
                    that.getView().addDependent(oDialog);
                    return oDialog;
                });
            }
            this._pColumnDialog.then(function (oDialog) { oDialog.open(); });
        },

        /* A column was ticked or unticked: the table shows or hides it at once and the choice is remembered. */
        onColumnSelectionChange: function () {
            var m = {};
            this._ui.getProperty("/colList").forEach(function (c) { m[c.key] = c.visible; });
            this._ui.setProperty("/cols", m);
            this._saveColumnSettings();
        },

        /* Shows all columns again. */
        onColumnReset: function () {
            var m = {};
            TABLE_COLUMNS.forEach(function (c) { m[c.key] = true; });
            this._ui.setProperty("/cols", m);
            this._ui.setProperty("/colList", this._ui.getProperty("/colList").map(function (c) {
                return { key: c.key, label: c.label, visible: true };
            }));
            this._saveColumnSettings();
        },

        onColumnDialogClose: function () {
            this._pColumnDialog.then(function (oDialog) { oDialog.close(); });
        },

        /* ---------- table ---------- */
        /*
         * Handler of the status buttons (All, Inactive, Never Synced, Active) above the table.
         * Re-applies the table filter to the technician rows.
         */
        onTableFilter: function (oEvent) {
            this._applyTableFilter();
        },

        /*
         * Handler of the live search field above the table.
         * Re-applies the table filter so rows are matched by technician name or user.
         */
        onTableSearch: function () {
            this._applyTableFilter();
        },

        /*
         * Filters the loaded technicians by the selected status button and the search text (name or user).
         * Writes the filtered rows and their count to the ui model, which refreshes the table and its title.
         */
        _applyTableFilter: function () {
        var sKey = this._ui.getProperty("/tableFilter");
        var sQuery = (this._ui.getProperty("/search") || "").toLowerCase();
        var rows = this._ui.getProperty("/technicians").filter(function (t) {
            /* "all" shows everything; the others match the row's status exactly */
            if (sKey !== "all" && t.statusKey !== sKey) { return false; }
            if (sQuery) {
                return (t.name || "").toLowerCase().indexOf(sQuery) > -1 ||
                    (t.user || "").toLowerCase().indexOf(sQuery) > -1;
            }
            return true;
        });
        this._ui.setProperty("/rows", rows);
        this._ui.setProperty("/rowCount", rows.length);
},

        /*
         * Handler of the Export to Excel button: exports the currently shown (filtered) table rows.
         * Loads the Spreadsheet export library on demand and builds the file Technician_Activity.xlsx.
         */
        onExport: function () {
            var aRows = this._ui.getProperty("/rows");
            var mCols = this._ui.getProperty("/cols");
            var mHidden = {};
            TABLE_COLUMNS.forEach(function (c) {
                if (mCols[c.key] === false) { c.exports.forEach(function (p) { mHidden[p] = true; }); }
            });
            sap.ui.require(["sap/ui/export/Spreadsheet", "sap/ui/export/library"], function (Spreadsheet, exportLibrary) {
                var T = exportLibrary.EdmType;
                var oSheet = new Spreadsheet({
                    workbook: {
                        columns: [
                            { label: "Technician", property: "name", type: T.String },
                            { label: "User", property: "user", type: T.String },
                            { label: "Mobile Application", property: "app", type: T.String },
                            { label: "Status", property: "status", type: T.String },
                            { label: "Engagement", property: "engagement", type: T.String },
                            { label: "Active Days", property: "activeDays", type: T.Number },
                            { label: "Syncs", property: "syncs", type: T.Number },
                            { label: "Last Sync", property: "lastSyncIso", type: T.String },
                            { label: "Days Since Last Sync", property: "daysSince", type: T.Number },
                            { label: "Registered On", property: "registeredOnIso", type: T.String }
                        ].filter(function (c) { return !mHidden[c.property]; })
                    },
                    dataSource: aRows,
                    fileName: "Technician_Activity.xlsx",
                    worker: false
                });
                oSheet.build().finally(function () { oSheet.destroy(); });
            });
        },

        /* ---------- charts ---------- */
        /*
         * Shows the axis titles of the trend chart (left: active technicians, right: utilization rate).
         * Done in onBeforeRendering because the i18n model is not available in onInit.
         */
        _setTrendAxisTitles: function () {
            this.byId("trendChart").setVizProperties({
                valueAxis: { title: { visible: true, text: this._text("xtit.trendAxisActive", [], "Active Technicians") } },
                /* same color as the utilization rate line (secondaryValuesColorPalette in _setupCharts) */
                valueAxis2: {
                    title: {
                        visible: true,
                        text: this._text("xtit.trendAxisRate", [], "Utilization rate (%)"),
                        applyAxislineColor: false,
                        style: { color: "#E8743B" }
                    }
                }
            });
        },

        /*
         * Sets the viz properties of the three charts: trend (combination), engagement (donut) and weekday (column).
         * Defines colors, legend, axis titles and data labels; called once when the view is initialized.
         */
        _setupCharts: function () {
            var oAxisCommon = { title: { visible: false } };

            this.byId("trendChart").setVizProperties({
                title: { visible: false },
                legend: { visible: true },
                legendGroup: { layout: { position: "bottom" } },
                plotArea: {
                    dataShape: { primaryAxis: ["bar"], secondaryAxis: ["line"] },
                    primaryValuesColorPalette: ["#5899DA"],
                    secondaryValuesColorPalette: ["#E8743B"],
                    secondaryScale: { fixedRange: true, minValue: 0, maxValue: 100 },
                    dataLabel: { visible: false }
                },
                valueAxis: oAxisCommon,
                valueAxis2: oAxisCommon,
                categoryAxis: oAxisCommon
            });

            this.byId("engagementChart").setVizProperties({
                title: { visible: false },
                legend: { visible: false },
                plotArea: { colorPalette: BAND_COLORS, dataLabel: { visible: true } }
            });

            this.byId("weekdayChart").setVizProperties({
                title: { visible: false },
                legend: { visible: false },
                plotArea: { colorPalette: ["#5899DA"], dataLabel: { visible: true } },
                valueAxis: oAxisCommon,
                categoryAxis: oAxisCommon
            });
        }
    });
});
