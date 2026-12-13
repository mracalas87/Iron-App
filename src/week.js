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
      by: dayLabel(date),
      detail: text,
      done: runs.some((r) => r.date === date),
      hold: hold && hard
    })
  }

  // one ride a week: due 7 days after the last one
  const lastRide = latest(rides.filter((r) => r.date <= today))
  const rideBy = lastRide ? addDays(lastRide.date, 7) : end
  const nextKm = lastRide ? Math.min(Math.max(Math.round(lastRide.km + 10), 20), 40) : 30
  items.push({
    kind: 'Ride',
    date: rideBy < today ? today : rideBy,
    title: 'Bike ride',
    by: rideBy <= today ? 'due now' : `by ${dayLabel(rideBy > end ? end : rideBy)}`,
    detail: `Easy ride up to ${nextKm} km, heart rate under 140.${lastRide ? ` Last ride ${Math.round(lastRide.km)} km on ${dayLabel(lastRide.date)}.` : ''}`,
    done: false
  })

  // the week's swim, unless the pool is closed to him
  const tuesday = Object.keys(SWIM_SESSIONS)
    .sort()
    .find((d) => d >= addDays(today, -1) && d <= end && swimAvailable(d))
  if (tuesday) {
    items.push({ kind: 'Swim', date: tuesday, title: 'Swim', by: dayLabel(tuesday), detail: SWIM_SESSIONS[tuesday], done: swims.some((s) => s.date >= tuesday && s.date <= addDays(tuesday, 2)) })
  }
  const closed = today <= NO_SWIM.to && end >= NO_SWIM.from

  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const sports = new Set(items.map((i) => i.kind))
  return {
    from: today,
    to: end,
    lifts: liftBlock(workouts, today),
    items,
    sports: sports.size,
    note: closed
      ? 'No pool from 16 Dec to 4 Jan, so make it run and bike.'
      : 'At least two of run, bike and swim.'
  }
}
