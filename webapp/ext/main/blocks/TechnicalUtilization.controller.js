sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Component",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/format/DateFormat",
    "sap/m/MessageToast",
    "sap/ui/core/Fragment",
    "evora/ssamanalyticstool/util/DateUtil",
    "evora/ssamanalyticstool/util/ErrorHandler",
    "evora/ssamanalyticstool/util/VariantHelper",
    "evora/ssamanalyticstool/service/ODataReader",
    "evora/ssamanalyticstool/service/ValueHelpService",
    "evora/ssamanalyticstool/service/TechnicianService",
    "evora/ssamanalyticstool/service/ActivityService",
    "evora/ssamanalyticstool/service/TrendService",
    "evora/ssamanalyticstool/service/ExportService",
    "evora/ssamanalyticstool/model/utilization/UiState",
    "evora/ssamanalyticstool/model/utilization/UtilizationConfig",
    "evora/ssamanalyticstool/model/utilization/FilterCalculator",
    "evora/ssamanalyticstool/model/utilization/FilterValidation",
    "evora/ssamanalyticstool/model/utilization/FilterVariant",
    "evora/ssamanalyticstool/model/utilization/ValueHelpMapper",
    "evora/ssamanalyticstool/model/utilization/UtilizationProcessor",
    "evora/ssamanalyticstool/model/utilization/TrendMapper",
    "evora/ssamanalyticstool/model/utilization/TableFilter",
    "evora/ssamanalyticstool/model/utilization/TableColumns",
    "evora/ssamanalyticstool/model/utilization/ChartConfig"
], function (Controller, Component, JSONModel, DateFormat, MessageToast, Fragment,
             DateUtil, ErrorHandler, VariantHelper,
             ODataReader, ValueHelpService, TechnicianService, ActivityService, TrendService, ExportService,
             UiState, UtilizationConfig, FilterCalculator, FilterValidation, FilterVariant, ValueHelpMapper,
             UtilizationProcessor, TrendMapper, TableFilter, TableColumns, ChartConfig) {
    "use strict";

    var oMedium = DateFormat.getDateInstance({ pattern: "dd MMM yyyy" });
    var oIsoDay = DateFormat.getDateInstance({ pattern: "yyyy-MM-dd" });
    var oShort = DateFormat.getDateInstance({ pattern: "dd MMM" });
    var oDateTime = DateFormat.getDateTimeInstance({ pattern: "dd MMM yyyy, HH:mm" });
    var VARIANT_KEY = "evora.ssamanalyticstool.TechnicianUtilization.FilterBar";
    var TABLE_VARIANT_KEY = "evora.ssamanalyticstool.TechnicianActivity.Table";
    var EXPORT_FILE_NAME = "Technician_Activity.xlsx";

    return Controller.extend("evora.ssamanalyticstool.ext.main.blocks.TechnicalUtilization", {

        /* ---------- lifecycle ---------- */
        /*
         * Creates the view-local "ui" JSON model (filters, KPIs, chart and table data) and the services,
         * applies the chart settings and calculates the initial period.
         */
        onInit: function () {
            var today = DateUtil.startOfDay(new Date());
            this._ui = new JSONModel(UiState.createInitial(today, TableColumns.allVisible()));
            this._ui.setSizeLimit(10000);
            this.getView().setModel(this._ui, "ui");

            var oReader = ODataReader.create(this._getModel.bind(this));
            this._valueHelpService = ValueHelpService.create(oReader);
            this._technicianService = TechnicianService.create(oReader);
            this._activityService = ActivityService.create(oReader);
            this._trendService = TrendService.create(oReader);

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
            this._initialLoad();
        },

        /* Value helps first, then all analytics data. */
        _initialLoad: async function () {
            try {
                await this._loadValueHelps();
                await this._loadAll();
            } catch (oError) {
                this._showError(oError);
            }
        },

        /* ---------- variant management ---------- */
        /*
         * Connects the SmartVariantManagement controls to the filter bar and to the table.
         * The variants are stored by the personalization service under the persistency keys.
         */
        _setupVariants: function () {
            VariantHelper.register(this.byId("ssamVariants"), this.byId("ssamFilterBar"), VARIANT_KEY,
                this._fetchFilterVariant.bind(this), this._applyFilterVariant.bind(this));
            VariantHelper.register(this.byId("ssamTableVariants"), this.byId("techTable"), TABLE_VARIANT_KEY,
                this._fetchTableVariant.bind(this), this._applyTableVariant.bind(this));
        },

        /* Visible table columns for saving in a variant. */
        _fetchTableVariant: function () {
            return TableColumns.toVariant(this._ui.getProperty("/cols"));
        },

        /* Shows and hides the table columns as saved in the variant; columns missing in it stay visible. */
        _applyTableVariant: function (oVariant) {
            this._ui.setProperty("/cols", TableColumns.fromVariant(oVariant));
        },

        /* Current filter values as plain JSON (dates as yyyy-MM-dd) for saving in a variant. */
        _fetchFilterVariant: function () {
            return FilterVariant.toVariant(this._ui.getProperty("/filter"), oIsoDay.format.bind(oIsoDay));
        },

        /* Writes a saved variant into the filters and recalculates the period texts. Data is reloaded with Go. */
        _applyFilterVariant: function (oVariant) {
            var v = FilterVariant.fromVariant(oVariant, oIsoDay.parse.bind(oIsoDay));
            if (!v) { return; }
            if (v.custom) { this._custom = v.custom; }
            this._ui.setProperty("/filter/apps", v.apps);
            this._ui.setProperty("/filter/techs", v.techs);
            this._setFilters(v.periodType, v.compare);
        },

        /* ---------- configuration and models ---------- */
        /* technicianUtilization settings from the manifest, or the built-in defaults. */
        _getConfig: function () {
            try {
                return UtilizationConfig.resolve(this._getAppComponent().getManifestEntry("/sap.ui5/config/technicianUtilization"));
            } catch (e) {
                return UtilizationConfig.defaults();
            }
        },

        /*
         * Returns the app component that owns this block view.
         * Needed because a plain controller has no getAppComponent() like the FPM PageController has.
         */
        _getAppComponent: function () {
            return Component.getOwnerComponentFor(this.getView());
        },

        /* The OData V4 "analytics" model, first from the view and otherwise from the app component. */
        _getModel: function () {
            return this.getView().getModel("analytics") || this._getAppComponent().getModel("analytics");
        },

        /* Common error handler for failed requests: stops the busy indicator and shows the error. */
        _showError: function (oError) {
            this._ui.setProperty("/busy", false);
            ErrorHandler.show(oError);
        },

        /* Translated text from the i18n model; falls back to the given English text with {0}, {1} filled in. */
        _text: function (sKey, aArgs, sFallback) {
            try {
                return this.getView().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
            } catch (e) {
                return sFallback.replace(/\{(\d+)\}/g, function (m, i) { return (aArgs || [])[+i]; });
            }
        },

        /* ---------- value helps ---------- */
        /* Loads mobile applications, granularities (day to quarter) and technicians (unique, by name). */
        _loadValueHelps: async function () {
            var aResults = await Promise.all([
                this._valueHelpService.getMobileApplications(),
                this._valueHelpService.getGranularities(),
                this._valueHelpService.getTechnicians()
            ]);
            this._ui.setProperty("/apps", aResults[0]);
            this._ui.setProperty("/granularities", ValueHelpMapper.sortGranularities(aResults[1]));
            this._ui.setProperty("/techList", ValueHelpMapper.uniqueTechnicians(aResults[2]));
        },

        /* ---------- filters ---------- */
        /*
         * Calculates period and comparison period and writes them, the hint lines and the state of the
         * Period field into the ui model. The data itself is only reloaded with Go.
         */
        _setFilters: function (sType, sMode) {
            UiState.applyPatch(this._ui, "/filter", FilterCalculator.buildFilterState(
                sType, sMode, this._ui.getProperty("/currentDate"), this._custom, this._text.bind(this)));
        },

        /*
         * Period Type or Compare With changed. Switching to Custom Date Range keeps the dates currently
         * shown in the Period field.
         */
        onFilterChange: function () {
            var f = this._ui.getProperty("/filter");
            if (f.periodType === "CUSTOM" && f.from && f.to) {
                this._custom = { start: f.from, end: f.to };
            }
            this._setFilters(f.periodType, f.compare);
            this._markFilterVariantModified();
        },

        /* Custom dates edited: remember them and recalculate. */
        onCustomRangeChange: function (oEvent) {
            var oSrc = oEvent.getSource();
            this._custom = { start: oSrc.getDateValue(), end: oSrc.getSecondDateValue() };
            this._setFilters("CUSTOM", this._ui.getProperty("/filter/compare"));
            this._markFilterVariantModified();
        },

        /* Mobile Application or Technician selection changed. */
        onSelectionFinish: function () {
            this._markFilterVariantModified();
        },

        /* A filter value changed: show the variant as modified (asterisk) so it can be saved. */
        _markFilterVariantModified: function () {
            VariantHelper.markModified(this.byId("ssamVariants"));
        },

        /* ---------- main load ---------- */
        /* Handler of the Go button: reloads all data when the period is valid. */
        onGo: function () {
            var aErrors = FilterValidation.validateForGo(this._ui.getProperty("/filter"));
            if (aErrors.length) {
                if (aErrors[0].message) { MessageToast.show(aErrors[0].message); }
                return;
            }
            this._loadAll();
        },

        /*
         * Loads in parallel: KPIs, activity per technician, comparison data, technician list and weekday data
         * (the trend is loaded separately), processes the results into the ui model and updates the as-of text.
         */
        _loadAll: async function () {
            var f = this._ui.getProperty("/filter");
            var r = FilterCalculator.range(f, new Date());
            var oCriteria = FilterCalculator.criteria(f);
            var weekFrom = DateUtil.addDays(r.to, -27);

            this._ui.setProperty("/busy", true);
            this._loadTrend();
            try {
                var res = await Promise.all([
                    this._technicianService.getRegisteredCounts(oCriteria),
                    this._technicianService.getNewlyRegistered(r.from, r.to, oCriteria),
                    this._activityService.getByTechnician(r.from, r.to, oCriteria, true),
                    r.prev ? this._activityService.getByTechnician(r.prev.from, r.prev.to, oCriteria, false) : Promise.resolve(null),
                    r.prev ? this._technicianService.getRegisteredUntil(r.prev.to, oCriteria) : Promise.resolve(null),
                    this._technicianService.getTechnicianList(oCriteria),
                    this._activityService.getByWeekday(weekFrom, r.to, oCriteria)
                ]);
                UiState.applyPatch(this._ui, "", UtilizationProcessor.process({
                    registeredRows: res[0],
                    newlyRows: res[1],
                    activityRows: res[2],
                    prevActivityRows: res[3],
                    prevRegisteredRows: res[4],
                    technicianRows: res[5],
                    weekdayRows: res[6],
                    range: r,
                    weekFrom: weekFrom,
                    config: this._getConfig(),
                    formatDate: oMedium.format.bind(oMedium),
                    formatShortDate: oShort.format.bind(oShort)
                }));
                this._applyTableFilter();
                this._ui.setProperty("/asOf", "Live data · as of " + oDateTime.format(new Date()));
            } catch (oError) {
                this._showError(oError);
            } finally {
                this._ui.setProperty("/busy", false);
            }
        },

        /* ---------- utilization trend ---------- */
        /* Handler of the granularity buttons: only the trend chart is reloaded. */
        onGranularityChange: function () {
            this._loadTrend();
        },

        /*
         * Loads the utilization trend for the selected granularity and maps it to chart data.
         * Shows a note when a technician filter is set (the trend has no technician breakdown).
         */
        _loadTrend: async function () {
            try {
                var f = this._ui.getProperty("/filter");
                var g = this._ui.getProperty("/granularity") || "D";
                var r = FilterCalculator.range(f, new Date());
                this._ui.setProperty("/trendNote", (f.techs || []).length > 0);
                var aRows = await this._trendService.getTrend(g, TrendMapper.windowStart(g, r.from, r.to), r.to,
                    FilterCalculator.criteria(f));
                this._ui.setProperty("/trend", TrendMapper.map(aRows, g, r.today));
            } catch (oError) {
                this._showError(oError);
            }
        },

        /* ---------- table columns (add / remove) ---------- */
        /* The column choice changed: mark the table variant as modified so it can be saved. */
        _saveColumnSettings: function () {
            VariantHelper.markModified(this.byId("ssamTableVariants"));
        },

        /* Opens the column chooser dialog (created once, then reused). */
        onColumnSettings: async function () {
            try {
                this._ui.setProperty("/colList", TableColumns.buildColList(this._ui.getProperty("/cols"), this._text.bind(this)));
                if (!this._pColumnDialog) {
                    var oView = this.getView();
                    this._pColumnDialog = Fragment.load({
                        id: oView.getId(),
                        name: "evora.ssamanalyticstool.ext.main.blocks.fragments.ColumnSettingsDialog",
                        controller: this
                    }).then(function (oDialog) {
                        oView.addDependent(oDialog);
                        return oDialog;
                    });
                }
                var oDialog = await this._pColumnDialog;
                oDialog.open();
            } catch (oError) {
                ErrorHandler.show(oError);
            }
        },

        /* A column was ticked or unticked: the table shows or hides it at once and the choice is remembered. */
        onColumnSelectionChange: function () {
            this._ui.setProperty("/cols", TableColumns.fromColList(this._ui.getProperty("/colList")));
            this._saveColumnSettings();
        },

        /* Shows all columns again. */
        onColumnReset: function () {
            this._ui.setProperty("/cols", TableColumns.allVisible());
            this._ui.setProperty("/colList", TableColumns.resetColList(this._ui.getProperty("/colList")));
            this._saveColumnSettings();
        },

        onColumnDialogClose: function () {
            this._pColumnDialog.then(function (oDialog) { oDialog.close(); });
        },

        /* ---------- table ---------- */
        /* Handler of the status buttons (All, Inactive, Never Synced, Active) above the table. */
        onTableFilter: function () {
            this._applyTableFilter();
        },

        /* Handler of the live search field above the table. */
        onTableSearch: function () {
            this._applyTableFilter();
        },

        /* Writes the rows matching the status button and the search text, and their count, to the ui model. */
        _applyTableFilter: function () {
            var aRows = TableFilter.apply(this._ui.getProperty("/technicians"),
                this._ui.getProperty("/tableFilter"), this._ui.getProperty("/search"));
            this._ui.setProperty("/rows", aRows);
            this._ui.setProperty("/rowCount", aRows.length);
        },

        /*
         * Handler of the Export to Excel button: exports the currently shown (filtered) rows and visible columns.
         * Export errors are only logged (as before, no dialog is shown).
         */
        onExport: async function () {
            var aRows = this._ui.getProperty("/rows");
            var mCols = this._ui.getProperty("/cols");
            try {
                await ExportService.exportSpreadsheet(function (mEdmType) {
                    return TableColumns.exportColumns(mCols, mEdmType);
                }, aRows, EXPORT_FILE_NAME);
            } catch (oError) {
                ErrorHandler.log(oError);
            }
        },

        /* ---------- charts ---------- */
        /* Axis titles of the trend chart; set in onBeforeRendering because i18n is not available in onInit. */
        _setTrendAxisTitles: function () {
            this.byId("trendChart").setVizProperties(ChartConfig.trendAxisTitles(
                this._text("xtit.trendAxisActive", [], "Active Technicians"),
                this._text("xtit.trendAxisRate", [], "Utilization rate (%)")));
        },

        /* Viz properties of the trend (combination), engagement (donut) and weekday (column) charts. */
        _setupCharts: function () {
            this.byId("trendChart").setVizProperties(ChartConfig.trend());
            this.byId("engagementChart").setVizProperties(ChartConfig.engagement());
            this.byId("weekdayChart").setVizProperties(ChartConfig.weekday());
        }
    });
});
