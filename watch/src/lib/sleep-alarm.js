import health from '@blueos.health.health'
import schedule from '@blueos.app.appmanager.schedule'
import vibrator from '@blueos.hardware.vibrator.vibrator'
import storage from '@blueos.storage.storage'

const STORAGE_KEY = 'akari.pulse.sleep_alarm.v1'
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000
const SNOOZE_MS = 10 * 60 * 1000
const SLEEP_STATUS = 'SLEEP_STATUS'

let observer = null
let subscribed = false
let alarmId = null
let vibrationId = null
let state = 'idle'
let targetAt = 0

function publish(message) {
  if (observer) observer(message)
}

function persist() {
  if (!storage || typeof storage.set !== 'function') return
  try {
    storage.set({
      key: STORAGE_KEY,
      value: { version: 1, state: state, targetAt: targetAt },
      success: function () {},
      fail: function (data, code) {
        publish({ type: 'error', stage: 'storage', code: code, message: String(data) })
      },
    })
  } catch (error) {
    publish({ type: 'error', stage: 'storage', message: String(error) })
  }
}

function scheduleAt(timestamp, label) {
  if (!schedule || typeof schedule.scheduleJob !== 'function') {
    publish({ type: 'error', stage: 'schedule', message: 'schedule.scheduleJob unavailable' })
    return false
  }
  const delay = Math.max(1000, timestamp - Date.now())
  try {
    const result = schedule.scheduleJob({
      type: 2,
      timeout: delay,
      triggerMethod: 'onSleepAlarmTrigger',
      params: { reason: label },
      success: function (data) {
        alarmId = data && data.id !== undefined ? data.id : alarmId
        state = label === 'snooze' ? 'snoozed' : 'armed'
        targetAt = timestamp
        persist()
        publish({ type: 'armed', targetAt: targetAt, reason: label, id: alarmId })
      },
      fail: function (data, code) {
        publish({ type: 'error', stage: 'schedule', code: code, message: String(data) })
      },
    })
    if (typeof result === 'number') alarmId = result
    return true
  } catch (error) {
    publish({ type: 'error', stage: 'schedule', message: String(error) })
    return false
  }
}

export function setObserver(callback) {
  observer = callback || null
}

export function startDetection() {
  if (subscribed) {
    publish({ type: 'status', state: 'monitoring' })
    return true
  }
  if (!health || typeof health.subscribeSample !== 'function' || !health.DATA_TYPES) {
    publish({ type: 'error', stage: 'health', message: 'health.subscribeSample unavailable' })
    return false
  }
  const type = health.DATA_TYPES[SLEEP_STATUS]
  if (type === undefined || type === null) {
    publish({ type: 'error', stage: 'health', message: 'SLEEP_STATUS unavailable' })
    return false
  }
  try {
    health.subscribeSample({
      dataType: type,
      callback: function (sample) {
        const value = sample && Number(sample.value)
        publish({ type: 'sleep_sample', value: value, timestamp: sample && sample.timeStamp })
        if (value === 1 && state !== 'armed' && state !== 'snoozed' && state !== 'ringing') {
          const next = Date.now() + EIGHT_HOURS_MS
          if (scheduleAt(next, 'sleep_8h')) {
            state = 'armed'
            targetAt = next
            persist()
          }
        } else if (value === 0 && state === 'monitoring') {
          publish({ type: 'status', state: 'awake' })
        }
      },
      fail: function (data, code) {
        subscribed = false
        publish({ type: 'error', stage: 'sleep_subscription', code: code, message: String(data) })
      },
    })
    subscribed = true
    state = 'monitoring'
    persist()
    publish({ type: 'status', state: state })
    return true
  } catch (error) {
    publish({ type: 'error', stage: 'sleep_subscription', message: String(error) })
    return false
  }
}

export function onAlarmTrigger(params) {
  state = 'ringing'
  persist()
  publish({ type: 'ringing', reason: params && params.reason })
  if (!vibrator || typeof vibrator.start !== 'function') {
    if (vibrator && typeof vibrator.vibrate === 'function') vibrator.vibrate({ mode: 'long' })
    return
  }
  try {
    vibrator.start({
      priority: 1,
      duration: 900,
      interval: 1100,
      count: 30,
      success: function (data) {
        vibrationId = data && data.id !== undefined ? data.id : null
      },
      fail: function (data, code) {
        publish({ type: 'error', stage: 'vibrator', code: code, message: String(data) })
      },
    })
  } catch (error) {
    publish({ type: 'error', stage: 'vibrator', message: String(error) })
  }
}

export function snooze() {
  if (state !== 'ringing') {
    publish({ type: 'error', stage: 'snooze', message: 'snooze is available only while the alarm is ringing' })
    return false
  }
  stopVibration()
  const next = Date.now() + SNOOZE_MS
  state = 'snoozed'
  targetAt = next
  const ok = scheduleAt(next, 'snooze')
  persist()
  return ok
}

function stopVibration() {
  if (vibrationId !== null && vibrator && typeof vibrator.stop === 'function') {
    try { vibrator.stop(vibrationId) } catch (error) {}
  }
  vibrationId = null
}

export function stopAlarm() {
  stopVibration()
  shutdownDetection()
  if (alarmId !== null && schedule && typeof schedule.cancel === 'function') {
    try { schedule.cancel(alarmId) } catch (error) {}
  }
  alarmId = null
  state = 'idle'
  targetAt = 0
  persist()
  publish({ type: 'status', state: state })
}

export function getState() {
  return { state: state, targetAt: targetAt, subscribed: subscribed }
}

export function shutdownDetection() {
  if (subscribed && health && typeof health.unsubscribeSample === 'function' && health.DATA_TYPES) {
    try { health.unsubscribeSample({ dataType: health.DATA_TYPES[SLEEP_STATUS] }) } catch (error) {}
  }
  subscribed = false
}
