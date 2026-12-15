# Work Time Tool

I built this shift dashboard to answer two everyday questions. If I take a certain amount of paid time off, when can I leave? If I already know when I left, how much PTO should I enter?

**Louis Murphy** · JavaScript, HTML and CSS · One file · No build step

[View the app source](index.html) · [Mobile view](docs/mobile.png) · [Daily calculator](docs/daily-calculator.png) · [Weekly planner](docs/pto-planner.png) · [Tests](tests/work-time.test.cjs)

![Work Time Command Center with the Arizona shift clock and a slider set to 1.75 hours of PTO](docs/shift-dashboard.png)

## Try it in a minute

Open [index.html](index.html) on GitHub, select **Download raw file**, then open the saved file in a browser. The calculator runs directly from that file.

1. Leave the slider at **1.75 hours** and keep the 45-minute lunch checked. For the sample 12:30 PM–9:00 PM shift, you can leave at **7:15 PM** or arrive at **2:15 PM**.
2. Select **Use departure**. The [daily calculator](docs/daily-calculator.png) shows 6 hours 45 minutes on the clock. After lunch, that leaves 6 paid hours against a 7.75-hour target.
3. Open **PTO planner**. Two full days plus 1.75 hours use **17.25 hours**. A 36-hour balance leaves **18.75 hours**.

The converter also turns hours and minutes into a decimal value you can copy into a time entry.

## Engineering decisions

- **Hybrid clock.** The dashboard shows Tucson and Phoenix time even when the device uses another time zone. It starts with device time, checks UTC through TimeAPI.io, and tracks elapsed time between checks. If the connection drops, the clock keeps running. **Set time** allows manual calibration.
- **Shift math.** Calculations use minutes for shift times and hundredths of an hour for balances. The slider moves in 15-minute steps and includes the exact full-day amount. A Friday night shift can run into Saturday.
- **Local storage.** The browser saves schedule settings and the planner draft, including the optional balance, when storage is available. The clock requests UTC time without sending shift or PTO data. All calculators work offline.

The sample automatic lunch rule deducts lunch at 4 hours 45 minutes on the clock. Paid breaks stay included. Select a different lunch option when needed and check estimates against your workplace policy.

## Verification

Run the [16 automated tests](tests/work-time.test.cjs) from the repository root with Node.js 24. No package installation is required.

```sh
node --test
```

The tests run the calculation code embedded in the app. They cover both slider directions, lunch boundaries, overnight schedules, weekend transitions, balance rounding, and clock calibration.
