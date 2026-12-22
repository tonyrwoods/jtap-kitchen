// Holiday closure announcements.
// Each closure is announced for a lead window before the date, then the
// announcement disappears automatically once the closure day has passed.

const LEAD_DAYS = 30;

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

// 4th Thursday of November = Thanksgiving (US)
function thanksgivingOf(year) {
  const firstOfNov = new Date(year, 10, 1);
  const offset = (4 - firstOfNov.getDay() + 7) % 7; // 4 = Thursday
  return new Date(year, 10, 1 + offset + 21);
}

function closuresFor(year) {
  const thanksgiving = thanksgivingOf(year);
  const christmasEve = new Date(year, 11, 24);
  const christmas = new Date(year, 11, 25);
  const newYearsEve = new Date(year, 11, 31);
  const newYearsDay = new Date(year + 1, 0, 1);
  return [
    // Thanksgiving closes Thursday AND the Friday after it.
    {
      key: `thanksgiving-${year}`,
      holiday: "Thanksgiving",
      closed: thanksgiving,
      closedThrough: addDays(thanksgiving, 1),
      reopen: addDays(thanksgiving, 2),
    },
    // Christmas closes Christmas Eve AND Christmas Day.
    {
      key: `christmas-${year}`,
      holiday: "Christmas",
      closed: christmasEve,
      closedThrough: christmas,
      reopen: addDays(christmas, 1),
    },
    // New Year's closes New Year's Eve AND New Year's Day.
    {
      key: `newyears-${year}`,
      holiday: "New Year's",
      closed: newYearsEve,
      closedThrough: newYearsDay,
      reopen: addDays(newYearsDay, 1),
    },
  ];
}

const formatDate = (date) =>
  date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

/**
 * The holiday name when the given date is a full closure day (no reservations
 * bookable that day), otherwise null.
 */
export function getHolidayClosureForDate(date) {
  const d = startOfDay(date);
  const year = d.getFullYear();
  const match = [...closuresFor(year - 1), ...closuresFor(year), ...closuresFor(year + 1)].find((closure) => {
    const through = closure.closedThrough || closure.closed;
    return d >= startOfDay(closure.closed) && d <= startOfDay(through);
  });
  return match ? match.holiday : null;
}

/**
 * Returns the holiday closure that should be announced right now, or null.
 * The announcement starts LEAD_DAYS before the closure and stops the day after.
 */
export function getActiveHolidayClosure(now = new Date()) {
  const today = startOfDay(now);
  const year = today.getFullYear();
  const closures = [...closuresFor(year - 1), ...closuresFor(year), ...closuresFor(year + 1)];

  const active = closures.find((closure) => {
    const opensAnnouncement = addDays(closure.closed, -LEAD_DAYS);
    const closesAnnouncement = startOfDay(closure.reopen); // gone once the closure day ends
    return today >= opensAnnouncement && today < closesAnnouncement;
  });

  if (!active) return null;

  const closedLabel = active.closedThrough
    ? `${formatDate(active.closed)} & ${formatDate(active.closedThrough)}`
    : formatDate(active.closed);

  return {
    key: active.key,
    headline: `JTAP Kitchen Closed for ${active.holiday} — ${closedLabel}`,
    detail: `Regular hours resume ${formatDate(active.reopen)}`,
  };
}