const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

// Run the actual embedded logic so the downloadable file and tests cannot drift apart.
const html = readFileSync(join(__dirname, "..", "index.html"), "utf8");
const source = html.match(/<script id="time-core">([\s\S]*?)<\/script>/)[1];
const app = runInNewContext(
  source +
    `
  ({ defaults, time, fmt, validSchedule, dailyValues, planTimeOff, planTotals,
     weeklyTotals, manualEpoch, utcFromResponse, azDate, dateKey, shiftState, shiftTime })
`,
);
const day = app.defaults;
const night = { ...day, normalStart: "22:00", normalEnd: "06:30" };
const at = (date, time, schedule = day) =>
  app.shiftState(app.azDate(app.manualEpoch(date, time)), schedule);

test("a normal day subtracts lunch but keeps paid breaks", () => {
  const v = app.dailyValues("12:30", "21:00", "auto", day);
  assert.deepEqual([v.gross, v.lunch, v.worked, v.pto], [510, 45, 465, 0]);
});

test("automatic lunch begins at 285 minutes, inclusively", () => {
  assert.equal(app.dailyValues("12:30", "17:14", "auto", day).lunch, 0);
  assert.equal(app.dailyValues("12:30", "17:15", "auto", day).lunch, 45);
});

test("an 8 PM departure accounts for an explicit lunch choice", () => {
  assert.equal(app.dailyValues("12:30", "20:00", "auto", day).pto, 1);
  assert.equal(app.dailyValues("12:30", "20:00", "no", day).pto, 0.25);
});

test("missing times and an impossible lunch give actionable errors", () => {
  assert.throws(() => app.dailyValues("", "19:00", "auto", day), /both times/);
  assert.throws(() => app.dailyValues("12:30", "12:50", "yes", day), /Lunch exceeds/);
});

test("zero time worked means a full day of PTO, extra time never gives negative PTO", () => {
  assert.equal(app.dailyValues("12:30", "12:30", "auto", day).pto, 7.75);
  assert.equal(app.dailyValues("10:00", "21:00", "auto", day).pto, 0);
});

test("the sample 1.75-hour plan gives two equivalent clock times", () => {
  const plan = app.planTimeOff(day, 7, true);
  assert.equal(plan.hoursOff, 1.75);
  assert.equal(plan.workMinutes, 360);
  assert.equal(app.shiftTime(plan.leave), "7:15 PM");
  assert.equal(app.shiftTime(plan.arrive), "2:15 PM");
  assert.equal(app.shiftTime(app.planTimeOff(day, 7, false).leave), "6:30 PM");
});

test("all slider positions reproduce the requested PTO in both directions", () => {
  for (const s of [day, night]) {
    for (const includeLunch of [false, true]) {
      for (let stop = 0; stop <= Math.ceil(s.paid * 4); stop++) {
        const plan = app.planTimeOff(s, stop, includeLunch);
        const lunch = plan.lunch ? "yes" : "no";
        assert.ok(plan.fits);
        assert.equal(app.dailyValues(s.normalStart, app.time(plan.leave), lunch, s).pto, plan.hoursOff);
        assert.equal(app.dailyValues(app.time(plan.arrive), s.normalEnd, lunch, s).pto, plan.hoursOff);
      }
    }
  }
});

test("last slider stop covers an exact non-quarter-hour day without lunch", () => {
  const plan = app.planTimeOff({ ...day, paid: 7.6 }, 31, true);
  assert.equal(plan.fullDay, true);
  assert.equal(plan.hoursOff, 7.6);
  assert.equal(plan.lunch, 0);
  assert.equal(plan.workMinutes, 0);
});

test("settings reject invalid times or more hours than fit into a shift", () => {
  assert.ok(app.validSchedule(night));
  assert.ok(app.validSchedule(day));
  for (const change of [
    { normalStart: "24:00" },
    { paid: 9 },
    { lunch: -5 },
    { paid: 0 },
    { normalEnd: "12:30" },
    { lunch: 46 },
  ]) {
    assert.equal(app.validSchedule({ ...day, ...change }), false);
  }
});

test("planner balances are exact to hundredths of an hour", () => {
  assert.equal(app.planTotals(1, 0.2, 0.3, 0.1).remaining, 0);
  const plan = app.planTotals(2, 1.75, 15, day.paid);
  assert.equal(plan.hours, 17.25);
  assert.equal(plan.remaining, -2.25);
});

test("weekly totals allow a partial week or all five days off", () => {
  const full = app.weeklyTotals(Array(5).fill(day.paid), day.paid);
  assert.equal(full.hours, 38.75);
  assert.equal(full.remaining, 0);
  assert.equal(app.weeklyTotals([1.75, 0, 0, 0, 7.75], day.paid).remaining, 29.25);
});

test("manual Arizona calibration handles midnight and rejects invalid dates", () => {
  assert.equal(app.manualEpoch("2026-12-31", "23:55:12"), Date.UTC(2027, 0, 1, 6, 55, 12));
  assert.equal(app.manualEpoch("2026-07-04", "00:00"), Date.UTC(2026, 6, 4, 7));
  assert.ok(Number.isNaN(app.manualEpoch("2026-02-29", "01:00")));
  assert.ok(Number.isNaN(app.manualEpoch("2026-02-28", "24:00")));
});

test("internet time must contain a complete UTC calendar response", () => {
  const sample = {
    timeZone: "Etc/UTC",
    year: 2026,
    month: 2,
    day: 14,
    hour: 9,
    minute: 15,
    seconds: 6,
    milliSeconds: 543,
  };
  assert.equal(app.utcFromResponse(sample), Date.UTC(2026, 1, 14, 9, 15, 6, 543));
  assert.throws(() => app.utcFromResponse({ ...sample, day: 30 }), /Invalid UTC date/);
  assert.throws(() => app.utcFromResponse({ ...sample, seconds: null }), /Incomplete/);
  assert.throws(() => app.utcFromResponse({ ...sample, timeZone: "MST" }), /Expected a UTC/);
});

test("a workday includes the start but excludes the end of the shift", () => {
  assert.equal(at("2026-12-15", "12:29").status, "Before shift");
  assert.equal(at("2026-12-15", "12:30").status, "On shift");
  assert.equal(at("2026-12-15", "16:45").progress, 0.5);
  assert.equal(at("2026-12-15", "21:00").status, "Shift complete");
});

test("a Friday shift can continue into Saturday and resumes on Monday", () => {
  const afterMidnight = at("2026-12-19", "02:15", night);
  assert.equal(afterMidnight.status, "On shift");
  assert.equal(afterMidnight.progress, 0.5);
  assert.equal(app.dateKey(afterMidnight.next.start), "2026-12-21");
  assert.equal(at("2026-12-19", "06:30", night).status, "Day off");
  assert.equal(app.shiftTime(app.planTimeOff(night, 7, true).leave), "4:45 AM (+1 day)");
});

test("weekend countdown skips Saturday and Sunday starts", () => {
  for (const date of ["2026-12-18", "2026-12-19", "2026-12-20"]) {
    assert.equal(app.dateKey(at(date, "22:00").next.start), "2026-12-21");
  }
});
