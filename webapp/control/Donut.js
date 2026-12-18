sap.ui.define([
    "sap/ui/core/Control",
    "evora/ssamanalyticstool/model/SyncRateCalc"
], function (Control, Calc) {
    "use strict";

    /*
     * Donut – SVG donut with a centre text, used by Sync Outcomes (section 5) and Initial vs. Delta (section 6).
     * segments: [{ value: number, color: "rgb(…)", label?: string }], drawn clockwise from 12 o'clock.
     * Segments below 0.5 % get a minimum visible arc of 1.2 % of the circle.
     */
    var SIZE = 132;

    return Control.extend("evora.ssamanalyticstool.control.Donut", {
        metadata: {
            properties: {
                segments: { type: "object", defaultValue: [] },
                centerValue: { type: "string", defaultValue: "" },
                centerLabel: { type: "string", defaultValue: "" },
                ringWidth: { type: "float", defaultValue: 24 },
                /* colour of the full ring when all values are 0 */
                emptyColor: { type: "string", defaultValue: "rgb(238,241,244)" }
            }
        },

        renderer: {
            apiVersion: 2,
            render: function (rm, oControl) {
                var aSeg = (oControl.getSegments() || []).filter(Boolean);
                var w = oControl.getRingWidth();
                var r = (SIZE - w) / 2, c = SIZE / 2, C = 2 * Math.PI * r;
                var arcs = Calc.donutArcs(aSeg.map(function (s) { return s.value; }), 0.5, 1.2);
                var total = arcs.reduce(function (s, a) { return s + a; }, 0);

                var svg = '<svg width="' + SIZE + '" height="' + SIZE + '" viewBox="0 0 ' + SIZE + " " + SIZE + '" role="img">';
                if (!total) {
                    svg += '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="' +
                        oControl.getEmptyColor() + '" stroke-width="' + w + '"/>';
                } else {
                    var offset = 0;
                    aSeg.forEach(function (s, i) {
                        var len = arcs[i] / 100 * C;
                        if (len <= 0) { return; }
                        svg += '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="' + s.color +
                            '" stroke-width="' + w + '" stroke-dasharray="' + len.toFixed(2) + " " + (C - len).toFixed(2) +
                            '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + c + " " + c + ')"/>';
                        offset += len;
                    });
                }
                svg += "</svg>";

                rm.openStart("div", oControl);
                rm.class("ssamDonut");
                rm.openEnd();
                rm.unsafeHtml(svg);
                rm.openStart("div");
                rm.class("ssamRingCenter");
                rm.openEnd();
                rm.openStart("span");
                rm.class("ssamRingValue");
                rm.openEnd();
                rm.text(oControl.getCenterValue());
                rm.close("span");
                rm.openStart("span");
                rm.class("ssamRingUnit");
                rm.openEnd();
                rm.text(oControl.getCenterLabel());
                rm.close("span");
                rm.close("div");
                rm.close("div");
            }
        }
    });
});
