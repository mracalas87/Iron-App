import { useEffect, useState } from 'react'
import { listWorkouts, listExercises, addExercise } from '../db'
import { buildReference } from '../loadType'
import { typedWorkouts, topWorkout } from '../liftStats'
import { researchWorkout, TYPES, TYPE_COLOUR } from '../research'
import { readStats } from '../bodyStats'
import { buildTargets } from '../targets'
import { GROUP_STYLE } from '../groupStyle'
import { MuscleIcon } from './Icons'
import { usePaged, Pager } from './Pager'

const fmtDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// "100x5, 100x5, 100x4" -> "2 x 100x5, 100x4" would be harder to read at a glance, so identical sets are counted.
function setsText(sets) {
  const parts = []
  for (const s of sets || []) {
    const t = `${s.weight}kg x ${s.reps}`
    const last = parts[parts.length - 1]
    if (last && last.t === t) last.n++
    else parts.push({ t, n: 1 })
  }
  return parts.map((p) => (p.n > 1 ? `${p.n} x ${p.t}` : p.t)).join(', ')
}

function todayISO() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

// A logged workout as an editable draft for today, the same shape History's "Repeat this workout" makes.
function repeatDraft(workout) {
  return {
    title: workout.title,
    date: todayISO(),
    muscleGroups: workout.muscleGroups || [],
    exercises: (workout.exercises || []).map((ex) => ({
      exerciseId: ex.exerciseId,
      exerciseName: ex.exerciseName,
      sets: ex.sets.map((s) => ({ reps: String(s.reps), weight: String(s.weight) }))
    }))
  }
}

// The research session as a draft: your own lift where it is in your log, otherwise the suggested lift
// (added to your exercise list under this muscle group), with the sets, reps and weight filled in.
async function researchDraft(plan, group, type) {
  const exercises = []
  for (const b of plan.blocks) {
    let id = b.loggedId
    let name = b.logged
    if (id == null) {
      const made = await addExercise(b.name, group)
      id = made.id
      name = made.name
    }
    exercises.push({
      exerciseId: id,
      exerciseName: name,
      sets: Array.from({ length: b.sets }, () => ({ reps: String(b.reps), weight: b.kg ? String(b.kg) : '' }))
    })
  }
  return { title: `${group} ${type.toLowerCase()}`, date: todayISO(), muscleGroups: [group], exercises }
}

function WorkoutLines({ workout }) {
  return (
    <>
      {(workout.exercises || []).map((ex, i) => (
        <div key={i} className="mgp-ex">
          <span className="mgp-ex-name">{ex.exerciseName}</span>
          <span className="mgp-ex-sets">{setsText(ex.sets)}</span>
        </div>
      ))}
    </>
  )
}

export default function MuscleGroupPage({ group, onBack, onStart, onStartDraft }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('Heavy')
  const [section, setSection] = useState('top') // 'top' | 'plan' | 'history'
  const [showWhy, setShowWhy] = useState(false)
  const past = usePaged(data ? data.typed.filter((x) => x.type === tab) : [], 1)
  const colour = (GROUP_STYLE[group] || {}).colour || '#9bb0c9'

  useEffect(() => {
    let live = true
    Promise.all([listWorkouts(), listExercises()]).then(async ([workouts, exercises]) => {
      const targets = await buildTargets(group, readStats(), workouts)
      if (!live) return
      const categoryOf = new Map(exercises.map((e) => [e.id, e.category]))
      const typed = typedWorkouts(workouts, categoryOf).filter((t) => t.groups.includes(group))
      const { best } = buildReference(workouts)
      setData({ typed, exercises, best, targets })
    })
    return () => {
      live = false
    }
  }, [group])

  if (!data) return <div className="empty-state"><p>Loading…</p></div>

  const count = (t) => data.typed.filter((x) => x.type === t).length
  const top = topWorkout(data.typed, tab)
  const plan = researchWorkout(tab, group, { exercises: data.exercises, best: data.best, setsFactor: data.targets.factor })
  const lines = (workout, max) => ({ ...workout, exercises: (workout.exercises || []).slice(0, max) })

  return (
    <div className="fill">
      <div className="detail-head" style={{ '--mg': colour }}>
        <button type="button" className="key" aria-label="Back to the muscle list" onClick={onBack}>‹</button>
        <span className="mg-ico"><MuscleIcon name={group} size={22} /></span>
        <div className="detail-title">{group}</div>
        <button type="button" className="key key-wide go" onClick={() => onStart(group)}>Start</button>
      </div>

      <div className="seg three small">
        {TYPES.map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); past.setPage(0) }}>
            {t} {count(t)}
          </button>
        ))}
      </div>
      <div className="seg three small">
        <button className={section === 'top' ? 'active' : ''} onClick={() => setSection('top')}>Your best</button>
        <button className={section === 'plan' ? 'active' : ''} onClick={() => setSection('plan')}>Research</button>
        <button className={section === 'history' ? 'active' : ''} onClick={() => setSection('history')}>History</button>
      </div>

      {section === 'top' && (
        <div className="card mgp-card grow">
          {top ? (
            <>
              <div className="mgp-big">
                {tab === 'Heavy' ? `${top.topEst} kg` : `${top.volume.toLocaleString('en-GB')} kg`}
                <span>{tab === 'Heavy' ? ' best estimated max' : ' lifted'}</span>
              </div>
              <div className="mgp-meta">{fmtDate(top.date)} · {top.sets} sets · about {top.medianReps} reps · {top.intensity}% of best</div>
              <WorkoutLines workout={lines(top.workout, 99)} />
              <button className="btn btn-primary mgp-act" onClick={() => onStartDraft(repeatDraft(top.workout))}>Repeat this workout</button>
            </>
          ) : (
            <div className="mgp-meta">No {tab.toLowerCase()} {group.toLowerCase()} workout logged yet. Try the research session.</div>
          )}
        </div>
      )}

      {section === 'plan' && (
        <div className="card mgp-card grow">
          {showWhy ? (
            <ul className="mgp-why">
              <li>{plan.goal}</li>
              <li>{plan.effort}</li>
              {plan.evidence.map((e) => <li key={e}>{e}</li>)}
              <li>Sets are scaled to {Math.round(data.targets.factor * 100)}% of the standard dose. See Progress, Targets.</li>
            </ul>
          ) : (
            plan.blocks.map((b, i) => (
              <div key={i} className="mgp-block">
                <div className="mgp-block-name">{b.name}</div>
                <div className="mgp-block-line">
                  {b.sets} × {b.reps} at {b.pct}%{b.kg ? ` = ${b.kg} kg` : ''} · rest {b.rest}
                </div>
              </div>
            ))
          )}
          <div className="btn-row mgp-act">
            <button className="btn btn-secondary" onClick={() => setShowWhy(!showWhy)}>{showWhy ? 'The session' : 'Why'}</button>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  onStartDraft(await researchDraft(plan, group, tab))
                } finally {
                  setBusy(false)
                }
              }}
            >
              Do this session
            </button>
          </div>
        </div>
      )}

      {section === 'history' && (
        <>
          {past.items.length === 0 ? (
            <div className="empty-state"><p>No {tab.toLowerCase()} {group.toLowerCase()} workouts yet.</p></div>
          ) : (
            past.items.map((t) => (
              <div key={t.id} className="card mgp-hist-card">
                <div className="mgp-hist-head">
                  <span>{fmtDate(t.date)}</span>
                  <span>{t.volume.toLocaleString('en-GB')} kg · {t.sets} sets</span>
                </div>
                <WorkoutLines workout={lines(t.workout, 99)} />
                <button className="mgp-again" onClick={() => onStartDraft(repeatDraft(t.workout))}>Repeat this workout</button>
              </div>
            ))
          )}
          <Pager {...past} />
        </>
      )}
    </div>
  )
}
