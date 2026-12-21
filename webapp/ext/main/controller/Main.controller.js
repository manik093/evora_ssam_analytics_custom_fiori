sap.ui.define([
    "evora/ssamanalyticstool/ext/main/controller/BaseController",
    "sap/ui/core/Fragment"
], function (BaseController, Fragment) {
    "use strict";

    // Page controller (based on BaseController). The tab logic lives in the block controllers:
    // blocks/technicalUtilization/TechnicalUtilization.controller.js (Technician Utilization) and
    // blocks/syncHealth/SyncHealth.controller.js (Sync Health).
    return BaseController.extend("evora.ssamanalyticstool.ext.main.controller.Main", {

        onInit: function () {
            if (BaseController.prototype.onInit) {
                BaseController.prototype.onInit.apply(this, arguments);
            }
            this._selectSyncTabForDeepLink();
        },

        /*
         * Deep link / reload from the technician drill-down: it leaves the filters in "syncShared.pending".
         * Select the Sync Health tab so its block is created and picks them up.
         */
        _selectSyncTabForDeepLink: function () {
            try {
                var oShared = this.getAppComponent().getModel("syncShared");
                var oTabs = this.byId("ssamTabs");
                if (oTabs && oShared && oShared.getProperty("/pending")) {
                    oTabs.setSelectedKey("syncHealth");
                }
            } catch (e) { /* no shared model: stay on the default tab */ }
        },

        // ---------- help / information dialog ----------
        onHelpPress: function () {
            var oView = this.getView();
            if (!this._pInfoDialog) {
                this._pInfoDialog = Fragment.load({
                    id: oView.getId(),
                    name: "evora.ssamanalyticstool.ext.main.view.fragments.InfoDialog",
                    controller: this
                }).then(function (oDialog) {
                    oView.addDependent(oDialog);
                    return oDialog;
                });
            }
            this._pInfoDialog.then(function (oDialog) {
                oDialog.open();
            });
        },

        onCloseDialog: function () {
            if (this._pInfoDialog) {
                this._pInfoDialog.then(function (oDialog) {
                    oDialog.close();
                });
            }
        }
    });
});
