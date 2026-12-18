sap.ui.define([
    "sap/ui/core/Control"
], function (Control) {
    "use strict";

    /*
     * RateRing – sync rate ring of the Synchronization Rate key figures (section 3).
     * Scale min–max (default 80–100 %), the arc coloured by criticality and a short dark tick at the target.
     * Built as SVG because RadialMicroChart cannot show an 80–100 scale with a target mark.
     */
    var SIZE = 132, STROKE = 14;
    var R = (SIZE - STROKE) / 2;
    var C = 2 * Math.PI * R;

    var COLORS = {
        good: "rgb(37,111,58)",
        warning: "rgb(229,162,0)",
        error: "rgb(187,0,0)",
        track: "rgb(238,241,244)",
        tick: "rgb(19,30,41)"
    };

    function fmt(v) {
        return v === null || v === undefined || isNaN(v) ? "–" : (Math.round(Math.abs(v) * 10 + 1e-9) / 10 * Math.sign(v || 1)).toFixed(1);
    }

    return Control.extend("evora.ssamanalyticstool.control.RateRing", {
        metadata: {
            properties: {
                /* rate in %; null / undefined = nothing completed */
                value: { type: "any", defaultValue: null },
                target: { type: "float", defaultValue: 98 },
                min: { type: "float", defaultValue: 80 },
                max: { type: "float", defaultValue: 100 },
                /* warning band below target in pp */
                warningBand: { type: "float", defaultValue: 3 },
                unitText: { type: "string", defaultValue: "percent" }
            }
        },

        renderer: {
            apiVersion: 2,
            render: function (rm, oControl) {
                var v = oControl.getValue();
                var has = v !== null && v !== undefined && v !== "" && !isNaN(v);
                v = has ? Number(v) : null;
                var min = oControl.getMin(), max = oControl.getMax(), target = oControl.getTarget();
                var frac = has ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0;
                var color = !has ? COLORS.track
                    : v >= target ? COLORS.good
                        : v >= target - oControl.getWarningBand() ? COLORS.warning : COLORS.error;
                var below = has && v < min;
                var c = SIZE / 2;

                /* target tick: angle from 12 o'clock, clockwise */
                var a = (Math.max(0, Math.min(1, (target - min) / (max - min))) * 360 - 90) * Math.PI / 180;
                var r1 = R - STROKE / 2 - 2, r2 = R + STROKE / 2 + 2;

                var svg = '<svg width="' + SIZE + '" height="' + SIZE + '" viewBox="0 0 ' + SIZE + " " + SIZE + '" role="img">' +
                    '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke="' + COLORS.track + '" stroke-width="' + STROKE + '"/>' +
                    (frac > 0 ? '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke="' + color +
                        '" stroke-width="' + STROKE + '" stroke-dasharray="' + (frac * C).toFixed(2) + " " + C.toFixed(2) +
                        '" transform="rotate(-90 ' + c + " " + c + ')"/>' : "") +
                    '<line x1="' + (c + r1 * Math.cos(a)).toFixed(2) + '" y1="' + (c + r1 * Math.sin(a)).toFixed(2) +
                        '" x2="' + (c + r2 * Math.cos(a)).toFixed(2) + '" y2="' + (c + r2 * Math.sin(a)).toFixed(2) +
                        '" stroke="' + COLORS.tick + '" stroke-width="2.5" stroke-linecap="round"/>' +
                    "</svg>";

                rm.openStart("div", oControl);
                rm.class("ssamRateRing");
                rm.attr("title", (has ? fmt(v) + " %" : "–") + " · target " + fmt(target) + " %");
                rm.openEnd();
                rm.unsafeHtml(svg);
                rm.openStart("div");
                rm.class("ssamRingCenter");
                rm.openEnd();
                rm.openStart("span");
                rm.class("ssamRingValue");
                if (below) { rm.class("ssamTextError"); }
                rm.openEnd();
                rm.text(fmt(v));
                rm.close("span");
                rm.openStart("span");
                rm.class("ssamRingUnit");
                rm.openEnd();
                rm.text(oControl.getUnitText());
                rm.close("span");
                rm.close("div");
                rm.close("div");
            }
        }
    });
});
