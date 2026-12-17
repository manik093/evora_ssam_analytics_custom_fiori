/* Format, KpiCalculator, EngagementBands, FunnelCalculator */
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("../support/ui5-loader");
const Format = load("model/utilization/Format");
const KpiCalculator = load("model/utilization/KpiCalculator");
const EngagementBands = load("model/utilization/EngagementBands");
const FunnelCalculator = load("model/utilization/FunnelCalculator");

const loc = (n) => n.toLocaleString();

test("Format.num: empty values are 0, strings and decimals converted", () => {
    assert.strictEqual(Format.num(null), 0);
    assert.strictEqual(Format.num(undefined), 0);
    assert.strictEqual(Format.num(""), 0);
    assert.strictEqual(Format.num("12"), 12);
    assert.strictEqual(Format.num("-3.5"), -3.5);
    assert.ok(Number.isNaN(Format.num("abc")));
});

test("Format.int rounds (also negative) and uses the locale separator", () => {
    assert.strictEqual(Format.int(1234.6), loc(1235));
    assert.strictEqual(Format.int(-2.5), loc(-2));
    assert.strictEqual(Format.int(0), "0");
});

test("Format.deltaText: sign arrow, decimals, unit", () => {
    assert.strictEqual(Format.deltaText(3, 0), "▲ 3");
    assert.strictEqual(Format.deltaText(0, 0), "▲ 0");
    assert.strictEqual(Format.deltaText(-1.25, 1, " pp"), "▼ 1.3 pp");
    assert.strictEqual(Format.deltaText(-0.04, 1), "▼ 0.0");
});

test("summarizeActivity: active only with days > 0, duplicates overwrite the map but count twice", () => {
    const s = KpiCalculator.summarizeActivity([
        { MobileUserInternal: "A", TechnicianDays: "3", NumberOfSessions: 7 },
        { MobileUserInternal: "B", TechnicianDays: 0, NumberOfSessions: 2 },
        { MobileUserInternal: "C", TechnicianDays: null },
        { MobileUserInternal: "A", TechnicianDays: 2 }
    ]);
    assert.deepStrictEqual(s.byUser, { A: { days: 2, sessions: 0 }, B: { days: 0, sessions: 2 }, C: { days: 0, sessions: 0 } });
    assert.strictEqual(s.active, 2);
    assert.strictEqual(s.daysSum, 5);
    assert.deepStrictEqual(KpiCalculator.summarizeActivity([]), { byUser: {}, active: 0, daysSum: 0 });
    assert.deepStrictEqual(KpiCalculator.summarizeActivity(null), { byUser: {}, active: 0, daysSum: 0 });
});

const BASE = { registered: 10, neverSynced: 2, newly: 1, active: 9, daysSum: 18, workingDays: 11, target: 85, prev: null, compareLabel: "" };

test("buildKpi without comparison", () => {
    assert.deepStrictEqual(KpiCalculator.buildKpi(BASE), {
        registered: "10", newlyText: "+1 newly registered in period", active: "9",
        rateSubtitle: "Active ÷ Registered in Period · Target 85 %", rateText: "90.0 %", rateState: "Success",
        inactive: "1", neverSyncedText: "2 have never synced", neverSyncedNum: 2,
        avgDays: "2.0", avgOfText: "of 11 working days",
        activeDeltaText: "", activeDeltaState: "None", avgDeltaText: "", avgDeltaState: "None",
        rateDeltaText: "At or above target"
    });
});

test("buildKpi with comparison: deltas and states", () => {
    const k = KpiCalculator.buildKpi(Object.assign({}, BASE, {
        prev: { active: 10, daysSum: 15, registered: 10 }, compareLabel: "vs. 01 Nov 2026 – 15 Nov 2026"
    }));
    assert.strictEqual(k.activeDeltaText, "▼ 1 vs. 01 Nov 2026 – 15 Nov 2026");
    assert.strictEqual(k.activeDeltaState, "Error");
    assert.strictEqual(k.rateDeltaText, "▼ 10.0 pp vs. 01 Nov 2026 – 15 Nov 2026 · At or above target");
    assert.strictEqual(k.avgDeltaText, "▲ 0.5 vs. 01 Nov 2026 – 15 Nov 2026");
    assert.strictEqual(k.avgDeltaState, "Success");
});

test("buildKpi edge cases: nobody registered or active, below target, active > registered", () => {
    const z = KpiCalculator.buildKpi(Object.assign({}, BASE, { registered: 0, active: 0, daysSum: 0, neverSynced: 0,
        prev: { active: 0, daysSum: 0, registered: 0 }, compareLabel: "vs. x" }));
    assert.strictEqual(z.rateText, "0.0 %");
    assert.strictEqual(z.rateState, "Warning");
    assert.strictEqual(z.avgDays, "0.0");
    assert.strictEqual(z.inactive, "0");
    assert.strictEqual(z.activeDeltaState, "Success");     // equal counts as success
    assert.strictEqual(z.rateDeltaText, "▲ 0.0 pp vs. x · Below target");
    const over = KpiCalculator.buildKpi(Object.assign({}, BASE, { registered: 5, active: 6 }));
    assert.strictEqual(over.inactive, "0");
    assert.strictEqual(over.rateText, "120.0 %");
});

test("EngagementBands.limits and bandOf (boundaries, decimals, minimum of 1)", () => {
    const l = EngagementBands.limits(11, 0.75, 0.25);
    assert.deepStrictEqual(l, { highMin: 9, regMin: 3 });
    assert.deepStrictEqual(EngagementBands.limits(1, 0.75, 0.25), { highMin: 1, regMin: 1 });
    assert.deepStrictEqual(EngagementBands.limits(2, 0.75, 0), { highMin: 2, regMin: 1 });
    assert.strictEqual(EngagementBands.bandOf(0, l), "Inactive");
    assert.strictEqual(EngagementBands.bandOf(-1, l), "Inactive");
    assert.strictEqual(EngagementBands.bandOf(0.5, l), "Occasional");
    assert.strictEqual(EngagementBands.bandOf(2, l), "Occasional");
    assert.strictEqual(EngagementBands.bandOf(3, l), "Regular");
    assert.strictEqual(EngagementBands.bandOf(8, l), "Regular");
    assert.strictEqual(EngagementBands.bandOf(9, l), "Highly active");
});

test("EngagementBands.rangeText and buildBands", () => {
    assert.strictEqual(EngagementBands.rangeText(1, 1), "1 day");
    assert.strictEqual(EngagementBands.rangeText(2, 2), "2 days");
    assert.strictEqual(EngagementBands.rangeText(1, 0), "–");
    assert.strictEqual(EngagementBands.rangeText(3, 8), "3–8 days");
    const counts = { "Highly active": 1, "Regular": 2, "Occasional": 3, "Inactive": 4 };
    assert.deepStrictEqual(EngagementBands.buildBands(counts, { highMin: 9, regMin: 3 }, 11), [
        { band: "Highly active", count: 1, range: "9+ of 11 days", color: "#36A41D" },
        { band: "Regular", count: 2, range: "3–8 days", color: "#1873B4" },
        { band: "Occasional", count: 3, range: "1–2 days", color: "#E9A23B" },
        { band: "Inactive", count: 4, range: "0 days", color: "#D20A0A" }
    ]);
    assert.strictEqual(EngagementBands.buildBands(counts, { highMin: 1, regMin: 1 }, 1)[2].range, "–");
    assert.strictEqual(EngagementBands.bandNote(0.75, 0.25),
        "Band limits are set in the app configuration (default 75 % / 25 % of working days).");
});

test("FunnelCalculator.build: percentages of registered, base 1 when 0, synced never negative", () => {
    assert.deepStrictEqual(FunnelCalculator.build(10, 2, 7, 3), [
        { label: "Registered", pct: 100, valueText: "10 · 100 %" },
        { label: "Synced at least once", pct: 80, valueText: "8 · 80 %" },
        { label: "Active in period", pct: 70, valueText: "7 · 70 %" },
        { label: "Highly active", pct: 30, valueText: "3 · 30 %" }
    ]);
    const zero = FunnelCalculator.build(0, 3, 2, 0);
    assert.deepStrictEqual(zero.map((s) => s.pct), [0, 0, 200, 0]);
    assert.strictEqual(zero[1].valueText, "0 · 0 %");
    assert.strictEqual(FunnelCalculator.build(3, 0, 1, 0)[2].pct, 33);
    assert.strictEqual(FunnelCalculator.neverSyncedMessage(4),
        "4 technicians are registered but have never synced – onboarding candidates.");
});
