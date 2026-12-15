sap.ui.define([
    "evora/ssamanalyticstool/ext/main/controller/BaseController",
    "sap/ui/core/Fragment"
], function (BaseController, Fragment) {
    "use strict";

    // Page controller (based on BaseController). The Technician Utilization tab logic lives in
    // blocks/TechnicalUtilization.controller.js (used by the block view).
    return BaseController.extend("evora.ssamanalyticstool.ext.main.controller.Main", {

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
