sap.ui.define([
    "sap/uxap/BlockBase"
], function (BlockBase) {
    "use strict";

    var VIEW_NAME = "evora.ssamanalyticstool.ext.main.blocks.technicalUtilization.TechnicalUtilizationBlock";

    /**
     * Block for the "Technician Utilization" tab.
     * The block view uses its own controller (TechnicalUtilization.controller.js), which owns the
     * "ui" model, the event handlers and the data loading.
     */
    return BlockBase.extend(VIEW_NAME, {
        metadata: {
            views: {
                Collapsed: { viewName: VIEW_NAME, type: "XML" },
                Expanded: { viewName: VIEW_NAME, type: "XML" }
            }
        },

        // Default to the Expanded view when used outside an ObjectPageSubSection (which would set the mode).
        onBeforeRendering: function () {
            if (!this.getMode()) {
                this.setMode("Expanded");
            }
            BlockBase.prototype.onBeforeRendering.apply(this, arguments);
        }
    });
});
