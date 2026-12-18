sap.ui.define([], function () {
    "use strict";

    /*
     * SyncRateCalc – pure calculations for the Synchronization Rate tab (KPI 2).
     * No UI5 dependencies: every function takes plain values / plain JSON and returns plain values,
     * so the module can be unit-tested in isolation (test/unit/model/SyncRateCalc.qunit.js).
     *
     * KPI definition (handover):
     *   completed = successful + failed;  sync rate = successful ÷ completed × 100.
     *   Open syncs (in progress, open > 1 day) are never part of the rate.
     *   A rate with no completed syncs is null (shown as "–", never 0.0 %).
     */

    /* Thresholds of the insight rules and other tunables – meant to move to the Configuration Manager later. */
    var INSIGHT_RULES = {
        dipMinCompleted: 100,       // rule 1: a working day needs at least this many completed syncs
        dipMinGapPp: 2,             // rule 1: day rate this many pp below the period rate
        dipVersionMinSharePct: 50,  // rule 1: second sentence only when one version holds this share of the failures
        topTechnicians: 10,         // rule 2: the n technicians with the most failures ...
        topTechniciansSharePct: 40, // rule 2: ... cause at least this share of all failures
        initialGapPp: 5,            // rule 3: initial rate this many pp below the delta rate
        versionGapPp: 5,            // rule 4: outdated version this many pp below the newest version
        maxCards: 4
    };

    /* Warning band below target (pp) for criticality 2 – the same rule the backend uses for SyncRateCriticality. */
    var WARNING_BAND_PP = 3;
    /* Health tag "Critical" below this rate. */
    var CRITICAL_RATE = 90;
    /* Second band of the calendar and the "current run" fact. */
    var GOOD_RUN_RATE = 96;

    var WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var WEEKDAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    /* ---------- numbers ---------- */

    function num(v) { return v === null || v === undefined || v === "" ? 0 : Number(v); }

    /* Round half away from zero to the given decimals (UI5 NumberFormat behaviour), robust against float noise. */
    function round(v, decimals) {
        if (v === null || v === undefined || isNaN(v)) { return null; }
        var f = Math.pow(10, decimals === undefined ? 1 : decimals);
        var x = Math.abs(v) * f;
        x = Math.round(Number(x.toFixed(6)));
        return (v < 0 ? -x : x) / f;
    }

    /* Sync rate in % or null when nothing completed. */
    function rate(successful, failed) {
        var s = num(successful), c = s + num(failed);
        return c > 0 ? s / c * 100 : null;
    }

    /* value ÷ total × 100, null when the total is 0. */
    function share(value, total) {
        return num(total) > 0 ? num(value) / num(total) * 100 : null;
    }

    /* Successful syncs still missing to reach the target: ceil(target ÷ 100 × C) − S (≤ 0 = target reached). */
    function gapToTarget(successful, failed, target) {
        var s = num(successful), c = s + num(failed);
        return Math.ceil(Number((num(target) / 100 * c).toFixed(6))) - s;
    }

    /* 3 ≥ target, 2 within the warning band below, 1 below that, 0 nothing completed. */
    function criticality(r, target) {
        if (r === null || r === undefined) { return 0; }
        var rr = round(r, 1);
        if (rr >= target) { return 3; }
        if (rr >= target - WARNING_BAND_PP) { return 2; }
        return 1;
    }

    /* Health of a technician: none | critical | below | healthy. */
    function health(r, target) {
        if (r === null || r === undefined) { return "none"; }
        var rr = round(r, 1);
        if (rr < CRITICAL_RATE) { return "critical"; }
        if (rr < target) { return "below"; }
        return "healthy";
    }

    function median(aValues) {
        var a = (aValues || []).map(num).sort(function (x, y) { return x - y; });
        if (!a.length) { return 0; }
        var m = Math.floor(a.length / 2);
        return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    }

    /* Sums the counters of the period rows (rows of several mobile applications / days may be added). */
    var COUNTERS = ["NumberOfSyncs", "SuccessfulSyncs", "FailedSyncs", "InProgressSyncs", "OpenOverOneDaySyncs",
        "OpenSyncs", "CompletedSyncs", "TechnicianDays"];

    function sumRows(aRows) {
        var t = {};
        COUNTERS.forEach(function (k) { t[k] = 0; });
        (aRows || []).forEach(function (r) {
            COUNTERS.forEach(function (k) { t[k] += num(r[k]); });
        });
        return t;
    }

    /* Key figures of section 3 from the summed day rows. */
    function keyFigures(oTotals, target) {
        var S = oTotals.SuccessfulSyncs, F = oTotals.FailedSyncs, N = oTotals.NumberOfSyncs, TD = oTotals.TechnicianDays;
        var r = rate(S, F);
        return {
            successful: S, failed: F, total: N, completed: S + F, technicianDays: TD,
            rate: r,
            gap: gapToTarget(S, F, target),
            criticality: criticality(r, target),
            onTarget: r !== null && round(r, 1) >= target,
            syncsPerTechDay: TD > 0 ? N / TD : null
        };
    }

    /* Difference current − previous, null when one side is missing. */
    function delta(cur, prev) {
        return cur === null || cur === undefined || prev === null || prev === undefined ? null : cur - prev;
    }

    /* Relative change in %, null when the previous value is 0 or missing. */
    function relDelta(cur, prev) {
        return prev ? (cur - prev) / prev * 100 : null;
    }

    /* ---------- section 5 / 6 ---------- */

    /* Outcome segments of section 5; shares of their own sum when they do not add up to NumberOfSyncs. */
    function outcomes(oTotals) {
        var a = [
            { key: "successful", value: oTotals.SuccessfulSyncs },
            { key: "failed", value: oTotals.FailedSyncs },
            { key: "inProgress", value: oTotals.InProgressSyncs },
            { key: "openOverOneDay", value: oTotals.OpenOverOneDaySyncs }
        ];
        var sum = a.reduce(function (s, x) { return s + x.value; }, 0);
        var base = sum === oTotals.NumberOfSyncs ? oTotals.NumberOfSyncs : sum;
        a.forEach(function (x) { x.share = share(x.value, base); });
        return { segments: a, total: base };
    }

    /*
     * Initial vs. Delta (section 6) from the rows grouped by SyncType (I / D).
     * k = (failed I ÷ completed I) ÷ (failed D ÷ completed D), rounded to a whole number.
     */
    function initialDelta(aRows) {
        var m = { I: { N: 0, S: 0, F: 0 }, D: { N: 0, S: 0, F: 0 } };
        (aRows || []).forEach(function (r) {
            var t = m[r.SyncType];
            if (!t) { return; }
            t.N += num(r.NumberOfSyncs); t.S += num(r.SuccessfulSyncs); t.F += num(r.FailedSyncs);
        });
        var I = m.I, D = m.D;
        var totN = I.N + D.N, totS = I.S + D.S, totF = I.F + D.F;
        var failI = I.S + I.F ? I.F / (I.S + I.F) : null;
        var failD = D.S + D.F ? D.F / (D.S + D.F) : null;
        var k = failI !== null && failD ? failI / failD : null;
        return {
            initial: { syncs: I.N, successful: I.S, failed: I.F, rate: rate(I.S, I.F),
                shareSyncs: share(I.N, totN), shareSuccessful: share(I.S, totS), shareFailed: share(I.F, totF) },
            delta: { syncs: D.N, successful: D.S, failed: D.F, rate: rate(D.S, D.F),
                shareSyncs: share(D.N, totN), shareSuccessful: share(D.S, totS), shareFailed: share(D.F, totF) },
            total: { syncs: totN, successful: totS, failed: totF },
            kRaw: k,
            k: k === null ? null : Math.round(k),
            hasInitial: I.N > 0
        };
    }

    /*
     * Donut arcs: shares of the circle with a minimum visible arc for small (non-zero) segments.
     * Segments below minSharePct get minArcPct; the others are scaled down to keep the total at 100 %.
     */
    function donutArcs(aValues, minSharePct, minArcPct) {
        var total = aValues.reduce(function (s, v) { return s + num(v); }, 0);
        if (!total) { return aValues.map(function () { return 0; }); }
        var pct = aValues.map(function (v) { return num(v) / total * 100; });
        var small = pct.map(function (p) { return p > 0 && p < minSharePct; });
        var fixed = small.reduce(function (s, b) { return s + (b ? minArcPct : 0); }, 0);
        var rest = pct.reduce(function (s, p, i) { return s + (small[i] ? 0 : p); }, 0);
        return pct.map(function (p, i) {
            if (small[i]) { return minArcPct; }
            return rest ? p / rest * (100 - fixed) : 0;
        });
    }

    /* ---------- dates ---------- */

    function d(y, m, day) { return new Date(y, m, day); }
    function startOfDay(x) { return d(x.getFullYear(), x.getMonth(), x.getDate()); }
    function addDays(x, n) { return d(x.getFullYear(), x.getMonth(), x.getDate() + n); }
    function daysBetween(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / 86400000); }
    function mondayOf(x) { return addDays(x, -((x.getDay() + 6) % 7)); }
    /* 0 = Monday … 6 = Sunday */
    function weekdayIndex(x) { return (x.getDay() + 6) % 7; }
    function isWorkingDay(x) { return weekdayIndex(x) < 5; }
    function pad(n) { return String(n).padStart(2, "0"); }
    function isoDate(x) { return x.getFullYear() + "-" + pad(x.getMonth() + 1) + "-" + pad(x.getDate()); }

    /* Parses an Edm.Date string (yyyy-MM-dd) into a local date. */
    function parseDate(s) {
        if (!s) { return null; }
        if (s instanceof Date) { return startOfDay(s); }
        var p = String(s).substring(0, 10).split("-");
        return p.length === 3 ? d(+p[0], +p[1] - 1, +p[2]) : null;
    }

    /*
     * Parses a time stamp delivered either as Edm.DateTimeOffset (ISO string) or as a decimal / string
     * YYYYMMDDhhmmss (ABAP time stamp). Returns a Date or null.
     */
    function parseTimestamp(v) {
        if (v === null || v === undefined || v === "" || v === 0 || v === "0") { return null; }
        if (v instanceof Date) { return v; }
        var s = String(v);
        if (/^\d{14}(\.\d+)?$/.test(s)) {
            return new Date(+s.substr(0, 4), +s.substr(4, 2) - 1, +s.substr(6, 2), +s.substr(8, 2), +s.substr(10, 2), +s.substr(12, 2));
        }
        var dt = new Date(s);
        return isNaN(dt.getTime()) ? null : dt;
    }

    /* "Mon 14 Dec" */
    function fmtDay(x) { return x ? WEEKDAYS_SHORT[weekdayIndex(x)] + " " + x.getDate() + " " + MONTHS[x.getMonth()] : ""; }
    /* "14 Dec" */
    function fmtDayMonth(x) { return x ? pad(x.getDate()) + " " + MONTHS[x.getMonth()] : ""; }

    /* Version label = the part after the last underscore of MobileApplication (…_2310 → 2310). */
    function versionLabel(sApp) {
        if (!sApp) { return ""; }
        var s = String(sApp);
        var i = s.lastIndexOf("_");
        return i > -1 ? s.substring(i + 1) : s;
    }

    /* Numeric comparison of two application names by their version label (higher = newer). */
    function compareVersions(a, b) {
        var va = versionLabel(a), vb = versionLabel(b);
        var na = Number(va), nb = Number(vb);
        if (!isNaN(na) && !isNaN(nb)) { return na - nb; }
        return String(va).localeCompare(String(vb));
    }

    /* ---------- section 4: granularity ---------- */

    /* Default trend granularity for the Period Type (set on Go). */
    function defaultGranularity(sPeriodType, from, to) {
        switch (sPeriodType) {
            case "TODAY": case "THIS_WEEK": case "THIS_MONTH": return "D";
            case "THIS_QUARTER": return "W";
            case "THIS_YEAR": return "M";
            default:
                var days = daysBetween(from, to) + 1;
                if (days <= 31) { return "D"; }
                if (days <= 26 * 7) { return "W"; }
                return "M";
        }
    }

    /* Day granularity is only available up to 13 months back. */
    function dayGranularityAvailable(from, today) {
        var limit = d(today.getFullYear(), today.getMonth() - 13, today.getDate());
        return from >= limit;
    }

    /* Axis label of a trend point: "Tu 1" / "Today", "W51", "Dec 26", "Q4 26", "2026". */
    function trendLabel(sGranularity, start, sPeriodKey, today) {
        var key = String(sPeriodKey || "");
        switch (sGranularity) {
            case "D":
                if (start && today && daysBetween(start, today) === 0) { return "Today"; }
                return start ? WEEKDAYS_SHORT[weekdayIndex(start)].substring(0, 2) + " " + start.getDate() : key;
            case "W": return "W" + key.substring(4);
            case "M": return start ? MONTHS[start.getMonth()] + " " + String(start.getFullYear()).substring(2)
                : MONTHS[+key.substring(4, 6) - 1] + " " + key.substring(2, 4);
            case "Q": return "Q" + key.substring(4) + " " + key.substring(2, 4);
            default: return key.substring(0, 4);
        }
    }

    /* Right axis of the trend: floor(min(rate, target) − 2) to 100. */
    function rateAxisMin(aRates, target) {
        var a = aRates.filter(function (r) { return r !== null && r !== undefined; });
        var lo = Math.min.apply(null, a.concat([target]));
        return Math.max(Math.floor(lo - 2), 0);
    }

    /* ---------- section 7: calendar ---------- */

    /* 12 weeks: Monday 11 weeks before the period-end week to the Sunday of the period-end week. */
    function calendarWindow(periodEnd) {
        var mon = mondayOf(startOfDay(periodEnd));
        return { start: addDays(mon, -77), end: addDays(mon, 6) };
    }

    /* Colour band of a day rate (the first band starts at the target from the data). */
    function calendarBand(r, completed, target) {
        if (!completed || r === null) { return "none"; }
        var rr = round(r, 1);
        if (rr >= target) { return "b1"; }
        if (rr >= GOOD_RUN_RATE) { return "b2"; }
        if (rr >= 94) { return "b3"; }
        return "b4";
    }

    /*
     * Builds the 84 cells (12 weeks × 7 days, column-major), the month labels and the version markers.
     * aDayRows: [{ PeriodStartDate, SuccessfulSyncs, FailedSyncs, NumberOfSyncs? }], aVersions: [{ MobileApplication, FirstSyncDate }].
     */
    function buildCalendar(aDayRows, oWindow, today, target, aVersions) {
        var byDay = {};
        (aDayRows || []).forEach(function (r) {
            var k = String(r.PeriodStartDate || r.SyncDate).substring(0, 10);
            var t = byDay[k] || (byDay[k] = { S: 0, F: 0, N: 0 });
            t.S += num(r.SuccessfulSyncs); t.F += num(r.FailedSyncs); t.N += num(r.NumberOfSyncs);
        });
        var cells = [], weeks = [];
        for (var w = 0; w < 12; w++) {
            var col = [];
            for (var i = 0; i < 7; i++) {
                var day = addDays(oWindow.start, w * 7 + i);
                var k = isoDate(day);
                var t = byDay[k] || { S: 0, F: 0, N: 0 };
                var r = rate(t.S, t.F);
                var future = day > today;
                var cell = {
                    date: day, iso: k, week: w, weekday: i,
                    successful: t.S, failed: t.F, completed: t.S + t.F, syncs: t.N || t.S + t.F,
                    rate: r,
                    band: future ? "future" : calendarBand(r, t.S + t.F, target),
                    future: future
                };
                cells.push(cell);
                col.push(cell);
            }
            weeks.push(col);
        }
        /* month label above the first column that contains the 1st of a month (or the first column) */
        var months = weeks.map(function (col, wi) {
            var first = col.filter(function (c) { return c.date.getDate() === 1; })[0];
            if (wi === 0) { return MONTHS[col[0].date.getMonth()]; }
            return first ? MONTHS[first.date.getMonth()] : "";
        });
        /* version markers: versions first synced inside the window; newest per week shown, others in the tooltip */
        var markers = [];
        (aVersions || []).forEach(function (v) {
            var fd = parseDate(v.FirstSyncDate);
            if (!fd || fd < oWindow.start || fd > oWindow.end) { return; }
            var wi = Math.floor(daysBetween(oWindow.start, fd) / 7);
            markers.push({ week: wi, date: fd, app: v.MobileApplication, version: versionLabel(v.MobileApplication) });
        });
        var byWeek = {};
        markers.forEach(function (m) {
            (byWeek[m.week] = byWeek[m.week] || []).push(m);
        });
        var weekMarkers = Object.keys(byWeek).map(function (wk) {
            var a = byWeek[wk].sort(function (x, y) { return compareVersions(y.app, x.app); });
            return { week: +wk, shown: a[0], others: a.slice(1) };
        }).sort(function (x, y) { return x.week - y.week; });
        return { cells: cells, weeks: weeks, months: months, markers: weekMarkers, allMarkers: markers };
    }

    /* Four facts of the calendar card. aWeekRows: weekly rows inside the window. */
    function calendarFacts(aCells, today, target, aWeekRows, aMarkers) {
        var work = aCells.filter(function (c) { return !c.future && c.date <= today && isWorkingDay(c.date) && c.completed > 0; });
        var below = work.filter(function (c) { return round(c.rate, 1) < target; }).length;

        var worst = null;
        work.forEach(function (c) {
            if (c.completed >= 50 && (!worst || c.rate < worst.rate)) { worst = c; }
        });
        var worstRollout = null;
        if (worst) {
            (aMarkers || []).forEach(function (m) {
                var diff = daysBetween(m.date, worst.date);
                if (diff >= 0 && diff <= 5 && (!worstRollout || diff < worstRollout.days)) {
                    worstRollout = { days: diff, version: m.version };
                }
            });
        }

        var best = null;
        (aWeekRows || []).forEach(function (w) {
            var r = rate(w.SuccessfulSyncs, w.FailedSyncs);
            if (r !== null && (!best || r > best.rate)) {
                var s = parseDate(w.PeriodStartDate);
                best = { rate: r, start: s, end: s ? addDays(s, 4) : null };
            }
        });

        /* consecutive working days ≥ 96 % ending at the last working day with data */
        var run = 0;
        for (var i = work.length - 1; i >= 0; i--) {
            if (round(work[i].rate, 1) >= GOOD_RUN_RATE) { run++; } else { break; }
        }
        return {
            belowTarget: below, workingDaysWithData: work.length,
            worst: worst ? { date: worst.date, rate: worst.rate } : null,
            worstRollout: worstRollout,
            bestWeek: best,
            run: run
        };
    }

    /* ---------- section 8: hour heatmap ---------- */

    function volumeBand(v) {
        if (v < 1) { return "v0"; }
        if (v < 10) { return "v1"; }
        if (v < 30) { return "v2"; }
        if (v < 60) { return "v3"; }
        return "v4";
    }

    function failureBand(completed, pct) {
        if (completed < 3) { return "f0"; }
        if (pct < 3) { return "f1"; }
        if (pct < 5) { return "f2"; }
        if (pct < 8) { return "f3"; }
        return "f4";
    }

    /*
     * 7 × 24 matrix (rows Mon–Sun, columns 00–23); missing combinations are 0.
     * WeekDay is expected as 1 = Monday … 7 = Sunday (iMondayIs lets the caller shift other numbering schemes).
     */
    function hourMatrix(aRows, iWeeks, iMondayIs) {
        var base = iMondayIs === undefined ? 1 : iMondayIs;
        var m = [];
        for (var wd = 0; wd < 7; wd++) {
            var row = [];
            for (var h = 0; h < 24; h++) { row.push({ weekday: wd, hour: h, syncs: 0, failed: 0, completed: 0 }); }
            m.push(row);
        }
        (aRows || []).forEach(function (r) {
            var wdIdx = ((num(r.WeekDay) - base) % 7 + 7) % 7;
            var hr = parseInt(r.SyncStartHour, 10);
            if (isNaN(hr) || hr < 0 || hr > 23) { return; }
            var c = m[wdIdx][hr];
            c.syncs += num(r.NumberOfSyncs); c.failed += num(r.FailedSyncs); c.completed += num(r.CompletedSyncs);
        });
        var weeks = iWeeks || 4;
        m.forEach(function (row) {
            row.forEach(function (c) {
                c.avg = c.syncs / weeks;
                c.failPct = c.completed ? c.failed / c.completed * 100 : null;
                c.volumeBand = volumeBand(c.avg);
                c.failureBand = failureBand(c.completed, c.failPct || 0);
            });
        });
        return m;
    }

    /* The two adjacent hours of one weekday with the highest failure share (both with completed ≥ 3). */
    function hourFinding(aMatrix) {
        var best = null;
        aMatrix.forEach(function (row, wd) {
            for (var h = 0; h < 23; h++) {
                var a = row[h], b = row[h + 1];
                if (a.completed >= 3 && b.completed >= 3) {
                    var pct = (a.failed + b.failed) / (a.completed + b.completed) * 100;
                    if (!best || pct > best.pct) { best = { weekday: wd, hour: h, pct: pct }; }
                }
            }
        });
        if (best) { best.weekdayName = WEEKDAYS_LONG[best.weekday]; }
        return best;
    }

    /* ---------- section 9: technicians ---------- */

    /*
     * Merges the three technician requests (rows, last successful sync, daily counts) by MobileUserInternal.
     * Returns one plain object per technician with rate, health and the sparkline points.
     */
    function mergeTechnicians(aRows, aLast, aDaily, target) {
        var mLast = {}, mDaily = {};
        (aLast || []).forEach(function (r) { mLast[r.MobileUserInternal] = parseTimestamp(r.LastSuccessfulSyncDateTime); });
        (aDaily || []).forEach(function (r) {
            (mDaily[r.MobileUserInternal] = mDaily[r.MobileUserInternal] || []).push(r);
        });
        /* one row per technician (a technician belongs to one application; several rows are summed defensively) */
        var mTech = {}, aOrder = [];
        (aRows || []).forEach(function (r) {
            var id = r.MobileUserInternal;
            var t = mTech[id];
            if (!t) {
                t = mTech[id] = { id: id, user: r.MobileUser, name: r.TechnicianName || r.MobileUser, app: r.MobileApplication,
                    syncs: 0, successful: 0, failed: 0, open: 0, initial: 0, activeDays: 0 };
                aOrder.push(id);
            }
            t.syncs += num(r.NumberOfSyncs); t.successful += num(r.SuccessfulSyncs); t.failed += num(r.FailedSyncs);
            t.open += num(r.OpenSyncs); t.initial += num(r.InitialSyncs); t.activeDays = Math.max(t.activeDays, num(r.ActiveDays));
        });
        return aOrder.map(function (id) {
            var t = mTech[id];
            t.rate = rate(t.successful, t.failed);
            t.health = health(t.rate, target);
            t.lastSuccessful = mLast[id] || null;
            t.version = versionLabel(t.app);
            t.spark = (mDaily[id] || []).map(function (r) {
                return { date: parseDate(r.SyncDate), rate: rate(r.SuccessfulSyncs, r.FailedSyncs) };
            }).filter(function (p) { return p.date && p.rate !== null; })
                .sort(function (a, b) { return a.date - b.date; });
            return t;
        });
    }

    /* Default sort of list 9: failed syncs descending, then rate ascending (no rate last). */
    function compareTechnicians(a, b) {
        if (b.failed !== a.failed) { return b.failed - a.failed; }
        var ra = a.rate === null ? Infinity : a.rate, rb = b.rate === null ? Infinity : b.rate;
        return ra - rb;
    }

    function segmentFilter(sSegment, target) {
        switch (sSegment) {
            case "failures": return function (t) { return t.failed > 0; };
            case "below": return function (t) { return t.rate !== null && round(t.rate, 1) < target; };
            case "open": return function (t) { return t.open > 0; };
            default: return function () { return true; };
        }
    }

    function segmentCounts(aTechs, target) {
        return {
            all: aTechs.length,
            failures: aTechs.filter(segmentFilter("failures", target)).length,
            below: aTechs.filter(segmentFilter("below", target)).length,
            open: aTechs.filter(segmentFilter("open", target)).length
        };
    }

    /* ---------- section 2: insights ---------- */

    /*
     * Evaluates the four insight rules in order and returns at most maxCards cards
     * ({ id, kind: "warning"|"info", data }), texts are built by the caller (i18n).
     *
     * o = {
     *   periodRate, target, syncTypeAll,
     *   dayRows: [{ date, successful, failed }],            // section 4 day rows
     *   dipVersions: [{ MobileApplication, FailedSyncs }],   // rule 1 request (for the dip day) or null
     *   technicians: [...],                                  // list 9 data
     *   activeTechnicians,                                   // section 3
     *   initialDelta: result of initialDelta(),              // section 6
     *   initialPeak: { date, syncs } | null,                 // rule 3 request
     *   versions: [{ MobileApplication, SuccessfulSyncs, FailedSyncs, Technicians }] // rule 4 request
     * }
     */
    function insights(o, oRules) {
        var R = oRules || INSIGHT_RULES;
        var cards = [];

        /* rule 1: dip day */
        var dip = findDipDay(o.dayRows, o.periodRate, R);
        if (dip) {
            var card1 = { id: "dip", kind: "warning", data: { date: dip.date, rate: dip.rate, gap: o.periodRate - dip.rate } };
            var vs = dipVersionShare(o.dipVersions);
            if (vs && vs.share >= R.dipVersionMinSharePct) { card1.data.version = vs.version; card1.data.share = vs.share; }
            cards.push(card1);
        }

        /* rule 2: top technicians cause a large share of failures */
        if (o.technicians) {
            var withF = o.technicians.filter(function (t) { return t.failed > 0; })
                .sort(function (a, b) { return b.failed - a.failed; });
            var totalF = withF.reduce(function (s, t) { return s + t.failed; }, 0);
            var n = Math.min(R.topTechnicians, withF.length);
            var topF = withF.slice(0, n).reduce(function (s, t) { return s + t.failed; }, 0);
            var x = share(topF, totalF);
            if (n > 0 && x !== null && x >= R.topTechniciansSharePct) {
                cards.push({ id: "topTechnicians", kind: "info",
                    data: { n: n, share: x, techShare: share(n, o.activeTechnicians) } });
            }
        }

        /* rule 3: initial syncs fail more often (only with Sync Type = All) */
        var id = o.initialDelta;
        if (o.syncTypeAll && id && id.initial.rate !== null && id.delta.rate !== null &&
            id.delta.rate - id.initial.rate >= R.initialGapPp) {
            cards.push({ id: "initial", kind: "warning", data: {
                rate: id.initial.rate, syncs: id.initial.syncs, share: id.initial.shareSyncs,
                failed: id.initial.failed, deltaRate: id.delta.rate,
                peak: o.initialPeak || null
            } });
        }

        /* rule 4: outdated version with a clearly lower rate */
        var v = outdatedVersion(o.versions, R);
        if (v) { cards.push({ id: "version", kind: "info", data: v }); }

        return cards.slice(0, R.maxCards);
    }

    /* Lowest working-day rate (≥ minCompleted) that is at least dipMinGapPp below the period rate. */
    function findDipDay(aDayRows, periodRate, oRules) {
        var R = oRules || INSIGHT_RULES;
        if (periodRate === null || periodRate === undefined) { return null; }
        var worst = null;
        (aDayRows || []).forEach(function (r) {
            if (!r.date || !isWorkingDay(r.date)) { return; }
            var c = num(r.successful) + num(r.failed);
            if (c < R.dipMinCompleted) { return; }
            var dr = rate(r.successful, r.failed);
            if (!worst || dr < worst.rate) { worst = { date: r.date, rate: dr }; }
        });
        return worst && periodRate - worst.rate >= R.dipMinGapPp ? worst : null;
    }

    function dipVersionShare(aRows) {
        if (!aRows || !aRows.length) { return null; }
        var total = 0, top = null;
        aRows.forEach(function (r) {
            var f = num(r.FailedSyncs);
            total += f;
            if (!top || f > num(top.FailedSyncs)) { top = r; }
        });
        return total ? { version: versionLabel(top.MobileApplication), share: num(top.FailedSyncs) / total * 100 } : null;
    }

    function outdatedVersion(aRows, oRules) {
        var R = oRules || INSIGHT_RULES;
        var a = (aRows || []).filter(function (r) { return r.MobileApplication; });
        if (a.length < 2) { return null; }
        a.sort(function (x, y) { return compareVersions(y.MobileApplication, x.MobileApplication); });
        var newest = a[0];
        var newestRate = rate(newest.SuccessfulSyncs, newest.FailedSyncs);
        if (newestRate === null) { return null; }
        var worst = null;
        a.slice(1).forEach(function (r) {
            var rr = rate(r.SuccessfulSyncs, r.FailedSyncs);
            if (rr !== null && newestRate - rr >= R.versionGapPp && (!worst || rr < worst.rate)) {
                worst = { version: versionLabel(r.MobileApplication), rate: rr, technicians: num(r.Technicians),
                    diff: newestRate - rr, newest: versionLabel(newest.MobileApplication) };
            }
        });
        return worst;
    }

    /* ---------- technician drill-down (sections 10–12) ---------- */

    /* Key that identifies the filter set a list 9 data set was loaded for (shared with the drill-down). */
    function filterKey(from, to, aApps, sType) {
        return [isoDate(from), isoDate(to), (aApps || []).join(","), sType || "A"].join("|");
    }

    /*
     * Tips row of the drill-down. o = { activeDays, failedDays, failed, initial, teamMedian, periodDays,
     * failedByDay: [{ date: Date, failed }] }. Returns [{ id: "pattern"|"peak"|"initial", kind, data }]:
     *   pattern (warning): failed days ÷ active days ≥ 0.5
     *   peak (warning, instead of pattern): ratio < 0.5 and one day holds ≥ 50 % of the failures
     *   initial (info): InitialSyncs ≥ 3 and > 2 × team median
     */
    function techTips(o) {
        var tips = [];
        var ad = num(o.activeDays), fd = num(o.failedDays), failed = num(o.failed);
        if (ad > 0 && fd > 0 && fd / ad >= 0.5) {
            tips.push({ id: "pattern", kind: "warning", data: {} });
        } else if (ad > 0 && fd > 0 && failed > 0) {
            var top = null;
            (o.failedByDay || []).forEach(function (r) { if (!top || num(r.failed) > num(top.failed)) { top = r; } });
            if (top && num(top.failed) / failed >= 0.5) {
                tips.push({ id: "peak", kind: "warning", data: { date: top.date, n: num(top.failed), total: failed } });
            }
        }
        if (num(o.initial) >= 3 && num(o.initial) > 2 * num(o.teamMedian)) {
            tips.push({ id: "initial", kind: "info", data: { n: num(o.initial), days: num(o.periodDays) } });
        }
        return tips;
    }

    /*
     * Timeline finding: days on which every sync before 09:00 failed and there were at least 2 such syncs.
     * sessions = [{ date: Date, minutes (since midnight), status: "S"|"F"|"R"|"O" }]. Returns sorted Dates.
     */
    function earlyFailureDays(aSessions) {
        var m = {};
        (aSessions || []).forEach(function (s) {
            if (s.minutes < 540) {
                var k = isoDate(s.date);
                var e = m[k] = m[k] || { date: s.date, n: 0, failed: 0 };
                e.n++;
                if (s.status === "F") { e.failed++; }
            }
        });
        return Object.keys(m).filter(function (k) { return m[k].n >= 2 && m[k].n === m[k].failed; })
            .sort().map(function (k) { return m[k].date; });
    }

    /* Minutes since midnight of an Edm.TimeOfDay string ("07:42:11"), null when empty. */
    function timeMinutes(sTime) {
        if (!sTime) { return null; }
        var p = String(sTime).split(":");
        return +p[0] * 60 + (+p[1] || 0);
    }

    /* "07:42" of an Edm.TimeOfDay string, "–" when empty. */
    function timeHHmm(sTime) { return sTime ? String(sTime).substring(0, 5) : "–"; }

    /* Initials of a name: first letters of the first and the last word. */
    function initials(sName) {
        var a = String(sName || "").trim().split(/\s+/).filter(Boolean);
        if (!a.length) { return "?"; }
        return (a[0].charAt(0) + (a.length > 1 ? a[a.length - 1].charAt(0) : "")).toUpperCase();
    }

    /* "Newest" application of a list of names = highest version number. */
    function newestVersion(aApps) {
        var n = null;
        (aApps || []).forEach(function (a) { if (a && (n === null || compareVersions(a, n) > 0)) { n = a; } });
        return n;
    }

    return {
        filterKey: filterKey,
        techTips: techTips,
        earlyFailureDays: earlyFailureDays,
        timeMinutes: timeMinutes,
        timeHHmm: timeHHmm,
        initials: initials,
        newestVersion: newestVersion,
        INSIGHT_RULES: INSIGHT_RULES,
        WARNING_BAND_PP: WARNING_BAND_PP,
        CRITICAL_RATE: CRITICAL_RATE,
        GOOD_RUN_RATE: GOOD_RUN_RATE,
        WEEKDAYS_SHORT: WEEKDAYS_SHORT,
        WEEKDAYS_LONG: WEEKDAYS_LONG,
        MONTHS: MONTHS,
        num: num,
        round: round,
        rate: rate,
        share: share,
        gapToTarget: gapToTarget,
        criticality: criticality,
        health: health,
        median: median,
        sumRows: sumRows,
        keyFigures: keyFigures,
        delta: delta,
        relDelta: relDelta,
        outcomes: outcomes,
        initialDelta: initialDelta,
        donutArcs: donutArcs,
        addDays: addDays,
        startOfDay: startOfDay,
        daysBetween: daysBetween,
        mondayOf: mondayOf,
        weekdayIndex: weekdayIndex,
        isWorkingDay: isWorkingDay,
        isoDate: isoDate,
        parseDate: parseDate,
        parseTimestamp: parseTimestamp,
        fmtDay: fmtDay,
        fmtDayMonth: fmtDayMonth,
        versionLabel: versionLabel,
        compareVersions: compareVersions,
        defaultGranularity: defaultGranularity,
        dayGranularityAvailable: dayGranularityAvailable,
        trendLabel: trendLabel,
        rateAxisMin: rateAxisMin,
        calendarWindow: calendarWindow,
        calendarBand: calendarBand,
        buildCalendar: buildCalendar,
        calendarFacts: calendarFacts,
        hourMatrix: hourMatrix,
        hourFinding: hourFinding,
        mergeTechnicians: mergeTechnicians,
        compareTechnicians: compareTechnicians,
        segmentFilter: segmentFilter,
        segmentCounts: segmentCounts,
        insights: insights,
        findDipDay: findDipDay
    };
});
