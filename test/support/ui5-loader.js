/*
 * Minimal sap.ui.define loader for unit tests of PURE app modules in Node (node:test, no extra dependencies).
 * Only modules of the app namespace can be loaded; any other dependency (sap/m/..., sap/ui/...) fails,
 * which also proves that the tested module is free of UI5 / UI code.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const NAMESPACE = "evora/ssamanalyticstool/";
const WEBAPP = path.resolve(__dirname, "../../webapp");
const cache = new Map();

function load(sName) {
    if (cache.has(sName)) { return cache.get(sName); }
    if (!sName.startsWith(NAMESPACE)) {
        throw new Error("Not a pure module: dependency '" + sName + "' cannot be loaded in unit tests");
    }
    const sFile = path.join(WEBAPP, sName.slice(NAMESPACE.length) + ".js");
    const sCode = fs.readFileSync(sFile, "utf8");
    let vExport;
    let bDefined = false;
    const sap = {
        ui: {
            define: function (aDeps, fnFactory) {
                if (typeof aDeps === "function") { fnFactory = aDeps; aDeps = []; }
                bDefined = true;
                vExport = fnFactory.apply(null, aDeps.map(load));
            }
        }
    };
    // Same realm as the tests (so Date/Array instances compare with assert.deepStrictEqual).
    new Function("sap", sCode + "\n//# sourceURL=" + sFile)(sap);
    if (!bDefined) { throw new Error(sFile + " did not call sap.ui.define"); }
    cache.set(sName, vExport);
    return vExport;
}

/* require-style helper: load("model/utilization/Format") */
module.exports = function (sRelativeName) { return load(NAMESPACE + sRelativeName); };
