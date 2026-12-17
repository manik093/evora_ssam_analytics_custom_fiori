"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("../support/ui5-loader");
const UtilizationProcessor = load("model/utilization/UtilizationProcessor");
const UtilizationConfig = load("model/utilization/UtilizationConfig");

const D = (y, m, d) => new Date(y, m - 1, d);
const fmt = (d) => "F" + d.getDate();

function input(overrides) {
    return Object.assign({
        registeredRows: [{ RegisteredTechnicians: 4, NeverSyncedTechnicians: 1 }],
        newlyRows: [{ RegisteredTechnicians: 1 }],
        activityRows: [
            { MobileUserInternal: "1", TechnicianDays: 10, NumberOfSessions: 30 },
            { MobileUserInternal: "2", TechnicianDays: 2, NumberOfSessions: 2 }
        ],
        prevActivityRows: [{ MobileUserInternal: "1", TechnicianDays: 8 }],
        prevRegisteredRows: [{ RegisteredTechnicians: 4 }],
        technicianRows: [
            { MobileUserInternal: "1", MobileUser: "U1", TechnicianName: "A", LastSyncDate: "2026-12-14", DaysSinceLastSync: 1 },
            { MobileUserInternal: "2", MobileUser: "U2", TechnicianName: "B", LastSyncDate: "2026-12-01", DaysSinceLastSync: 14 },
            { MobileUserInternal: "3", MobileUser: "U3", TechnicianName: "C", LastSyncDate: "2026-11-02", DaysSinceLastSync: 43 },
            { MobileUserInternal: "4", MobileUser: "U4", TechnicianName: "D", HasNeverSynced: true }
        ],
        weekdayRows: [{ WeekDay: 2, WeekDayName: "Tuesday", TechnicianDays: 3 }, { WeekDay: 1, WeekDayName: "Monday", TechnicianDays: 5 }],
        range: { from: D(2026, 12, 1), to: D(2026, 12, 15), today: D(2026, 12, 15),
            prev: { from: D(2026, 11, 1), to: D(2026, 11, 15) } },
        weekFrom: D(2026, 11, 18),
        config: UtilizationConfig.defaults(),
        formatDate: fmt,
        formatShortDate: fmt
    }, overrides);
}

test("process: all view values in the order they are set", () => {
    const out = UtilizationProcessor.process(input());
    assert.deepStrictEqual(Object.keys(out), ["kpi", "bands", "totalRegisteredText", "bandNote", "funnel",
        "neverSyncedMessage", "weekday", "weekdaySubtitle", "technicians", "counts"]);

    // 11 working days 01–15 Dec 2026 -> highly active >= 9, regular >= 3
    assert.strictEqual(out.kpi.avgOfText, "of 11 working days");
    assert.strictEqual(out.kpi.active, "2");
    assert.strictEqual(out.kpi.rateText, "50.0 %");
    assert.strictEqual(out.kpi.activeDeltaText, "▲ 1 vs. 01 Nov 2026 – 15 Nov 2026");
    assert.strictEqual(out.kpi.rateDeltaText, "▲ 25.0 pp vs. 01 Nov 2026 – 15 Nov 2026 · Below target");
    assert.strictEqual(out.kpi.avgDeltaText, "▼ 2.0 vs. 01 Nov 2026 – 15 Nov 2026");
    assert.deepStrictEqual(out.bands.map((b) => b.count), [1, 0, 1, 2]);
    assert.strictEqual(out.totalRegisteredText, "4 registered");
    assert.deepStrictEqual(out.funnel.map((f) => f.pct), [100, 75, 50, 25]);
    assert.deepStrictEqual(out.weekday.map((w) => w.day), ["Mon", "Tue"]);
    assert.strictEqual(out.weekdaySubtitle, "Technician-days per weekday · last 4 weeks (F18 – F15)");
    assert.deepStrictEqual(out.technicians.map((t) => t.user), ["U4", "U3", "U2", "U1"]);
    assert.deepStrictEqual(out.counts, { all: 4, inactive: 1, never: 1, active: 2 });
    assert.strictEqual(out.technicians[1].daysSinceState, "Error");
});

test("process without comparison and with empty backend results", () => {
    const out = UtilizationProcessor.process(input({
        registeredRows: [], newlyRows: [], activityRows: [], prevActivityRows: null, prevRegisteredRows: null,
        technicianRows: [], weekdayRows: [],
        range: { from: D(2026, 12, 19), to: D(2026, 12, 20), today: D(2026, 12, 20), prev: null }
    }));
    assert.strictEqual(out.kpi.registered, "0");
    assert.strictEqual(out.kpi.newlyText, "+0 newly registered in period");
    assert.strictEqual(out.kpi.activeDeltaText, "");
    assert.strictEqual(out.kpi.rateDeltaText, "Below target");
    assert.strictEqual(out.kpi.avgOfText, "of 1 working days");   // weekend only: at least 1
    assert.deepStrictEqual(out.funnel.map((f) => f.pct), [0, 0, 0, 0]);
    assert.deepStrictEqual(out.technicians, []);
    assert.deepStrictEqual(out.counts, { all: 0, inactive: 0, never: 0, active: 0 });
});

test("comparison period without activity rows is skipped (as before)", () => {
    const out = UtilizationProcessor.process(input({ prevActivityRows: null }));
    assert.strictEqual(out.kpi.activeDeltaText, "");
    assert.strictEqual(out.kpi.activeDeltaState, "None");
});
