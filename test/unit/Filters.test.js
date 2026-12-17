/* FilterCalculator, FilterValidation, FilterVariant, UtilizationConfig, UiState, ChartConfig */
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("../support/ui5-loader");
const FilterCalculator = load("model/utilization/FilterCalculator");
const FilterValidation = load("model/utilization/FilterValidation");
const FilterVariant = load("model/utilization/FilterVariant");
const UtilizationConfig = load("model/utilization/UtilizationConfig");
const UiState = load("model/utilization/UiState");
const ChartConfig = load("model/utilization/ChartConfig");

const D = (y, m, d) => new Date(y, m - 1, d);
/* Fallback text function, like the controller's _text without an i18n model */
const text = (k, a, f) => f.replace(/\{(\d+)\}/g, (m, i) => (a || [])[+i]);

test("buildFilterState: fixed period with comparison (key order as set in the model)", () => {
    const m = FilterCalculator.buildFilterState("THIS_MONTH", "PREVIOUS", D(2026, 12, 15), null, text);
    assert.deepStrictEqual(Object.keys(m), ["periodType", "compare", "from", "to", "periodState", "comparison",
        "comparisonText", "periodHint", "comparisonHint"]);
    assert.deepStrictEqual(m.from, D(2026, 12, 1));
    assert.deepStrictEqual(m.to, D(2026, 12, 15));
    assert.strictEqual(m.periodState, "None");
    assert.strictEqual(m.comparisonText, "01 Nov 2026 – 15 Nov 2026");
    assert.strictEqual(m.periodHint, "15 days · set by THIS_MONTH");
    assert.strictEqual(m.comparisonHint, "15 days");
});

test("buildFilterState: no comparison, custom range, invalid custom range", () => {
    const none = FilterCalculator.buildFilterState("TODAY", "NONE", D(2026, 12, 15), null, text);
    assert.strictEqual(none.comparison, null);
    assert.strictEqual(none.comparisonHint, "Not applicable – no comparison selected");
    const custom = FilterCalculator.buildFilterState("CUSTOM", "PREVIOUS", D(2026, 12, 15),
        { start: D(2026, 12, 1), end: D(2026, 12, 10) }, text);
    assert.strictEqual(custom.periodHint, "10 days");
    const bad = FilterCalculator.buildFilterState("CUSTOM", "PREVIOUS", D(2026, 12, 15),
        { start: D(2026, 12, 10), end: D(2026, 12, 5) }, text);
    assert.strictEqual(bad.periodState, "Error");
    assert.ok(!("from" in bad) && !("to" in bad));
    assert.strictEqual(bad.periodHint, "");
    assert.strictEqual(bad.comparison, null);
});

test("buildFilterState passes key and arguments to the text function", () => {
    const calls = [];
    FilterCalculator.buildFilterState("THIS_WEEK", "LAST_YEAR", D(2026, 12, 15), null, (k, a) => { calls.push([k, a]); return k; });
    assert.deepStrictEqual(calls, [
        ["xtit.periodType_THIS_WEEK", []],
        ["xtit.periodHintFixed", [2, "xtit.periodType_THIS_WEEK"]],
        ["xtit.comparisonHint", [2]]
    ]);
});

test("range: end capped at today, times removed, comparison passed through", () => {
    const r = FilterCalculator.range({ from: new Date(2026, 11, 1, 10), to: D(2026, 12, 31),
        comparison: { start: D(2026, 11, 1), end: D(2026, 11, 15) } }, new Date(2026, 11, 15, 18, 30));
    assert.deepStrictEqual(r, { from: D(2026, 12, 1), to: D(2026, 12, 15), today: D(2026, 12, 15),
        prev: { from: D(2026, 11, 1), to: D(2026, 11, 15) } });
    assert.strictEqual(FilterCalculator.range({ from: D(2026, 12, 1), to: D(2026, 12, 2), comparison: null }, D(2026, 12, 15)).prev, null);
});

test("compareLabel and criteria", () => {
    assert.strictEqual(FilterCalculator.compareLabel({ from: D(2026, 11, 1), to: D(2026, 11, 15) }), "vs. 01 Nov 2026 – 15 Nov 2026");
    assert.strictEqual(FilterCalculator.compareLabel({ from: D(2026, 11, 1), to: D(2026, 11, 1) }), "vs. 01 Nov 2026");
    assert.strictEqual(FilterCalculator.compareLabel(null), "");
    assert.deepStrictEqual(FilterCalculator.criteria({ apps: ["A"], techs: [], from: 1 }), { apps: ["A"], techs: [] });
});

test("FilterValidation.validateForGo", () => {
    assert.deepStrictEqual(FilterValidation.validateForGo({ periodState: "None", from: D(2026, 1, 1), to: D(2026, 1, 2) }), []);
    assert.deepStrictEqual(FilterValidation.validateForGo({ periodState: "Error", from: null, to: null }),
        [{ code: "PERIOD_INVALID", message: null }]);
    assert.deepStrictEqual(FilterValidation.validateForGo({ periodState: "None", from: D(2026, 1, 1), to: null }),
        [{ code: "PERIOD_MISSING", message: "Select a period first." }]);
    assert.strictEqual(FilterValidation.validateForGo(undefined)[0].code, "PERIOD_MISSING");
});

test("FilterVariant round trip, copies arrays, defaults for missing fields", () => {
    const fmt = (d) => d.toISOString().slice(0, 10) + "!";
    const filter = { periodType: "CUSTOM", from: new Date(Date.UTC(2026, 0, 5)), to: null, compare: "NONE", apps: ["A"], techs: undefined };
    const v = FilterVariant.toVariant(filter, fmt);
    assert.deepStrictEqual(v, { periodType: "CUSTOM", from: "2026-01-05!", to: null, compare: "NONE", apps: ["A"], techs: [] });
    assert.notStrictEqual(v.apps, filter.apps);

    const parse = (s) => "P(" + s + ")";
    assert.strictEqual(FilterVariant.fromVariant(null, parse), null);
    assert.deepStrictEqual(FilterVariant.fromVariant({}, parse),
        { periodType: "THIS_MONTH", compare: "PREVIOUS", apps: [], techs: [], custom: null });
    assert.deepStrictEqual(FilterVariant.fromVariant({ periodType: "CUSTOM", from: "a", to: "b", compare: "LAST_YEAR" }, parse).custom,
        { start: "P(a)", end: "P(b)" });
    assert.strictEqual(FilterVariant.fromVariant({ periodType: "CUSTOM", from: "a" }, parse).custom, null);
    assert.strictEqual(FilterVariant.fromVariant({ periodType: "TODAY", from: "a", to: "b" }, parse).custom, null);
});

test("UtilizationConfig: manifest entry wins as a whole, defaults otherwise", () => {
    const entry = { utilizationTargetPct: 90 };
    assert.strictEqual(UtilizationConfig.resolve(entry), entry);
    assert.deepStrictEqual(UtilizationConfig.resolve(undefined), {
        utilizationTargetPct: 85, engagementBands: { highlyActiveRatio: 0.75, regularRatio: 0.25 }, staleSyncDays: 30 });
    assert.notStrictEqual(UtilizationConfig.defaults(), UtilizationConfig.defaults());
});

test("UiState.createInitial and applyPatch", () => {
    const today = D(2026, 12, 15);
    const s = UiState.createInitial(today, { status: true });
    assert.strictEqual(s.currentDate, today);
    assert.strictEqual(s.filter.from, today);
    assert.strictEqual(s.filter.periodType, "THIS_MONTH");
    assert.deepStrictEqual(s.cols, { status: true });
    assert.notStrictEqual(UiState.createInitial(today, {}).filter, s.filter);

    const calls = [];
    UiState.applyPatch({ setProperty: (p, v) => calls.push([p, v]) }, "/filter", { a: 1, b: [2] });
    UiState.applyPatch({ setProperty: (p, v) => calls.push([p, v]) }, "", { kpi: {} });
    UiState.applyPatch({ setProperty: (p, v) => calls.push([p, v]) }, "", {});
    assert.deepStrictEqual(calls, [["/filter/a", 1], ["/filter/b", [2]], ["/kpi", {}]]);
});

test("ChartConfig returns fresh objects with the band colors", () => {
    assert.deepStrictEqual(ChartConfig.engagement().plotArea.colorPalette, ["#36A41D", "#1873B4", "#E9A23B", "#D20A0A"]);
    assert.notStrictEqual(ChartConfig.trend(), ChartConfig.trend());
    assert.deepStrictEqual(ChartConfig.trendAxisTitles("A", "R"), {
        valueAxis: { title: { visible: true, text: "A" } }, valueAxis2: { title: { visible: true, text: "R" } } });
    assert.strictEqual(ChartConfig.weekday().legend.visible, false);
});
