"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const DateUtil = require("../support/ui5-loader")("util/DateUtil");

const D = (y, m, d) => new Date(y, m - 1, d);

test("toIso uses local date parts with zero padding", () => {
    assert.strictEqual(DateUtil.toIso(D(2026, 1, 5)), "2026-01-05");
    assert.strictEqual(DateUtil.toIso(new Date(2026, 11, 31, 23, 59)), "2026-12-31");
});

test("parseIso: date, datetime string, empty values", () => {
    assert.deepStrictEqual(DateUtil.parseIso("2026-03-09"), D(2026, 3, 9));
    assert.deepStrictEqual(DateUtil.parseIso("2026-03-09T22:15:00Z"), D(2026, 3, 9));
    assert.strictEqual(DateUtil.parseIso(""), null);
    assert.strictEqual(DateUtil.parseIso(null), null);
    assert.strictEqual(DateUtil.parseIso(undefined), null);
});

test("startOfDay, addDays (also negative, across months/years), minDate", () => {
    assert.deepStrictEqual(DateUtil.startOfDay(new Date(2026, 4, 3, 17, 30)), D(2026, 5, 3));
    assert.deepStrictEqual(DateUtil.addDays(D(2026, 12, 30), 3), D(2027, 1, 2));
    assert.deepStrictEqual(DateUtil.addDays(D(2026, 3, 1), -1), D(2026, 2, 28));
    assert.deepStrictEqual(DateUtil.addDays(D(2026, 3, 1), 0), D(2026, 3, 1));
    const a = D(2026, 1, 1), b = D(2026, 1, 2);
    assert.strictEqual(DateUtil.minDate(a, b), a);
    assert.strictEqual(DateUtil.minDate(b, a), a);
});

test("addDays does not change its input", () => {
    const d = D(2026, 1, 1);
    DateUtil.addDays(d, 5);
    assert.deepStrictEqual(d, D(2026, 1, 1));
});

test("workingDays counts Monday to Friday inclusive", () => {
    assert.strictEqual(DateUtil.workingDays(D(2026, 12, 14), D(2026, 12, 20)), 5);   // Mon-Sun
    assert.strictEqual(DateUtil.workingDays(D(2026, 12, 1), D(2026, 12, 31)), 23);
    assert.strictEqual(DateUtil.workingDays(D(2026, 12, 19), D(2026, 12, 20)), 0);   // weekend only
    assert.strictEqual(DateUtil.workingDays(D(2026, 12, 15), D(2026, 12, 15)), 1);
    assert.strictEqual(DateUtil.workingDays(D(2026, 12, 20), D(2026, 12, 10)), 0);   // reversed range
});
