sap.ui.define([
    "sap/ui/comp/smartvariants/PersonalizableInfo"
], function (PersonalizableInfo) {
    "use strict";

    /*
     * VariantHelper – connects a plain control to a SmartVariantManagement control.
     */
    return {
        /*
         * Registers oControl as personalizable control of oVariants: the control hands over its current
         * settings (fnFetch) and takes a saved variant back (fnApply). Variants are stored under sKey.
         */
        register: function (oVariants, oControl, sKey, fnFetch, fnApply) {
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

        /* Shows the current variant as modified (asterisk) so it can be saved. */
        markModified: function (oVariants) {
            if (oVariants && oVariants.currentVariantSetModified) { oVariants.currentVariantSetModified(true); }
        }
    };
});
