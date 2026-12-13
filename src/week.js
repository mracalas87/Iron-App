// What still needs to come up in the next 7 days: the lifts in the cycle, the planned runs, a ride and a swim.
// Not a day-by-day timetable: each line says what, and by when.

import { getSessions, SWIM_SESSIONS, NO_SWIM, swimAvailable } from './plan'
import { tokensOfGroups } from './upcoming'

// shoulders, chest, legs, back, arms: the order the 5-day block comes round (numbers are upcoming.js tokens)
const BLOCK = [
  { token: 0, name: 'Shoulders' },
  { token: 3, name: 'Chest' },
  { token: 2, name: 'Legs' },
  { token: 1, name: 'Back' },
  { token: 4, name: 'Arms' }
]

const addDays = (iso, n) => {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const dayLabel = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
const latest = (list) => list.reduce((best, x) => (!best || x.date > best.date ? x : best), null)
const weekday = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay() // 0 = Sunday

// How far a planned run is, from its own text: "About 7 km" for the intervals, "Long run 8 km" for the long one.
const runKm = (text) => Number((text.match(/About (\d+(?:\.\d+)?) km/) || text.match(/(\d+(?:\.\d+)?) km/) || [])[1]) || null
const swimMetres = (text) => Number(((text.match(/^Swim ([\d,]+) m/) || [])[1] || '').replace(/,/g, '')) || null
const BRICK_RUN_KM = 3 // the short run straight off the bike on the IM day

// The 5-day block: a lift is done if it was logged in the last 5 days. The next one is the first not done, going round
// in block order from the lift logged most recently.
function liftBlock(workouts, today) {
  const logged = workouts
    .filter((w) => w.date <= today)
    .map((w) => ({ date: w.date, tokens: tokensOfGroups(w.muscleGroups) }))
    .filter((w) => w.tokens.length)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
  const lastDone = new Map() // token -> most recent date
  for (const w of logged) for (const t of w.tokens) lastDone.set(t, w.date)
  const recent = addDays(today, -4)
  const isDone = (t) => (lastDone.get(t) || '') >= recent
  const last = logged.length ? logged[logged.length - 1] : null
  const from = last ? BLOCK.findIndex((b) => b.token === last.tokens[last.tokens.length - 1]) : -1
  const order = BLOCK.map((_, i) => BLOCK[(from + 1 + i) % BLOCK.length])
  const next = order.find((b) => !isDone(b.token)) || order[0]
  return BLOCK.map((b) => ({ name: b.name, done: isDone(b.token), date: lastDone.get(b.token) || null, next: next.token === b.token }))
}

// runs: [{ date, distanceKm }]; rides and swims: [{ date, km }] from Garmin.
export function buildWeek({ today, workouts = [], runs = [], rides = [], swims = [], hold = false }) {
  const end = addDays(today, 6)
  const items = []

  // planned runs in the next 7 days
  for (const [date, text] of Object.entries(getSessions()).sort()) {
    if (date < today || date > end) continue
    const hard = text.startsWith('VO2')
    items.push({
      kind: 'Run',
      date,
      title: hard ? (text.startsWith('VO2 test') ? 'VO2 test run' : text.startsWith('VO2 opener') ? 'VO2 opener' : 'VO2 4 x 4') : 'Long run',
      km: runKm(text),
      dist: runKm(text) ? `${runKm(text)} km` : '',
      by: dayLabel(date),
      detail: text,
      done: runs.some((r) => r.date === date),
      hold: hold && hard
    })
  }

  // The IM day: the week's ride with a short run straight off it, on Saturday, or the next day without a planned run.
  const lastRide = latest(rides.filter((r) => r.date <= today))
  const rideKm = lastRide ? Math.min(Math.max(Math.round(lastRide.km + 10), 20), 40) : 30
  const window = Array.from({ length: 7 }, (_, i) => addDays(today, i))
  const busy = new Set(items.map((i) => i.date))
  const imDay = window.find((d) => weekday(d) === 6 && !busy.has(d)) || window.find((d) => weekday(d) === 0 && !busy.has(d)) || window.find((d) => !busy.has(d) && d > today)
  if (imDay) {
    items.push({
      kind: 'Ride',
      date: imDay,
      title: 'IM day',
      km: rideKm,
      dist: `${rideKm} + ${BRICK_RUN_KM} km`,
      by: dayLabel(imDay),
      detail: `Bike up to ${rideKm} km easy (heart rate under 140), then run ${BRICK_RUN_KM} km easy straight off the bike (under 148). It is practice for race day, not a hard session.${lastRide ? ` Last ride ${Math.round(lastRide.km)} km on ${dayLabel(lastRide.date)}.` : ''}`,
      done: rides.some((r) => r.date === imDay) && runs.some((r) => r.date === imDay),
      hold
    })
  }

  // the week's swim, unless the pool is closed to him
  const tuesday = Object.keys(SWIM_SESSIONS)
    .sort()
    .find((d) => d >= addDays(today, -1) && d <= end && swimAvailable(d))
  if (tuesday) {
    const metres = swimMetres(SWIM_SESSIONS[tuesday])
    items.push({ kind: 'Swim', date: tuesday, title: 'Swim', metres, dist: metres ? `${metres.toLocaleString('en-GB')} m` : '', by: dayLabel(tuesday), detail: SWIM_SESSIONS[tuesday], done: swims.some((s) => s.date >= tuesday && s.date <= addDays(tuesday, 2)) })
  }
  const closed = today <= NO_SWIM.to && end >= NO_SWIM.from

  // One full rest day: today when the body needs it, else the free day after a hard session, else the first free day.
  const used = new Set(items.map((i) => i.date))
  const free = window.filter((d) => !used.has(d))
  const afterHard = free.find((d) => items.some((i) => i.title.startsWith('VO2') && i.date === addDays(d, -1)))
  const restDay = hold ? free[0] : afterHard || free[0]

  const sports = new Set(items.map((i) => i.kind))
  const total = (kind, field) => items.filter((i) => i.kind === kind).reduce((sum, i) => sum + (i[field] || 0), 0)
  const imRun = items.some((i) => i.title === 'IM day') ? BRICK_RUN_KM : 0
  const totals = { run: total('Run', 'km') + imRun, ride: total('Ride', 'km'), swim: total('Swim', 'metres') }

  if (restDay) {
    items.push({
      kind: 'Rest',
      date: restDay,
      title: 'Rest day',
      dist: '',
      by: restDay === today ? 'today' : dayLabel(restDay),
      detail: 'No run, ride, swim or lifting. Eat well and get to bed early.',
      done: false
    })
  }
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return {
    from: today,
    to: end,
    lifts: liftBlock(workouts, today),
    items,
    totals,
    sports: sports.size,
    note: closed
      ? 'No pool from 16 Dec to 4 Jan, so make it run and bike.'
      : 'At least two of run, bike and swim.'
  }
}
