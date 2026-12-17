"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const ErrorParser = require("../support/ui5-loader")("util/ErrorParser");

const parse = ErrorParser.parse;

test("Error object: message is used unchanged (as the old MessageBox text)", () => {
    assert.deepStrictEqual(parse(new Error("Backend down")), [{ type: "error", message: "Backend down" }]);
});

test("OData V4 request error with status and error details keeps the main message only", () => {
    const e = new Error("Value too long");
    e.status = 400;
    e.error = { message: "Value too long", details: [{ message: "Detail" }] };
    assert.deepStrictEqual(parse(e), [{ type: "error", message: "Value too long" }]);
});

test("network error (status 0) and timeout are typed", () => {
    const e = new Error("Network error");
    e.status = 0;
    assert.deepStrictEqual(parse(e), [{ type: "network", message: "Network error" }]);
    assert.deepStrictEqual(parse({ status: 0, statusText: "timeout", responseText: "" }),
        [{ type: "timeout", message: "timeout" }]);
});

test("OData V4 JSON body with details, duplicates removed", () => {
    const body = JSON.stringify({ error: { code: "X", message: "Main", details: [{ message: "Detail 1" }, { message: "Main" }, { message: "Detail 2" }] } });
    assert.deepStrictEqual(parse({ status: 400, responseText: body }), [
        { type: "error", message: "Main" },
        { type: "error", message: "Detail 1" },
        { type: "error", message: "Detail 2" }
    ]);
});

test("OData V2 JSON body (message.value, innererror.errordetails)", () => {
    const body = JSON.stringify({ error: { message: { lang: "en", value: "V2 main" },
        innererror: { errordetails: [{ message: "V2 detail" }] } } });
    assert.deepStrictEqual(parse(body).map((m) => m.message), ["V2 main", "V2 detail"]);
});

test("parsed JSON error object without Error message", () => {
    assert.deepStrictEqual(parse({ error: { message: "Plain object" } }), [{ type: "error", message: "Plain object" }]);
});

test("XML error body with namespaced message tags and entities", () => {
    const xml = "<?xml version=\"1.0\"?><m:error xmlns:m=\"x\"><m:code>1</m:code>" +
        "<m:message xml:lang=\"en\">Tom &amp; Jerry &lt;failed&gt;</m:message></m:error>";
    assert.deepStrictEqual(parse({ status: 500, responseText: xml }), [{ type: "error", message: "Tom & Jerry <failed>" }]);
});

test("HTML error page uses the title, otherwise the plain text", () => {
    assert.deepStrictEqual(parse("<html><head><title>502 Bad Gateway</title></head><body>x</body></html>"),
        [{ type: "error", message: "502 Bad Gateway" }]);
    assert.deepStrictEqual(parse("<html><body><h1>Forbidden</h1> <p>no access</p></body></html>"),
        [{ type: "error", message: "Forbidden no access" }]);
});

test("invalid JSON falls back to the raw text", () => {
    assert.deepStrictEqual(parse("{not json"), [{ type: "error", message: "{not json" }]);
});

test("plain string", () => {
    assert.deepStrictEqual(parse("Something failed"), [{ type: "error", message: "Something failed" }]);
});

test("empty and unknown inputs never throw and never return an empty list", () => {
    assert.deepStrictEqual(parse(undefined), [{ type: "error", message: "undefined" }]);
    assert.deepStrictEqual(parse(null), [{ type: "error", message: "null" }]);
    assert.deepStrictEqual(parse(""), [{ type: "error", message: "" }]);
    assert.deepStrictEqual(parse(42), [{ type: "error", message: "42" }]);
    assert.deepStrictEqual(parse({}), [{ type: "error", message: "[object Object]" }]);
    assert.deepStrictEqual(parse({ status: 503, statusText: "Service Unavailable", responseText: "" }),
        [{ type: "error", message: "Service Unavailable" }]);
});

test("objects that throw on access or conversion do not break the parser", () => {
    const evil = { get message() { throw new Error("boom"); }, toString() { throw new Error("boom"); } };
    assert.deepStrictEqual(parse(evil), [{ type: "error", message: "Unknown error" }]);
    assert.deepStrictEqual(parse(Object.create(null)), [{ type: "error", message: "Unknown error" }]);
});
