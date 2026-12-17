sap.ui.define([], function () {
    "use strict";

    var MAX_ROWS = 10000;

    /*
     * ODataReader – generic read access to an OData V4 model through temporary list bindings.
     * create(fnGetModel) returns a reader; the model is resolved on every call (it can be set late).
     * Both methods return a Promise with the plain result rows; the binding is always destroyed.
     * No UI code here.
     */
    function create(fnGetModel) {

        function read(sPath, mParameters) {
            var oBinding;
            try {
                oBinding = fnGetModel().bindList(sPath, undefined, undefined, undefined, mParameters);
            } catch (e) {
                return Promise.reject(e);
            }
            return oBinding.requestContexts(0, MAX_ROWS).then(function (aCtx) {
                return aCtx.map(function (c) { return c.getObject(); });
            }).finally(function () {
                oBinding.destroy();
            });
        }

        return {
            /* Aggregation query ($apply) on an entity set. */
            apply: function (sPath, sApply) {
                return read(sPath, { $apply: sApply });
            },
            /* Plain list with $select and an optional $filter. */
            list: function (sPath, sSelect, sFilter) {
                var mParams = { $select: sSelect };
                if (sFilter) { mParams.$filter = sFilter; }
                return read(sPath, mParams);
            }
        };
    }

    return { create: create, MAX_ROWS: MAX_ROWS };
});
