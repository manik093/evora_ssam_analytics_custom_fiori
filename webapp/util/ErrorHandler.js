sap.ui.define([
    "sap/m/MessageBox",
    "sap/base/Log",
    "evora/ssamanalyticstool/util/ErrorParser"
], function (MessageBox, Log, ErrorParser) {
    "use strict";

    var LOG_COMPONENT = "evora.ssamanalyticstool";

    function text(vError) {
        return ErrorParser.parse(vError).map(function (m) { return m.message; }).join("\n");
    }

    /*
     * ErrorHandler – the one place where errors are handled for the user.
     * Every error is parsed with ErrorParser; show() displays it in a MessageBox (one line per message),
     * log() only writes it to the log (for actions whose errors were never shown to the user).
     */
    return {
        /* Shows any error (backend, network, runtime) in an error MessageBox. */
        show: function (vError) {
            MessageBox.error(text(vError));
        },

        /* Writes any error to the browser log without showing a dialog. */
        log: function (vError) {
            Log.error(text(vError), undefined, LOG_COMPONENT);
        }
    };
});
