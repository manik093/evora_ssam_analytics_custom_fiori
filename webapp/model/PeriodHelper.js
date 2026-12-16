sap.ui.define([], function () {
  "use strict";
  /* PeriodHelper – pure date logic for the SSAM Analytics filter bar.
     All dates are LOCAL calendar dates (Date objects at 00:00 local time).
     Never use toISOString() for these dates: it converts to UTC and can shift the day. */

  const PERIOD_TYPES = ["TODAY", "THIS_WEEK", "THIS_MONTH", "THIS_QUARTER", "THIS_YEAR", "CUSTOM"];
  const COMPARE_MODES = ["PREVIOUS", "LAST_YEAR", "NONE"];

  function d(y, m, day) { return new Date(y, m, day); }                 // m is 0-based
  function startOfDay(x) { return d(x.getFullYear(), x.getMonth(), x.getDate()); }
  function addDays(x, n) { return d(x.getFullYear(), x.getMonth(), x.getDate() + n); }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function daysBetween(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / 86400000); } // b - a
  function minDate(a, b) { return a < b ? a : b; }

  /* Same calendar date shifted by n months; day clamped to month length (31 Mar - 1 month = 28/29 Feb). */
  function addMonthsClamped(x, n) {
    const y = x.getFullYear(), m = x.getMonth() + n;
    const ty = y + Math.floor(m / 12), tm = ((m % 12) + 12) % 12;
    return d(ty, tm, Math.min(x.getDate(), daysInMonth(ty, tm)));
  }

  /* Start of the calendar period that contains 'today'. Week starts on Monday. */
  function periodStart(type, today) {
    const y = today.getFullYear(), m = today.getMonth();
    switch (type) {
      case "TODAY":        return startOfDay(today);
      case "THIS_WEEK":    return addDays(today, -((today.getDay() + 6) % 7));   // Monday
      case "THIS_MONTH":   return d(y, m, 1);
      case "THIS_QUARTER": return d(y, m - (m % 3), 1);
      case "THIS_YEAR":    return d(y, 0, 1);
      default: throw new Error("No fixed start for " + type);
    }
  }

  /* Main period. Fixed options run from the period start up to today (period to date).
     CUSTOM uses the user's range, capped at today. */
  function getPeriod(type, today, custom) {
    today = startOfDay(today);
    if (type === "CUSTOM") {
      if (!custom || !custom.start || !custom.end) return null;
      const start = startOfDay(custom.start), end = minDate(startOfDay(custom.end), today);
      return start <= end ? { start, end } : null;
    }
    return { start: periodStart(type, today), end: today };
  }

  /* Comparison period for the main period.
     PREVIOUS  – fixed options: same elapsed part of the previous day/week/month/quarter/year
                 (clamped to the length of that previous period);
                 CUSTOM: the same number of days directly before the start date.
     LAST_YEAR – same dates one year earlier (29 Feb -> 28 Feb);
                 THIS_WEEK: 52 weeks earlier, so weekdays line up (Mon-Wed vs Mon-Wed).
     NONE      – null. */
  function getComparison(type, period, mode) {
    if (!period || mode === "NONE") return null;
    const { start, end } = period;
    const len = daysBetween(start, end);             // 0 = one day

    if (mode === "LAST_YEAR") {
      if (type === "THIS_WEEK") return { start: addDays(start, -364), end: addDays(end, -364) };
      return { start: addMonthsClamped(start, -12), end: addMonthsClamped(end, -12) };
    }

    // PREVIOUS
    let prevStart, prevPeriodEnd;
    switch (type) {
      case "TODAY":         return { start: addDays(start, -1), end: addDays(end, -1) };
      case "THIS_WEEK":     return { start: addDays(start, -7), end: addDays(end, -7) };
      case "THIS_MONTH":    prevStart = addMonthsClamped(start, -1);  prevPeriodEnd = addDays(start, -1); break;
      case "THIS_QUARTER":  prevStart = addMonthsClamped(start, -3);  prevPeriodEnd = addDays(start, -1); break;
      case "THIS_YEAR":     prevStart = addMonthsClamped(start, -12); prevPeriodEnd = addDays(start, -1); break;
      case "CUSTOM":        return { start: addDays(start, -(len + 1)), end: addDays(start, -1) };
      default: return null;
    }
    // Current period already complete (today is its last day): compare with the full previous period.
    const months = type === "THIS_MONTH" ? 1 : type === "THIS_QUARTER" ? 3 : 12;
    const currentPeriodEnd = addDays(addMonthsClamped(start, months), -1);
    if (end >= currentPeriodEnd) return { start: prevStart, end: prevPeriodEnd };
    // Otherwise the same calendar day in the previous period, never past its last day.
    const sameDay = type === "THIS_YEAR" ? addMonthsClamped(end, -12)
                  : type === "THIS_MONTH" ? addMonthsClamped(end, -1)
                  : addMonthsClamped(end, -3);
    return { start: prevStart, end: minDate(sameDay, prevPeriodEnd) };
  }

  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function fmt(x) { return String(x.getDate()).padStart(2, "0") + " " + MONTHS[x.getMonth()] + " " + x.getFullYear(); }
  function fmtRange(r) { return !r ? "-- --- ---- – -- --- ----" : (daysBetween(r.start, r.end) === 0 ? fmt(r.start) : fmt(r.start) + " – " + fmt(r.end)); }
  /* Value for OData $filter (Edm.Date), built from local parts. */
  function toEdmDate(x) { return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); }

  return { PERIOD_TYPES, COMPARE_MODES, getPeriod, getComparison, fmtRange, toEdmDate, daysBetween };
});
