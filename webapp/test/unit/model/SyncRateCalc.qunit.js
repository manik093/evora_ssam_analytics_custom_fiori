/* QUnit tests for SyncRateCalc – the unit test values of the Synchronization Rate handover (design sample data). */
sap.ui.define([
    "evora/ssamanalyticstool/model/SyncRateCalc"
], function (Calc) {
    "use strict";

    var D = function (y, m, d) { return new Date(y, m - 1, d); };   // m is 1-based here

    QUnit.module("SyncRateCalc – handover values");

    QUnit.test("S 14,292, F 464, target 98 → rate 96.9 %, gap 169, criticality 2, below target", function (assert) {
        var k = Calc.keyFigures({ SuccessfulSyncs: 14292, FailedSyncs: 464, NumberOfSyncs: 14840, TechnicianDays: 2283 }, 98);
        assert.strictEqual(Calc.round(k.rate, 1), 96.9, "rate");
        assert.strictEqual(k.gap, 169, "gap to target");
        assert.strictEqual(k.criticality, 2, "criticality");
        assert.strictEqual(k.onTarget, false, "status Below target");
    });

    QUnit.test("N 14,840, TD 2,283 → 6.5 syncs per technician-day", function (assert) {
        var k = Calc.keyFigures({ SuccessfulSyncs: 0, FailedSyncs: 0, NumberOfSyncs: 14840, TechnicianDays: 2283 }, 98);
        assert.strictEqual(Calc.round(k.syncsPerTechDay, 1), 6.5);
    });

    QUnit.test("Initial vs. Delta", function (assert) {
        var r = Calc.initialDelta([
            { SyncType: "I", NumberOfSyncs: 236, SuccessfulSyncs: 206, FailedSyncs: 29 },
            { SyncType: "D", NumberOfSyncs: 14604, SuccessfulSyncs: 14086, FailedSyncs: 435 }
        ]);
        assert.strictEqual(Calc.round(r.initial.rate, 1), 87.7, "initial rate");
        assert.strictEqual(Calc.round(r.delta.rate, 1), 97.0, "delta rate");
        assert.strictEqual(Calc.round(r.initial.shareSyncs, 1), 1.6, "initial share of syncs");
        assert.strictEqual(Calc.round(r.delta.shareSyncs, 1), 98.4, "delta share of syncs");
        assert.strictEqual(Calc.round(r.initial.shareFailed, 1), 6.3, "initial share of failures (half away from zero)");
        assert.strictEqual(Calc.round(r.delta.shareFailed, 1), 93.8, "delta share of failures");
        assert.strictEqual(r.k, 4, "k");
    });

    QUnit.test("Technician N 152, S 109, F 41, open 2 → 72.7 %, Critical", function (assert) {
        var r = Calc.rate(109, 41);
        assert.strictEqual(Calc.round(r, 1), 72.7);
        assert.strictEqual(Calc.health(r, 98), "critical");
    });

    QUnit.test("Health bands", function (assert) {
        assert.deepEqual([72.7, 82.4, 93.0, 98.5].map(function (r) { return Calc.health(r, 98); }),
            ["critical", "critical", "below", "healthy"]);
        assert.strictEqual(Calc.health(null, 98), "none", "no completed syncs");
    });

    QUnit.test("Team median of InitialSyncs", function (assert) {
        assert.strictEqual(Calc.median([6, 1, 0, 4, 1, 0, 2, 3]), 1.5);
    });

    QUnit.module("SyncRateCalc – helpers");

    QUnit.test("rate is null when nothing completed; gap ≤ 0 when target reached", function (assert) {
        assert.strictEqual(Calc.rate(0, 0), null);
        assert.ok(Calc.gapToTarget(990, 10, 98) <= 0);
        assert.strictEqual(Calc.criticality(null, 98), 0);
    });

    QUnit.test("version label", function (assert) {
        assert.strictEqual(Calc.versionLabel("SAP_SERVICE_ASSET_MANAGER_2310"), "2310");
        assert.ok(Calc.compareVersions("SAP_SERVICE_ASSET_MANAGER_2410", "SAP_SERVICE_ASSET_MANAGER_2310") > 0);
    });

    QUnit.test("default granularity", function (assert) {
        assert.strictEqual(Calc.defaultGranularity("THIS_MONTH"), "D");
        assert.strictEqual(Calc.defaultGranularity("THIS_QUARTER"), "W");
        assert.strictEqual(Calc.defaultGranularity("THIS_YEAR"), "M");
        assert.strictEqual(Calc.defaultGranularity("CUSTOM", D(2026, 12, 1), D(2026, 12, 31)), "D");
        assert.strictEqual(Calc.defaultGranularity("CUSTOM", D(2026, 10, 1), D(2026, 12, 31)), "W");
        assert.strictEqual(Calc.defaultGranularity("CUSTOM", D(2026, 1, 1), D(2026, 12, 31)), "M");
    });

    QUnit.test("calendar window: 12 weeks ending with the Sunday of the period-end week", function (assert) {
        var w = Calc.calendarWindow(D(2026, 12, 17));   // Thursday
        assert.strictEqual(Calc.isoDate(w.start), "2026-09-28", "Monday 11 weeks before");
        assert.strictEqual(Calc.isoDate(w.end), "2026-12-20", "Sunday of the end week");
        var c = Calc.buildCalendar([], w, D(2026, 12, 17), 98, []);
        assert.strictEqual(c.cells.length, 84);
        assert.strictEqual(c.cells.filter(function (x) { return x.future; }).length, 3, "Fri–Sun are future");
    });

    QUnit.test("hour matrix and finding", function (assert) {
        var m = Calc.hourMatrix([
            { WeekDay: "1", SyncStartHour: "06", NumberOfSyncs: 256, FailedSyncs: 20, CompletedSyncs: 250 },
            { WeekDay: "1", SyncStartHour: "07", NumberOfSyncs: 200, FailedSyncs: 14, CompletedSyncs: 200 }
        ], 4);
        assert.strictEqual(m.length, 7);
        assert.strictEqual(m[0].length, 24);
        assert.strictEqual(m[0][6].avg, 64);
        assert.strictEqual(m[0][6].volumeBand, "v4");
        var f = Calc.hourFinding(m);
        assert.strictEqual(f.weekdayName, "Monday");
        assert.strictEqual(f.hour, 6);
    });

    QUnit.test("time stamps: DateTimeOffset and decimal YYYYMMDDhhmmss", function (assert) {
        var a = Calc.parseTimestamp("20261217074200");
        assert.strictEqual(a.getHours(), 7);
        assert.strictEqual(a.getMinutes(), 42);
        assert.ok(Calc.parseTimestamp("2026-12-17T07:42:00Z") instanceof Date);
        assert.strictEqual(Calc.parseTimestamp(null), null);
    });

    QUnit.test("donut arcs keep a minimum visible arc", function (assert) {
        var a = Calc.donutArcs([14604, 20], 0.5, 1.2);
        assert.strictEqual(a[1], 1.2);
        assert.strictEqual(Math.round((a[0] + a[1]) * 1000) / 1000, 100);
    });
});
