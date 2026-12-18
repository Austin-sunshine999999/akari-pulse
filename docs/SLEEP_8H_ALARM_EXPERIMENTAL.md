# Sleep 8H alarm (experimental)

This branch adds an experimental watch-side sleep alarm controller for vivo WATCH GT / WA2456C.

## Intended flow

1. The user opens Akari Pulse and taps **start sleep detection**.
2. The watch subscribes to `SLEEP_STATUS`.
3. On the first callback whose value is `1` (sleeping), the controller schedules a real-elapsed-time job for eight hours later.
4. The app callback requests watch vibration.
5. While ringing, the user can snooze for ten minutes or stop the alarm.

## Important limitations

- This is an experimental integration, not a verified production alarm.
- The WA2456C evidence currently establishes that `SLEEP_STATUS` can be read as a recent sample; it does not establish that a subscription continues to deliver callbacks for an entire night while the app is backgrounded.
- The platform's background-residency rules must be verified on the target firmware. A scheduled job's elapsed-time clock continuing during sleep does not by itself prove that the app callback will run or that vibration will be delivered while the app is suspended.
- Persistence currently writes the controller state, but automatic restoration/re-registration after process death or reboot is not implemented yet.
- The scheduler callback signature, returned job identifier, and vibrator behavior must be confirmed on-device against the installed BlueOS runtime. Treat the implementation as a test harness until then.
- Do not rely on this build as the only alarm clock for an important wake-up.

## Device test plan

1. Build and install on WA2456C.
2. Open the app and tap **start sleep detection**. Confirm the UI shows monitoring.
3. Confirm the diagnostics show a real `SLEEP_STATUS` callback with value `1` after sleep is detected.
4. For safe testing, temporarily change `EIGHT_HOURS_MS` to a short interval (e.g. 60 seconds), rebuild, and verify the schedule callback and vibration while the screen is off.
5. Repeat with the app backgrounded and then with the watch in its normal sleep/power-saving state.
6. Verify snooze only while ringing, stop behavior, and app/process restart behavior.
7. Restore the eight-hour constant before normal use.

## Current controls

- Start sleep detection
- Snooze 10 minutes (only while ringing)
- Stop alarm and unsubscribe from sleep detection

## API assumptions requiring target-device confirmation

- `health.subscribeSample({ dataType, callback, fail })`
- `schedule.scheduleJob({ type: 2, timeout, triggerMethod, params, success, fail })`
- `vibrator.start({ priority, duration, interval, count, success, fail })`

The controller intentionally logs raw stage events so device testing can establish what actually works.
