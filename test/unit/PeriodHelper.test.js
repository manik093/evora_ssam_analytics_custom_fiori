/* Runs the existing browser QUnit tests of PeriodHelper under node:test. */
"use strict";

const path = require("path");
const { runQUnitFile, WEBAPP } = require("../support/qunit-adapter");

runQUnitFile(path.join(WEBAPP, "test/unit/model/PeriodHelper.qunit.js"));
