sap.ui.define([
    "sap/fe/core/PageController"
], function (PageController) {
    "use strict";

    /**
     * Base controller for the app's page controllers.
     * Extends the FPM PageController (required for custom pages) and holds shared helpers.
     */
    return PageController.extend("evora.ssamanalyticstool.ext.main.controller.BaseController", {

        /**
         * Convenience getter for a model of the view (or the app component as fallback).
         * @param {string} [sName] model name
         * @returns {sap.ui.model.Model} the model
         */
        getModel: function (sName) {
            return this.getView().getModel(sName);
        },

        /**
         * Convenience setter for a view model.
         * @param {sap.ui.model.Model} oModel model instance
         * @param {string} [sName] model name
         * @returns {this} this
         */
        setModel: function (oModel, sName) {
            this.getView().setModel(oModel, sName);
            return this;
        },

        /**
         * @returns {sap.base.i18n.ResourceBundle} the i18n resource bundle
         */
        getResourceBundle: function () {
            return this.getModel("i18n").getResourceBundle();
        },

        /**
         * Reads a text from the i18n bundle.
         * @param {string} sKey i18n key
         * @param {Array} [aArgs] placeholder values
         * @returns {string} the text
         */
        getText: function (sKey, aArgs) {
            return this.getResourceBundle().getText(sKey, aArgs);
        }
    });
});
