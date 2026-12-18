sap.ui.define([
    "sap/fe/core/AppComponent",
    "sap/ui/model/json/JSONModel"
], function (AppComponent, JSONModel) {
    "use strict";
    return AppComponent.extend("evora.ssamanalyticstool.Component", {
        metadata: { manifest: "json" },

        init: function () {
            AppComponent.prototype.init.apply(this, arguments);
            /*
             * "syncShared": state handed between the Sync Health tab (Main view) and the technician drill-down
             * (separate route / view). Filters, list 9 data, segment and search are written by the tab on
             * navigation and read by the drill-down; "pending" carries deep-link filters back to a freshly
             * created tab. Nothing in here is ever logged.
             */
            this.setModel(new JSONModel({
                mainReady: false,
                filters: null,
                techs: { key: "", all: [], segment: "failures", search: "" },
                target: null,
                pending: null,
                scrollTop: null
            }), "syncShared");
        }
    });
});
