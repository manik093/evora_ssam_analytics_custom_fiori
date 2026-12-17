sap.ui.define([], function () {
    "use strict";

    /*
     * ODataQuery – pure helpers to build OData V4 $filter / $apply fragments.
     */

    /* String literal with single quotes doubled, e.g. O'Neil -> 'O''Neil'. */
    function quote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

    /* "(Prop eq 'a' or Prop eq 'b')", or "" when no values are given. */
    function anyOf(sProp, aValues) {
        return aValues && aValues.length
            ? "(" + aValues.map(function (v) { return sProp + " eq " + quote(v); }).join(" or ") + ")"
            : "";
    }

    /* Joins all non-empty conditions with " and ". */
    function and() { return Array.prototype.filter.call(arguments, Boolean).join(" and "); }

    /* "filter(<s>)/" as $apply step, or "" when there is no condition. */
    function filterStep(s) { return s ? "filter(" + s + ")/" : ""; }

    return {
        quote: quote,
        anyOf: anyOf,
        and: and,
        filterStep: filterStep
    };
});
