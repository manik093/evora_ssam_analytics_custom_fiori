sap.ui.define([
    "evora/ssamanalyticstool/ext/main/controller/BaseController",
    "evora/ssamanalyticstool/ext/main/controller/SyncRateTab",
    "sap/ui/core/Fragment"
], function (BaseController, SyncRateTab, Fragment) {
    "use strict";

    // Page controller (based on BaseController). The Technician Utilization tab logic lives in
    // blocks/TechnicalUtilization.controller.js (used by the block view). The Sync Health tab's fragments are
    // part of Main.view.xml; their logic lives in controller/SyncRateTab.js and is mixed in here.
    return BaseController.extend("evora.ssamanalyticstool.ext.main.controller.Main", Object.assign({}, SyncRateTab, {

        onInit: function () {
            if (BaseController.prototype.onInit) {
                BaseController.prototype.onInit.apply(this, arguments);
            }
            this._initSyncRate();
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
    }));
});
