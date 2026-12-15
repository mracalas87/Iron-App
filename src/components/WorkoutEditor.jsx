import { useEffect, useState } from 'react'
import ExercisePicker from './ExercisePicker'
import { bestSet, listWorkouts, MUSCLE_GROUPS } from '../db'
import { buildReference, setKinds, typeFromCounts } from '../loadType'

const TYPE_NAME = { heavy: 'Heavy', volume: 'Volume', mid: 'Mixed' }
const KIND_TAG = { heavy: 'H', volume: 'V', mid: 'M', warm: 'w' }

// Heavy, Mixed or Volume from the working sets entered so far, and what it would take to change it.
function liveSession(workout, reference) {
  if (!reference) return null
  const kinds = setKinds(workout, reference)
  const flat = kinds.flat().filter((k) => k && k !== 'warm')
  const h = flat.filter((k) => k === 'heavy').length
  const v = flat.filter((k) => k === 'volume').length
  const n = flat.length
  const type = typeFromCounts(h, v, n)
  // how many more sets of one kind would make the session that type
  const toReach = (target) => {
    for (let x = 1; x <= 12; x++) {
      const t = typeFromCounts(target === 'Heavy' ? h + x : h, target === 'Volume' ? v + x : v, n + x)
      if (t === target) return x
    }
    return null
  }
  const awayFrom = (kind) => {
    for (let x = 1; x <= 12; x++) {
      const t = typeFromCounts(kind === 'Volume' ? h + x : h, kind === 'Heavy' ? v + x : v, n + x)
      if (t !== kind) return x
    }
    return null
  }
  const sets = (x) => `${x} more ${x === 1 ? 'set' : 'sets'}`
  let hint = 'Log a few working sets and this shows where the session is heading.'
  if (n >= 2 && type === 'Heavy') {
    const m = awayFrom('Heavy')
    hint = `${h} of ${n} sets are heavy (5 reps or fewer, or near your best). Stay at 5 reps or fewer to keep it heavy${m ? `, or ${sets(m)} of 10 to 12 reps would make it Mixed` : ''}.`
  } else if (n >= 2 && type === 'Volume') {
    const m = awayFrom('Volume')
    hint = `${v} of ${n} sets are volume (12+ reps, or light for you). Keep the reps up to keep it Volume${m ? `, or ${sets(m)} of 5 reps or fewer would make it Mixed` : ''}.`
  } else if (n >= 2 && type === 'Mixed') {
    const a = toReach('Heavy')
    const b = toReach('Volume')
    hint = `${h} heavy, ${v} volume, ${n - h - v} in between. ${a ? `${sets(a)} at 5 reps or fewer makes it Heavy` : ''}${a && b ? '; ' : ''}${b ? `${sets(b)} at 12+ reps makes it Volume` : ''}.`
  }
  return { kinds, h, v, n, type, hint }
}

// The session meter: a three-way indicator that moves as you log sets, so you can change course while you lift.
function SessionMeter({ live }) {
  if (!live) return null
  return (
    <div className="card meter-card">
      <div className="live-bar">
        {['Heavy', 'Mixed', 'Volume'].map((t) => (
          <span key={t} className={`live-seg${live.type === t ? ' on' : ''}`}>
            {t}
          </span>
        ))}
      </div>
      <div className="live-count">
        {live.n ? `${live.h} heavy · ${live.v} volume · ${live.n} working sets` : 'No working sets yet'}
      </div>
      <div className="live-hint">{live.hint}</div>
    </div>
  )
}

// All the exercises of the workout on one page that scrolls. A meter at the top shows whether the session is turning out
// Heavy, Mixed or Volume. `footer` is the save button.
export default function WorkoutEditor({ workout, setWorkout, footer }) {
  const [addingExercise, setAddingExercise] = useState(false)
  const [reference, setReference] = useState(null) // your best on each lift, from all saved workouts
  const [showMuscles, setShowMuscles] = useState(false)
  const [bestSets, setBestSets] = useState({}) // exerciseId -> { reps, weight } | null

  const exerciseIdsKey = workout.exercises.map((ex) => ex.exerciseId).join(',')

  useEffect(() => {
    let live = true
    listWorkouts().then((all) => live && setReference(buildReference(all)))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const ids = [...new Set(workout.exercises.map((ex) => ex.exerciseId))]
    Promise.all(ids.map(async (id) => [id, await bestSet(id)])).then((pairs) => {
      if (cancelled) return
      setBestSets(Object.fromEntries(pairs))
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exerciseIdsKey])

  function updateTitle(title) {
    setWorkout((w) => ({ ...w, title }))
  }

  function updateDate(date) {
    setWorkout((w) => ({ ...w, date }))
  }

  function toggleMuscleGroup(group) {
    setWorkout((w) => {
      const current = w.muscleGroups || []
      const next = current.includes(group)
        ? current.filter((g) => g !== group)
        : [...current, group]
      return { ...w, muscleGroups: next }
    })
  }

  function addExercise(exercise) {
    setWorkout((w) => ({
      ...w,
      exercises: [
        ...w.exercises,
        { exerciseId: exercise.id, exerciseName: exercise.name, sets: [{ reps: '', weight: '' }] }
      ]
    }))
    setAddingExercise(false)
  }

  function updateSet(exIdx, setIdx, field, value) {
    setWorkout((w) => ({
      ...w,
      exercises: w.exercises.map((ex, i) =>
        i !== exIdx
          ? ex
          : { ...ex, sets: ex.sets.map((s, j) => (j === setIdx ? { ...s, [field]: value } : s)) }
      )
    }))
  }

  function addSetRow(exIdx) {
    setWorkout((w) => ({
      ...w,
      exercises: w.exercises.map((ex, i) => {
        if (i !== exIdx) return ex
        const last = ex.sets[ex.sets.length - 1]
        return { ...ex, sets: [...ex.sets, { reps: last?.reps ?? '', weight: last?.weight ?? '' }] }
      })
    }))
  }

  function removeSetRow(exIdx, setIdx) {
    setWorkout((w) => ({
      ...w,
      exercises: w.exercises.map((ex, i) =>
        i !== exIdx ? ex : { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) }
      )
    }))
  }

  function removeExercise(exIdx) {
    setWorkout((w) => ({ ...w, exercises: w.exercises.filter((_, i) => i !== exIdx) }))
  }

  // Swap an exercise with its neighbour (dir -1 = up, +1 = down). The order is saved with the workout.
  function moveExercise(exIdx, dir) {
    setWorkout((w) => {
      const to = exIdx + dir
      if (to < 0 || to >= w.exercises.length) return w
      const exercises = [...w.exercises]
      ;[exercises[exIdx], exercises[to]] = [exercises[to], exercises[exIdx]]
      return { ...w, exercises }
    })
  }

  const groups = workout.muscleGroups || []
  const live = liveSession(workout, reference)

  return (
    <div className="fill">
      <div className="card ed-head">
        <div className="ed-line">
          <input type="text" aria-label="Title" value={workout.title} onChange={(e) => updateTitle(e.target.value)} />
          <input type="date" aria-label="Date" value={workout.date} onChange={(e) => updateDate(e.target.value)} />
        </div>
        <button type="button" className="ed-muscles" onClick={() => setShowMuscles(!showMuscles)}>
          {groups.length ? groups.join(', ') : 'Choose muscles'} {showMuscles ? '▴' : '▾'}
        </button>
        {showMuscles && (
          <div className="chip-row">
            {MUSCLE_GROUPS.map((g) => (
              <button key={g} type="button" className={`chip${groups.includes(g) ? ' active' : ''}`} onClick={() => toggleMuscleGroup(g)}>
                {g}
              </button>
            ))}
          </div>
        )}
      </div>

      <SessionMeter live={live} />

      <div className="ed-scroll">
        {workout.exercises.map((ex, exIdx) => {
          const best = bestSets[ex.exerciseId]
          return (
            <div className="card ed-card" key={exIdx}>
              <div className="ed-title">
                <span className="ed-name">{ex.exerciseName}</span>
                {workout.exercises.length > 1 && (
                  <>
                    <button type="button" className="key" aria-label={`Move ${ex.exerciseName} earlier`} disabled={exIdx === 0} onClick={() => moveExercise(exIdx, -1)}>
                      ↑
                    </button>
                    <button type="button" className="key" aria-label={`Move ${ex.exerciseName} later`} disabled={exIdx === workout.exercises.length - 1} onClick={() => moveExercise(exIdx, 1)}>
                      ↓
                    </button>
                  </>
                )}
                <button type="button" className="key" aria-label={`Remove ${ex.exerciseName}`} onClick={() => removeExercise(exIdx)}>
                  ✕
                </button>
              </div>
              <div className="ed-best">{best ? `Best ${best.reps} × ${best.weight} kg` : 'No best yet'}</div>
              <div className="screen ed-sets">
                {ex.sets.map((s, setIdx) => {
                  const kind = live && live.kinds[exIdx] ? live.kinds[exIdx][setIdx] : null
                  return (
                    <div className="set-row" key={setIdx}>
                      <div className="set-index">{setIdx + 1}</div>
                      <input type="number" inputMode="numeric" placeholder="reps" value={s.reps} onChange={(e) => updateSet(exIdx, setIdx, 'reps', e.target.value)} />
                      <input type="number" inputMode="decimal" placeholder="kg" value={s.weight} onChange={(e) => updateSet(exIdx, setIdx, 'weight', e.target.value)} />
                      <span className={`set-tag ${kind || ''}`} title={kind ? (kind === 'warm' ? 'Warm-up, not counted' : `Counts as a ${TYPE_NAME[kind].toLowerCase()} set`) : ''}>
                        {kind ? KIND_TAG[kind] : ''}
                      </span>
                      <button type="button" className="remove-set" aria-label="Remove set" onClick={() => removeSetRow(exIdx, setIdx)} disabled={ex.sets.length === 1} style={{ opacity: ex.sets.length === 1 ? 0.3 : 1 }}>
                        ×
                      </button>
                    </div>
                  )
                })}
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => addSetRow(exIdx)}>
                + Add set
              </button>
            </div>
          )
        })}

        <div className="card ed-card">
          {addingExercise ? (
            <ExercisePicker selected={null} onSelect={addExercise} onClear={() => setAddingExercise(false)} />
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => setAddingExercise(true)}>
              + Choose exercise
            </button>
          )}
        </div>
      </div>
      {footer}
    </div>
  )
}

export function isSetValid(s) {
  return s.reps !== '' && s.weight !== '' && Number(s.reps) > 0 && Number(s.weight) >= 0
}

export function cleanWorkout(workout) {
  return {
    ...workout,
    exercises: workout.exercises
      .map((ex) => ({
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        sets: ex.sets
          .filter(isSetValid)
          .map((s) => ({ reps: Number(s.reps), weight: Number(s.weight) }))
      }))
      .filter((ex) => ex.sets.length > 0)
  }
}

export function canSaveWorkout(workout) {
  return !!workout && workout.exercises.some((ex) => ex.sets.some(isSetValid))
}
