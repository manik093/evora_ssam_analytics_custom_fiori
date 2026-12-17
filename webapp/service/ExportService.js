sap.ui.define([], function () {
    "use strict";

    /*
     * ExportService – spreadsheet export. Loads sap.ui.export on demand (the callback-style
     * sap.ui.require is wrapped here once) and resolves when the file has been built.
     */

    function loadExportLibrary() {
        return new Promise(function (resolve, reject) {
            sap.ui.require(["sap/ui/export/Spreadsheet", "sap/ui/export/library"], function (Spreadsheet, exportLibrary) {
                resolve({ Spreadsheet: Spreadsheet, exportLibrary: exportLibrary });
            }, reject);
        });
    }

    /*
     * fnColumns(EdmType) returns the workbook columns (the EdmType enum is only known after loading the library).
     */
    function exportSpreadsheet(fnColumns, aRows, sFileName) {
        return loadExportLibrary().then(function (lib) {
            var oSheet = new lib.Spreadsheet({
                workbook: { columns: fnColumns(lib.exportLibrary.EdmType) },
                dataSource: aRows,
                fileName: sFileName,
                worker: false
            });
            return oSheet.build().finally(function () { oSheet.destroy(); });
        });
    }

    return { exportSpreadsheet: exportSpreadsheet };
});
