/*
 * Runs an existing browser QUnit test file (sap.ui.define + global QUnit) under node:test.
 * Supports QUnit.module, QUnit.test and the assert methods used in this project.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./ui5-loader");

const NAMESPACE = "evora/ssamanalyticstool/";

function runQUnitFile(sFile) {
    let sModule = "";
    const QUnit = {
        module: function (sName) { sModule = sName; },
        test: function (sName, fn) {
            test(sModule + " › " + sName, function () {
                fn({
                    strictEqual: function (a, b, m) { assert.strictEqual(a, b, m); },
                    deepEqual: function (a, b, m) { assert.deepStrictEqual(a, b, m); },
                    ok: function (v, m) { assert.ok(v, m); }
                });
            });
        }
    };
    const sap = {
        ui: {
            define: function (aDeps, fnFactory) {
                fnFactory.apply(null, aDeps.map(function (s) { return load(s.slice(NAMESPACE.length)); }));
            }
        }
    };
    new Function("sap", "QUnit", fs.readFileSync(sFile, "utf8"))(sap, QUnit);
}

module.exports = { runQUnitFile: runQUnitFile, WEBAPP: path.resolve(__dirname, "../../webapp") };
