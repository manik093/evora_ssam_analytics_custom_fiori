/*
 * ODataQuery and Queries: the request strings must stay exactly as built by the original controller.
 */
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("../support/ui5-loader");
const ODataQuery = load("util/ODataQuery");
const Queries = load("model/utilization/Queries");

const D = (y, m, d) => new Date(y, m - 1, d);
const NONE = { apps: [], techs: [] };
const BOTH = { apps: ["SAM", "FSM"], techs: ["U1"] };

test("quote doubles single quotes", () => {
    assert.strictEqual(ODataQuery.quote("O'Neil"), "'O''Neil'");
    assert.strictEqual(ODataQuery.quote(""), "''");
    assert.strictEqual(ODataQuery.quote(5), "'5'");
});

test("anyOf: empty, single, multiple, duplicates kept", () => {
    assert.strictEqual(ODataQuery.anyOf("P", []), "");
    assert.strictEqual(ODataQuery.anyOf("P", undefined), "");
    assert.strictEqual(ODataQuery.anyOf("P", ["a"]), "(P eq 'a')");
    assert.strictEqual(ODataQuery.anyOf("P", ["a", "a"]), "(P eq 'a' or P eq 'a')");
});

test("and / filterStep skip empty parts", () => {
    assert.strictEqual(ODataQuery.and("", "a", null, "b"), "a and b");
    assert.strictEqual(ODataQuery.and(), "");
    assert.strictEqual(ODataQuery.filterStep(""), "");
    assert.strictEqual(ODataQuery.filterStep("x"), "filter(x)/");
});

test("value helps", () => {
    assert.deepStrictEqual(Queries.VALUE_HELPS, {
        apps: { path: "/MobileApplicationVH", select: "MobileApplication" },
        granularities: { path: "/GranularityVH", select: "Granularity,GranularityText" },
        techs: { path: "/Technician", select: "MobileUser,TechnicianName" }
    });
});

test("registeredCounts without and with filters", () => {
    assert.deepStrictEqual(Queries.registeredCounts(NONE),
        { path: "/Technician", apply: "aggregate(RegisteredTechnicians,NeverSyncedTechnicians)" });
    assert.strictEqual(Queries.registeredCounts(BOTH).apply,
        "filter((MobileApplication eq 'SAM' or MobileApplication eq 'FSM') and (MobileUser eq 'U1'))/aggregate(RegisteredTechnicians,NeverSyncedTechnicians)");
});

test("newlyRegistered / registeredUntil", () => {
    assert.strictEqual(Queries.newlyRegistered(D(2026, 12, 1), D(2026, 12, 15), NONE).apply,
        "filter(RegisteredOnDate ge 2026-12-01 and RegisteredOnDate le 2026-12-15)/aggregate(RegisteredTechnicians)");
    assert.strictEqual(Queries.registeredUntil(D(2026, 11, 15), { apps: ["SAM"], techs: [] }).apply,
        "filter(RegisteredOnDate le 2026-11-15 and (MobileApplication eq 'SAM'))/aggregate(RegisteredTechnicians)");
});

test("activityByTechnician with and without sessions; activityByWeekday", () => {
    assert.deepStrictEqual(Queries.activityByTechnician(D(2026, 12, 1), D(2026, 12, 15), NONE, true), {
        path: "/TechnicianActivityDay",
        apply: "filter(ActivityDate ge 2026-12-01 and ActivityDate le 2026-12-15)/groupby((MobileUserInternal),aggregate(TechnicianDays,NumberOfSessions))"
    });
    assert.strictEqual(Queries.activityByTechnician(D(2026, 11, 1), D(2026, 11, 15), BOTH, false).apply,
        "filter(ActivityDate ge 2026-11-01 and ActivityDate le 2026-11-15 and (MobileApplication eq 'SAM' or MobileApplication eq 'FSM') and (MobileUser eq 'U1'))/groupby((MobileUserInternal),aggregate(TechnicianDays))");
    assert.strictEqual(Queries.activityByWeekday(D(2026, 11, 18), D(2026, 12, 15), NONE).apply,
        "filter(ActivityDate ge 2026-11-18 and ActivityDate le 2026-12-15)/groupby((WeekDay,WeekDayName),aggregate(TechnicianDays))");
});

test("technicianList: $filter empty without criteria", () => {
    const sSelect = "MobileUserInternal,MobileUser,TechnicianName,MobileApplication,RegisteredOnDate,LastSyncDate,DaysSinceLastSync,HasNeverSynced";
    assert.deepStrictEqual(Queries.technicianList(NONE), { path: "/Technician", select: sSelect, filter: "" });
    assert.strictEqual(Queries.technicianList({ apps: [], techs: ["O'Neil"] }).filter, "(MobileUser eq 'O''Neil')");
});

test("trend ignores the technician filter", () => {
    assert.deepStrictEqual(Queries.trend("W", D(2026, 9, 29), D(2026, 12, 15), BOTH), {
        path: "/UtilizationTrend",
        apply: "filter(Granularity eq 'W' and PeriodEndDate ge 2026-09-29 and PeriodStartDate le 2026-12-15 and (MobileApplication eq 'SAM' or MobileApplication eq 'FSM'))/" +
            "groupby((PeriodKey,PeriodLabel,PeriodStartDate,PeriodEndDate),aggregate(ActiveTechnicians,RegisteredTechnicians))"
    });
});
