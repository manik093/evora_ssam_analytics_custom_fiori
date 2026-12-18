sap.ui.define([
    "sap/ui/core/Control"
], function (Control) {
    "use strict";

    /*
     * SyncTimeline – section 11 of the Synchronization Rate tab (technician drill-down).
     * Every sync is one mark: x = day (one column per day), y = start time (05:00 at the top, 21:00 at the bottom).
     *   successful = filled circle, failed = red ×, still open (R, O) = grey circle.
     * Marks of one day are spread horizontally by a fixed offset derived from the session ID (never random),
     * so the picture is identical after a reload.
     *
     *   days     { start: Date, end: Date }  (max 31 columns, the caller limits the range)
     *   sessions [{ id, date: Date, minutes, status: "S"|"F"|"R"|"O", tip }]
     */
    var LEFT = 44, TOP = 10, COL_W = 28, HOUR_H = 18, H_FROM = 5, H_TO = 21, BOTTOM = 24, RIGHT = 8;
    var COLORS = { successful: "rgb(88,153,218)", failed: "rgb(187,0,0)", open: "rgb(186,195,204)",
        weekend: "rgb(247,248,249)", grid: "rgb(229,233,237)", text: "rgb(85,107,130)" };

    function esc(s) {
        return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
        });
    }
    function sod(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
    function dayDiff(a, b) { return Math.round((sod(b) - sod(a)) / 86400000); }

    /* Stable hash of the session ID → offset in [-9, 9] px. */
    function offset(sId) {
        var h = 0, s = String(sId || "");
        for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; }
        return (Math.abs(h) % 19) - 9;
    }

    return Control.extend("evora.ssamanalyticstool.control.SyncTimeline", {
        metadata: {
            properties: {
                days: { type: "any", defaultValue: null },
                sessions: { type: "any", defaultValue: [] },
                todayText: { type: "string", defaultValue: "Today" }
            }
        },

        renderer: {
            apiVersion: 2,
            render: function (rm, oControl) {
                var oDays = oControl.getDays();
                rm.openStart("div", oControl);
                rm.class("ssamSyncTimeline");
                rm.openEnd();
                if (oDays && oDays.start && oDays.end) {
                    var n = Math.max(1, Math.min(31, dayDiff(oDays.start, oDays.end) + 1));
                    var W = LEFT + n * COL_W + RIGHT;
                    var H = TOP + (H_TO - H_FROM) * HOUR_H + BOTTOM;
                    var today = sod(new Date());
                    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" style="max-width:' + (W * 1.6) + 'px" role="img">';

                    /* weekend bands, day labels */
                    for (var i = 0; i < n; i++) {
                        var d = new Date(oDays.start.getFullYear(), oDays.start.getMonth(), oDays.start.getDate() + i);
                        var x = LEFT + i * COL_W;
                        if (d.getDay() === 0 || d.getDay() === 6) {
                            svg += '<rect x="' + x + '" y="' + TOP + '" width="' + COL_W + '" height="' + (H_TO - H_FROM) * HOUR_H + '" fill="' + COLORS.weekend + '"/>';
                        }
                        var bToday = sod(d).getTime() === today.getTime();
                        svg += '<text x="' + (x + COL_W / 2) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="' + (bToday ? 9 : 10) +
                            '" fill="' + COLORS.text + '"' + (bToday ? ' font-weight="bold"' : "") + ">" +
                            esc(bToday ? oControl.getTodayText() : d.getDate()) + "</text>";
                    }

                    /* hour grid at 06, 09 … 21 */
                    [6, 9, 12, 15, 18, 21].forEach(function (h) {
                        var y = TOP + (h - H_FROM) * HOUR_H;
                        svg += '<line x1="' + LEFT + '" x2="' + (W - RIGHT) + '" y1="' + y + '" y2="' + y + '" stroke="' + COLORS.grid + '" stroke-width="1"/>' +
                            '<text x="' + (LEFT - 6) + '" y="' + (y + 3) + '" text-anchor="end" font-size="10" fill="' + COLORS.text + '">' +
                            (h < 10 ? "0" : "") + h + ":00</text>";
                    });

                    /* marks */
                    (oControl.getSessions() || []).forEach(function (s) {
                        var col = dayDiff(oDays.start, s.date);
                        if (col < 0 || col >= n) { return; }
                        var hours = Math.max(H_FROM, Math.min(H_TO, s.minutes / 60));
                        var cx = LEFT + col * COL_W + COL_W / 2 + offset(s.id);
                        var cy = TOP + (hours - H_FROM) * HOUR_H;
                        var mark;
                        if (s.status === "S") {
                            mark = '<circle cx="' + cx + '" cy="' + cy + '" r="4.2" fill="' + COLORS.successful + '"/>';
                        } else if (s.status === "F") {
                            mark = '<path d="M' + (cx - 3.6) + " " + (cy - 3.6) + "L" + (cx + 3.6) + " " + (cy + 3.6) +
                                "M" + (cx + 3.6) + " " + (cy - 3.6) + "L" + (cx - 3.6) + " " + (cy + 3.6) +
                                '" stroke="' + COLORS.failed + '" stroke-width="2.2" stroke-linecap="round" fill="none"/>';
                        } else {
                            mark = '<circle cx="' + cx + '" cy="' + cy + '" r="4.2" fill="' + COLORS.open + '"/>';
                        }
                        svg += "<g>" + mark + "<title>" + esc(s.tip) + "</title></g>";
                    });

                    rm.unsafeHtml(svg + "</svg>");
                }
                rm.close("div");
            }
        }
    });
});
