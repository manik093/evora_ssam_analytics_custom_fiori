sap.ui.define([
    "evora/ssamanalyticstool/model/utilization/EngagementBands"
], function (EngagementBands) {
    "use strict";

    /*
     * ChartConfig – viz properties of the three charts (pure: returns new objects).
     */

    function axisCommon() { return { title: { visible: false } }; }

    /* Trend: bars (active technicians) and line (utilization rate, fixed 0–100). */
    function trend() {
        var oAxisCommon = axisCommon();
        return {
            title: { visible: false },
            legend: { visible: true },
            legendGroup: { layout: { position: "bottom" } },
            plotArea: {
                dataShape: { primaryAxis: ["bar"], secondaryAxis: ["line"] },
                primaryValuesColorPalette: ["#5899DA"],
                secondaryValuesColorPalette: ["#E8743B"],
                secondaryScale: { fixedRange: true, minValue: 0, maxValue: 100 },
                dataLabel: { visible: false }
            },
            valueAxis: oAxisCommon,
            valueAxis2: oAxisCommon,
            categoryAxis: oAxisCommon
        };
    }

    /* Axis titles of the trend chart (set once the i18n texts are available). */
    function trendAxisTitles(sActiveTitle, sRateTitle) {
        return {
            valueAxis: { title: { visible: true, text: sActiveTitle } },
            valueAxis2: { title: { visible: true, text: sRateTitle } }
        };
    }

    function engagement() {
        return {
            title: { visible: false },
            legend: { visible: false },
            plotArea: { colorPalette: EngagementBands.BAND_COLORS, dataLabel: { visible: true } }
        };
    }

    function weekday() {
        var oAxisCommon = axisCommon();
        return {
            title: { visible: false },
            legend: { visible: false },
            plotArea: { colorPalette: ["#5899DA"], dataLabel: { visible: true } },
            valueAxis: oAxisCommon,
            categoryAxis: oAxisCommon
        };
    }

    return { trend: trend, trendAxisTitles: trendAxisTitles, engagement: engagement, weekday: weekday };
});
