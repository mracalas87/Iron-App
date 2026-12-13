import { listWorkouts, listRuns, listExercises, workoutVolume, dailyVolume, syncRunsFromGarminCache, MUSCLE_GROUPS } from './db'
import { annotateWorkouts } from './liftDay'
import { getVitals, trendLabel, formatHrvStatus, round } from './vitals'
import { buildAdvice, HARD_HR_FROM } from './trainingAdvice'
import { RACE } from './config'
import { setMoves, setRules } from './plan'
import { readRules } from './settings'
import { buildWeek } from './week'
import { vo2FromIntervals } from './vo2Estimate'
import { VO2_PROFILE, VO2_BASELINE, VO2_SUMMER, VO2_SIX_DEC, readVo2Sessions } from './vo2Log'
import { getWeightSessions } from './weights'
import { buildUpcoming } from './upcoming'
import { analyzeTrends, MIN_REAL_NIGHT } from './trends'
import { readiness, dailyLoads } from './readiness'
import { mergeLoads } from './loadHistory'
import { workingSets } from './loadType'
import { mergeHealthDays } from './healthHistory'
import { mergeActivities } from './activityHistory'

const HEALTH_CACHE_KEY = 'iron-health-cache'

export const ZONES = [
  { key: 'Strained', color: 'var(--danger)' },
  { key: 'Fair', color: 'var(--warn)' },
  { key: 'Good', color: 'var(--pr)' }
]

function readHealthCache() {
  try {
    const cached = localStorage.getItem(HEALTH_CACHE_KEY)
    return cached ? JSON.parse(cached) : null
  } catch {
    return null
  }
}

function isoDaysAgo(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

function pctChange(current, previous) {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 100)
}

function spread(values) {
  const present = values.filter((x) => x != null)
  return present.length ? { min: Math.min(...present), max: Math.max(...present) } : null
}

export async function buildReport() {
  setMoves({}) // runs are never moved now the coach is gone
  const rules = readRules()
  setRules(rules) // the rules he has changed in the Plan tab
  const [workoutsRaw, runs, recentDays, exercises] = await Promise.all([listWorkouts(), listRuns(), dailyVolume(60), listExercises()])
  // Read each logged lift (title, chosen muscle groups, the exercises done) so the cycle, leg
  // timing and advice all agree on what was trained.
  const categoryOf = new Map(exercises.map((e) => [e.id, e.category]))
  const workouts = annotateWorkouts(workoutsRaw, categoryOf)

  const thisWeekStart = isoDaysAgo(6)
  const lastWeekStart = isoDaysAgo(13)

  const thisWeekWorkouts = workouts.filter((w) => w.date >= thisWeekStart)
  const lastWeekWorkouts = workouts.filter((w) => w.date >= lastWeekStart && w.date < thisWeekStart)
  const thisWeekRuns = runs.filter((r) => r.date >= thisWeekStart)
  const lastWeekRuns = runs.filter((r) => r.date >= lastWeekStart && r.date < thisWeekStart)

  const groupsThisWeek = new Set()
  thisWeekWorkouts.forEach((w) => (w.muscleGroups || []).forEach((g) => groupsThisWeek.add(g)))
  const missedGroups = MUSCLE_GROUPS.filter((g) => !groupsThisWeek.has(g))

  const volumeThisWeek = Math.round(thisWeekWorkouts.reduce((sum, w) => sum + workoutVolume(w), 0))
  const volumeLastWeek = Math.round(lastWeekWorkouts.reduce((sum, w) => sum + workoutVolume(w), 0))
  const volumeChange = pctChange(volumeThisWeek, volumeLastWeek)

  const runDistThisWeek = thisWeekRuns.reduce((sum, r) => sum + r.distanceKm, 0)
  const runDistLastWeek = lastWeekRuns.reduce((sum, r) => sum + r.distanceKm, 0)

  const health = readHealthCache()
  const v = getVitals(health)

  // Morning weights are not recorded; they are found from raised-heart-rate blocks (weights.js).
  const hrAvailable = (health?.days || []).some((d) => Array.isArray(d.hrHigh))
  const weightSessions = getWeightSessions(health)
  const weightDates = new Set(weightSessions.map((s) => s.date))
  const todayDate = isoDaysAgo(0)
  const weightsToday = weightSessions.find((s) => s.date === todayDate) || null
  const weightDays7 = new Set([
    ...thisWeekWorkouts.map((w) => w.date),
    ...weightSessions.filter((s) => s.date >= thisWeekStart).map((s) => s.date)
  ])
  const trainedDates = new Set([...weightDates, ...workouts.map((w) => w.date), ...runs.map((r) => r.date)])

  // ---- Recovery and training readiness (readiness.js) ----
  // Recovery: your overnight signals against your own normal (HRV, resting HR, sleep, body battery). Training: that recovery
  // less the strain of the last 4 weeks of training, counting recorded runs, rides and swims by heart rate and your morning
  // weights by their heart-rate block plus the lifts logged that day.
  const hasHealth = v.hasData
  const healthRows = mergeHealthDays(health)
  const trend = analyzeTrends(healthRows)
  const ownHrvSignal = trend.signals.some((s) => s.key === 'hrv')
  const loadTypesNow = new Map(recentDays.filter((d) => d.loadType).map((d) => [d.date, d.loadType]))
  const lifts = workouts.map((w) => ({ date: w.date, sets: workingSets([w]).length, groups: w.muscleGroups || [], type: loadTypesNow.get(w.date) || null }))
  const windowStart = (health?.days || []).map((d) => d.date).sort()[0] || todayDate
  const restHR = trend.normal.rhr || v.restingHR.avg || 42
  const todaysLoads = dailyLoads({ from: windowStart, to: todayDate, activities: health?.activities || [], weightSessions, lifts, rest: restHR })
  const loadHistory = hasHealth ? mergeLoads(todaysLoads) : {}
  const ready = hasHealth ? readiness({ series: healthRows, loadByDate: loadHistory, today: todayDate, trendLevel: trend.level }) : null
  const reasons = ready ? ready.reasons : []
  const status = ready ? ready.recovery.word : '—'
  const level = ready ? ready.recovery.level : null
  const position = null

  // ---- Detailed vitals rows ----
  // A night the watch missed (under 3 h) and the HRV from that same recording are left out of the ranges and averages.
  const goodNight = v.sleepHours.values.map((s) => s == null || s >= MIN_REAL_NIGHT)
  const keep = (values) => values.filter((x, i) => x != null && goodNight[i])
  const avgOf = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
  const rhrRange = spread(v.restingHR.values)
  const hrvKept = keep(v.hrv.values)
  const sleepKept = v.sleepHours.values.filter((s) => s != null && s >= MIN_REAL_NIGHT)
  const hrvRange = spread(hrvKept)
  const sleepRange = spread(sleepKept)
  const hrvAvg = avgOf(hrvKept)
  const sleepAvgShown = avgOf(sleepKept)
  const hrvStatusText = formatHrvStatus(v.hrvStatus)

  const vitalRows = !hasHealth
    ? []
    : [
        {
          name: 'Resting heart rate',
          figure: v.restingHR.latest != null ? `${round(v.restingHR.latest)} bpm` : '—',
          trend: trendLabel(v.restingHR.delta, 'bpm', false),
          detail: rhrRange ? `avg ${round(v.restingHR.avg)} · range ${round(rhrRange.min)}-${round(rhrRange.max)}` : ''
        },
        {
          name: 'HRV (overnight)',
          figure: v.hrv.latest != null ? `${round(v.hrv.latest)} ms` : '—',
          trend: trendLabel(v.hrv.delta, 'ms', true),
          detail: hrvRange
            ? `${hrvStatusText ? hrvStatusText + ' · ' : ''}avg ${round(hrvAvg)} · range ${round(hrvRange.min)}-${round(hrvRange.max)}`
            : 'Not in saved data yet, refresh on the Health tab'
        },
        {
          name: 'Sleep',
          figure: v.sleepHours.latest != null ? `${round(v.sleepHours.latest, 1)} h` : '—',
          trend: trendLabel(v.sleepHours.delta != null ? v.sleepHours.delta * 60 : null, 'min', true),
          detail: sleepRange ? `avg ${round(sleepAvgShown, 1)}h · shortest ${round(sleepRange.min, 1)}h` : ''
        },
        {
          name: 'Deep sleep',
          figure: v.deepSleepHours.latest != null ? `${round(v.deepSleepHours.latest, 1)} h` : '—',
          trend: trendLabel(v.deepSleepHours.delta != null ? v.deepSleepHours.delta * 60 : null, 'min', true),
          detail: v.deepSleepHours.avg != null ? `avg ${round(v.deepSleepHours.avg, 1)}h` : ''
        },
        {
          name: 'Max heart rate (24h)',
          figure: v.maxHR.latest != null ? `${round(v.maxHR.latest)} bpm` : '—',
          trend: { text: '', color: 'var(--chalk-dim)' },
          detail: v.maxHR.avg != null ? `avg ${round(v.maxHR.avg)}` : ''
        },
        {
          name: 'Steps',
          figure: v.steps.avg != null ? Math.round(v.steps.avg).toLocaleString() : '—',
          trend: { text: '', color: 'var(--chalk-dim)' },
          detail: 'daily average'
        }
      ]

  // ---- Plain-language notes ----
  const notes = []

  if (weightDays7.size === 0 && thisWeekRuns.length === 0) {
    notes.push('Nothing logged this week yet.')
  } else {
    const parts = []
    if (weightDays7.size > 0) {
      parts.push(`weights on ${weightDays7.size} day${weightDays7.size !== 1 ? 's' : ''}`)
    }
    if (thisWeekRuns.length > 0) {
      parts.push(`${thisWeekRuns.length} run${thisWeekRuns.length !== 1 ? 's' : ''} (${round(runDistThisWeek, 1)}km)`)
    }
    notes.push(`This week: ${parts.join(' and ')}.`)
  }

  if (volumeThisWeek > 0 && volumeChange != null) {
    notes.push(
      `Strength volume is ${volumeChange >= 0 ? 'up' : 'down'} ${Math.abs(volumeChange)}% vs last week (${volumeLastWeek}kg → ${volumeThisWeek}kg).`
    )
  }

  if (runDistLastWeek > 0 && runDistThisWeek !== runDistLastWeek) {
    const runChange = pctChange(runDistThisWeek, runDistLastWeek)
    if (runChange != null) {
      notes.push(`Running distance is ${runChange >= 0 ? 'up' : 'down'} ${Math.abs(runChange)}% vs last week.`)
    }
  }

  if (thisWeekWorkouts.length > 0) {
    if (missedGroups.length === 0) {
      notes.push('All muscle groups trained this week.')
    } else {
      notes.push(`Not trained this week: ${missedGroups.join(', ')}.`)
    }
  }

  if (!hasHealth) {
    notes.push('No Garmin data yet. Go to the Health tab and tap "Refresh from Garmin".')
  } else if (reasons.length === 0) {
    notes.push('Recovery signals (sleep, resting HR, HRV) all look steady.')
  }
  // Show the numbers behind the verdict: the median of your last 5 days against your own 4-week normal.
  if (hasHealth && trend.now.hrv != null && trend.normal.hrv != null) {
    const rhrPart = trend.now.rhr != null && trend.normal.rhr != null ? `, resting HR ${round(trend.now.rhr)} (normal ${round(trend.normal.rhr)})` : ''
    const garmin = v.hrvStatus && v.hrvStatus !== 'BALANCED' && !ownHrvSignal ? ` Garmin says ${formatHrvStatus(v.hrvStatus).toLowerCase()}, but its view is a 7-day average and is not counted against you while your own 5 days are steady.` : ''
    notes.push(`Last 5 days (median): HRV ${round(trend.now.hrv)} ms (your normal ${round(trend.normal.hrv)})${rhrPart}.${garmin}`)
  }

  // How heavy or high-volume each logged lifting day was (loadType.js), and how you responded.
  const typedDays = recentDays.filter((d) => d.loadType)
  const loadTypes = new Map(typedDays.map((d) => [d.date, d.loadType]))
  const mix = { Heavy: 0, Volume: 0, Mixed: 0 }
  typedDays.filter((d) => d.date >= thisWeekStart).forEach((d) => mix[d.loadType]++)
  if (mix.Heavy + mix.Volume + mix.Mixed > 0) {
    const bits = [`${mix.Heavy} heavy`, `${mix.Volume} volume`]
    if (mix.Mixed) bits.push(`${mix.Mixed} mixed`)
    notes.push(`Logged lifting in the last 7 days: ${bits.join(', ')}.`)
  }
  if (hasHealth) {
    const byDate = new Map((health?.days || []).map((d) => [d.date, d]))
    const nextDay = (iso) => {
      const d = new Date(iso + 'T12:00:00Z')
      d.setUTCDate(d.getUTCDate() + 1)
      return d.toISOString().slice(0, 10)
    }
    const meanOf = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
    const after = (type) => {
      const rows = typedDays.filter((d) => d.loadType === type).map((d) => byDate.get(nextDay(d.date))).filter(Boolean)
      return {
        n: rows.length,
        hrv: meanOf(rows.map((r) => r.sleep?.avgOvernightHrv).filter((x) => x != null)),
        rhr: meanOf(rows.map((r) => r.heartRate?.restingHeartRate).filter((x) => x != null))
      }
    }
    const parts = ['Heavy', 'Volume']
      .map((t) => [t, after(t)])
      .filter(([, a]) => a.n >= 2 && a.hrv != null && a.rhr != null)
      .map(([t, a]) => `after ${t.toLowerCase()} days (${a.n}): HRV ${round(a.hrv)}, resting HR ${round(a.rhr)}`)
    if (parts.length) notes.push(`Next morning, ${parts.join('; ')}. Small samples, so treat as a hint.`)
  }

  // The numbers behind the two bars (readiness.js): 70 on each part is your own normal.
  if (ready) {
    const part = Object.fromEntries(ready.recovery.parts.map((x) => [x.key, Math.round(x.score)]))
    notes.push(
      `Recovery ${ready.recovery.score} out of 100 (70 is your normal): HRV ${part.hrv ?? '-'}, resting HR ${part.rhr ?? '-'}, sleep ${part.sleep ?? '-'}, body battery ${part.bb ?? '-'}.`
    )
    const ld = ready.training.load
    notes.push(
      ld.ratio != null
        ? `Training readiness ${ready.training.score} out of 100. Training load: the last 7 days are ${round(ld.ratio, 1)}x your ${ld.days}-day average${ld.yesterday != null ? `, and yesterday was ${Math.round(ld.yesterday)} load units` : ''}. Your morning weights count by their heart-rate block plus the lifts you log.`
        : 'Training load: still learning your normal, it needs about 10 days of data.'
    )
  }

  if (hasHealth && !hrAvailable) {
    notes.push('Refresh from Garmin on the Health tab to include your morning weights sessions.')
  } else if (hasHealth) {
    const last14 = Array.from({ length: 14 }, (_, i) => isoDaysAgo(i))
    const liftDays = last14.filter((d) => weightDates.has(d) || workouts.some((w) => w.date === d)).length
    notes.push(`Weights on ${liftDays} of the last 14 days (found from your morning heart-rate blocks).`)
    const restDays = last14.slice(1).filter((d) => !trainedDates.has(d))
    const label = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    notes.push(
      restDays.length
        ? `Full rest days in the last 13: ${restDays.length}, most recent ${label(restDays[0])}.`
        : 'No full rest day in the last 13 days.'
    )
  }

  // Hard run yesterday (average heart rate in his threshold zone or above), and how far back run data goes.
  const garminActs = health?.activities || []
  const actDate = (a) => (a.startTimeLocal || '').slice(0, 10)
  const hardRun =
    garminActs
      .filter((a) => (a.activityType?.typeKey || '').includes('running') && (a.averageHR || 0) >= HARD_HR_FROM && (a.duration || 0) >= 600)
      .map((a) => ({ date: actDate(a), avgHR: a.averageHR }))
      .filter((a) => a.date >= isoDaysAgo(1))
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null
  const historyStart = [...runs.map((r) => r.date), ...garminActs.map(actDate)].filter(Boolean).sort()[0] || null
  const liftDays14 = Array.from({ length: 14 }, (_, i) => isoDaysAgo(i)).filter(
    (d) => weightDates.has(d) || workouts.some((w) => w.date === d)
  ).length
  const runs28 = runs.filter((r) => r.date >= isoDaysAgo(27)).length
  const basis = `Based on ${v.dates.length} days of sleep, resting HR and HRV, ${liftDays14} lifting days in 14 days, and ${runs28} runs in 28 days.`

  const rides = garminActs
    .filter((a) => /cycl|biking/.test(a.activityType?.typeKey || '') && a.distance)
    .map((a) => ({ date: actDate(a), km: a.distance / 1000 }))
  // Last 30 days: lifts logged in the app, run distance from the run log (Garmin runs and any logged by
  // hand), and swim and ride distance from Garmin. Anything with none in the last 30 days is left out.
  const since30 = isoDaysAgo(29)
  const swimRide = mergeActivities(health).filter((a) => a.date >= since30)
  const kmOf = (list) => list.reduce((s, x) => s + x.km, 0)
  const last30 = {
    lifts: workouts.filter((w) => w.date >= since30).length,
    runKm: round(runs.filter((r) => r.date >= since30).reduce((s, r) => s + r.distanceKm, 0), 1),
    swimKm: round(kmOf(swimRide.filter((a) => a.kind === 'swim')), 2),
    rideKm: round(kmOf(swimRide.filter((a) => a.kind === 'ride')), 1)
  }

  const upcoming = buildUpcoming({
    today: todayDate,
    nowHour: new Date().getHours(),
    workouts,
    weightDates,
    runs,
    rides,
    swims: swimRide.filter((a) => a.kind === 'swim'),
    loadTypes,
    strain: trend.level
  })

  const advice = buildAdvice({
    hasHealth,
    ready,
    swimToday: upcoming.todaySwim,
    sleepLastNight: v.sleepHours.latest,
    workouts,
    runs,
    muscleGroups: MUSCLE_GROUPS,
    daysAgo: isoDaysAgo,
    weightDates,
    weightsToday,
    loadTypes,
    dueLift: upcoming.todayLift,
    trend,
    hardRun,
    historyStart,
    race: RACE
  })

  // Hard sessions are held when the trend or today's readiness says the body is not recovered.
  const hold = trend.level === 'alert' || trend.level === 'concern' || (ready && ready.training.zone === 'Rest')
  const allSwimRide = mergeActivities(health)
  const week = buildWeek({
    today: todayDate,
    workouts,
    runs,
    rides: allSwimRide.filter((x) => x.kind === 'ride'),
    swims: allSwimRide.filter((x) => x.kind === 'swim'),
    hold
  })

  // A plain warning when resting heart rate is well up and HRV well down together: over the last 5 days, or sharply today.
  const { now, normal } = trend
  const rhrNow = v.restingHR.latest
  const hrvNow = v.hrv.latest
  const haveNormal = hasHealth && normal.rhr != null && normal.hrv != null
  const lasting = haveNormal && now.rhr - normal.rhr >= 3 && now.hrv <= normal.hrv * 0.9
  const sharp = haveNormal && rhrNow - normal.rhr >= 5 && hrvNow <= normal.hrv * 0.75
  const warning =
    lasting || sharp
      ? `Resting heart rate ${Math.round(rhrNow)} (normal ${Math.round(normal.rhr)}) and HRV ${Math.round(hrvNow)} (normal ${Math.round(normal.hrv)}). Together that points to illness or too much strain: rest, no hard sessions, and see a doctor if you feel unwell or it does not settle.`
      : null

  // VO2 max: Garmin's latest reading (from a run, else the last one logged) and the app's own score from the logged intervals.
  const vo2Sessions = [VO2_SUMMER, VO2_BASELINE, VO2_SIX_DEC, ...readVo2Sessions()]
  const lastEstimate = vo2FromIntervals(vo2Sessions[vo2Sessions.length - 1].efforts, VO2_PROFILE)
  const garminRun = (health?.activities || [])
    .filter((x) => x.vO2MaxValue)
    .sort((x, y) => ((x.startTimeLocal || '') < (y.startTimeLocal || '') ? 1 : -1))[0]
  const vo2 = {
    garmin: garminRun ? Math.round(garminRun.vO2MaxValue) : [...vo2Sessions].reverse().find((x) => x.garmin != null)?.garmin ?? null,
    score: lastEstimate ? Math.round(lastEstimate.vo2max) : null
  }

  return {
    status,
    position,
    level,
    reasons,
    trend,
    last30,
    week,
    warning,
    vo2,
    advice,
    upcoming,
    basis,
    sessionsThisWeek: weightDays7.size,
    runsThisWeek: thisWeekRuns.length,
    runKmThisWeek: round(runDistThisWeek, 1),
    volumeThisWeek,
    vitalRows,
    lastSynced: health?.fetchedAt || null,
    notes
  }
}

export function statusColor(status) {
  return ZONES.find((z) => z.key === status)?.color || 'var(--chalk-dim)'
}
