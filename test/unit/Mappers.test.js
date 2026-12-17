/* TechnicianMapper, WeekdayMapper, TrendMapper, ValueHelpMapper, TableFilter, TableColumns */
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("../support/ui5-loader");
const TechnicianMapper = load("model/utilization/TechnicianMapper");
const WeekdayMapper = load("model/utilization/WeekdayMapper");
const TrendMapper = load("model/utilization/TrendMapper");
const ValueHelpMapper = load("model/utilization/ValueHelpMapper");
const TableFilter = load("model/utilization/TableFilter");
const TableColumns = load("model/utilization/TableColumns");

const D = (y, m, d) => new Date(y, m - 1, d);
const fmt = (d) => "F" + d.getDate();

test("TechnicianMapper: status, band, sync columns, sort (never synced first)", () => {
    const res = TechnicianMapper.map([
        { MobileUserInternal: "1", MobileUser: "U1", TechnicianName: "Ann", MobileApplication: "SAM",
            RegisteredOnDate: "2026-01-02", LastSyncDate: "2026-12-10", DaysSinceLastSync: "5", HasNeverSynced: false },
        { MobileUserInternal: "2", MobileUser: "U2", TechnicianName: "Bob", MobileApplication: "SAM",
            RegisteredOnDate: null, LastSyncDate: null, DaysSinceLastSync: null, HasNeverSynced: true },
        { MobileUserInternal: "3", MobileUser: "U3", TechnicianName: "Cy", MobileApplication: "FSM",
            RegisteredOnDate: "2026-02-03", LastSyncDate: "2026-10-01", DaysSinceLastSync: 75, HasNeverSynced: false }
    ], { 1: { days: 9, sessions: 20 }, 3: { days: 0, sessions: 0 } }, { highMin: 9, regMin: 3 }, 30, fmt);

    assert.deepStrictEqual(res.technicians.map((t) => t.user), ["U2", "U3", "U1"]);
    assert.deepStrictEqual(res.bandCounts, { "Highly active": 1, "Regular": 0, "Occasional": 0, "Inactive": 2 });
    const [bob, cy, ann] = res.technicians;
    assert.deepStrictEqual(ann, {
        name: "Ann", user: "U1", app: "SAM", status: "Active", statusState: "Success", statusKey: "active",
        engagement: "Highly active", activeDays: 9, syncs: 20, lastSyncText: "F10", lastSyncIso: "2026-12-10",
        daysSince: 5, daysSinceText: "5", daysSinceState: "None", registeredOnText: "F2", registeredOnIso: "2026-01-02"
    });
    assert.strictEqual(bob.status, "Never Synced");
    assert.strictEqual(bob.statusState, "Error");
    assert.strictEqual(bob.daysSince, null);
    assert.strictEqual(bob.daysSinceText, "–");
    assert.strictEqual(bob.lastSyncText, "–");
    assert.strictEqual(bob.registeredOnText, "");
    assert.strictEqual(cy.statusKey, "inactive");
    assert.strictEqual(cy.daysSinceState, "Error");          // 75 > 30
});

test("TechnicianMapper: stale limit is exclusive, empty input, duplicate users kept", () => {
    const row = { MobileUserInternal: "1", MobileUser: "U1", LastSyncDate: "2026-12-01", DaysSinceLastSync: 30 };
    const res = TechnicianMapper.map([row, row], {}, { highMin: 1, regMin: 1 }, 30, fmt);
    assert.strictEqual(res.technicians.length, 2);
    assert.strictEqual(res.technicians[0].daysSinceState, "None");
    assert.deepStrictEqual(TechnicianMapper.map([], {}, { highMin: 1, regMin: 1 }, 30, fmt).technicians, []);
});

test("WeekdayMapper: sorted, 3-letter names, number fallback", () => {
    assert.deepStrictEqual(WeekdayMapper.map([
        { WeekDay: "3", WeekDayName: "Wednesday", TechnicianDays: "4" },
        { WeekDay: 1, WeekDayName: "Monday", TechnicianDays: 2.5 },
        { WeekDay: 2, WeekDayName: "", TechnicianDays: null }
    ]), [
        { order: 1, day: "Mon", days: 2.5 },
        { order: 2, day: 2, days: 0 },
        { order: 3, day: "Wed", days: 4 }
    ]);
    assert.deepStrictEqual(WeekdayMapper.map([]), []);
    assert.strictEqual(WeekdayMapper.subtitle(D(2026, 11, 18), D(2026, 12, 15), fmt),
        "Technician-days per weekday · last 4 weeks (F18 – F15)");
});

test("TrendMapper.windowStart per granularity", () => {
    const from = D(2026, 12, 1), to = D(2026, 12, 15);
    assert.strictEqual(TrendMapper.windowStart("D", from, to), from);
    assert.deepStrictEqual(TrendMapper.windowStart("W", from, to), D(2026, 9, 29));
    assert.deepStrictEqual(TrendMapper.windowStart("M", from, to), D(2026, 1, 1));
    assert.deepStrictEqual(TrendMapper.windowStart("Q", from, to), D(2025, 3, 1));
    assert.deepStrictEqual(TrendMapper.windowStart("X", from, to), D(2025, 12, 15));
});

test("TrendMapper.map: sort by key, labels, current period, rate with one decimal, input unchanged", () => {
    const rows = [
        { PeriodKey: "2026-12-15", PeriodLabel: "15", PeriodStartDate: "2026-12-15", PeriodEndDate: "2026-12-15", ActiveTechnicians: 2, RegisteredTechnicians: 3 },
        { PeriodKey: "2026-12-14", PeriodLabel: "14", PeriodStartDate: "2026-12-14", PeriodEndDate: null, ActiveTechnicians: "1", RegisteredTechnicians: 0 }
    ];
    const copy = rows.slice();
    assert.deepStrictEqual(TrendMapper.map(rows, "D", D(2026, 12, 15)), [
        { label: "Mon 14", active: 1, rate: 0 },
        { label: "Today", active: 2, rate: 66.7 }
    ]);
    assert.deepStrictEqual(rows, copy);
    assert.deepStrictEqual(TrendMapper.map([
        { PeriodKey: "W50", PeriodLabel: "CW 50", PeriodStartDate: "2026-12-07", PeriodEndDate: "2026-12-13", ActiveTechnicians: 1, RegisteredTechnicians: 8 },
        { PeriodKey: "W51", PeriodLabel: "CW 51", PeriodStartDate: "2026-12-14", PeriodEndDate: "2026-12-20", ActiveTechnicians: 0, RegisteredTechnicians: 8 }
    ], "W", D(2026, 12, 15)).map((p) => [p.label, p.rate]), [["CW 50", 12.5], ["CW 51 (current)", 0]]);
    assert.deepStrictEqual(TrendMapper.map([], "D", D(2026, 12, 15)), []);
});

test("ValueHelpMapper.sortGranularities: order D W M Q, unknown last, input unchanged", () => {
    const rows = [{ Granularity: "Q" }, { Granularity: "X" }, { Granularity: "D" }, { Granularity: "M" }, { Granularity: "W" }];
    assert.deepStrictEqual(ValueHelpMapper.sortGranularities(rows).map((g) => g.Granularity), ["D", "W", "M", "Q", "X"]);
    assert.strictEqual(rows[0].Granularity, "Q");
    assert.deepStrictEqual(ValueHelpMapper.sortGranularities(undefined), []);
});

test("ValueHelpMapper.uniqueTechnicians: duplicates, missing user, name fallback, sorted, inputs unchanged", () => {
    const rows = [
        { MobileUser: "U2", TechnicianName: "Zoe" },
        { MobileUser: "U1", TechnicianName: "" },
        { MobileUser: "U2", TechnicianName: "Zoe (FSM)" },
        { MobileUser: "", TechnicianName: "Nobody" },
        { MobileUser: "U3", TechnicianName: "Al" }
    ];
    assert.deepStrictEqual(ValueHelpMapper.uniqueTechnicians(rows), [
        { MobileUser: "U3", TechnicianName: "Al" },
        { MobileUser: "U1", TechnicianName: "U1" },
        { MobileUser: "U2", TechnicianName: "Zoe" }
    ]);
    assert.strictEqual(rows[1].TechnicianName, "");
    assert.deepStrictEqual(ValueHelpMapper.uniqueTechnicians([]), []);
});

test("TableFilter.apply and counts", () => {
    const t = [
        { name: "Anna Berg", user: "ABERG", statusKey: "active" },
        { name: "Ben", user: "BX", statusKey: "never" },
        { name: null, user: "ANN2", statusKey: "inactive" }
    ];
    assert.strictEqual(TableFilter.apply(t, "all", "").length, 3);
    assert.deepStrictEqual(TableFilter.apply(t, "never", null).map((r) => r.user), ["BX"]);
    assert.deepStrictEqual(TableFilter.apply(t, "all", "ANN").map((r) => r.user), ["ABERG", "ANN2"]);
    assert.deepStrictEqual(TableFilter.apply(t, "active", "bx"), []);
    assert.deepStrictEqual(TableFilter.apply(undefined, "all", ""), []);
    assert.deepStrictEqual(TableFilter.counts(t), { all: 3, inactive: 1, never: 1, active: 1 });
    assert.deepStrictEqual(TableFilter.counts([]), { all: 0, inactive: 0, never: 0, active: 0 });
});

test("TableColumns: defaults, variants, column chooser", () => {
    const all = TableColumns.allVisible();
    assert.deepStrictEqual(Object.keys(all), ["status", "engagement", "activeDays", "syncs", "lastSync", "daysSince", "registeredOn"]);
    assert.ok(Object.values(all).every((v) => v === true));
    const v = TableColumns.toVariant(all);
    assert.notStrictEqual(v.cols, all);
    assert.deepStrictEqual(TableColumns.fromVariant({ cols: { syncs: false, unknown: false } }),
        Object.assign({}, all, { syncs: false }));
    assert.deepStrictEqual(TableColumns.fromVariant(null), all);
    const list = TableColumns.buildColList({ status: false }, (k, a, f) => f);
    assert.deepStrictEqual(list[0], { key: "status", label: "Status", visible: false });
    assert.strictEqual(list[1].visible, true);
    assert.deepStrictEqual(TableColumns.fromColList([{ key: "a", visible: false }, { key: "b", visible: true }]), { a: false, b: true });
    const reset = TableColumns.resetColList(list);
    assert.ok(reset.every((c) => c.visible));
    assert.strictEqual(list[0].visible, false);
});

test("TableColumns.exportColumns hides columns of hidden table columns", () => {
    const T = { String: "S", Number: "N" };
    const all = TableColumns.exportColumns(TableColumns.allVisible(), T);
    assert.deepStrictEqual(all.map((c) => c.property), ["name", "user", "app", "status", "engagement", "activeDays",
        "syncs", "lastSyncIso", "daysSince", "registeredOnIso"]);
    assert.deepStrictEqual(all[5], { label: "Active Days", property: "activeDays", type: "N" });
    const some = TableColumns.exportColumns({ lastSync: false, status: false }, T);
    assert.deepStrictEqual(some.map((c) => c.property), ["name", "user", "app", "engagement", "activeDays", "syncs",
        "daysSince", "registeredOnIso"]);
});
