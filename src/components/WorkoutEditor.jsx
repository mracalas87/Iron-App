import { useEffect, useState } from 'react'
import ExercisePicker from './ExercisePicker'
import { Pager } from './Pager'
import { bestSet, MUSCLE_GROUPS } from '../db'

// One exercise on screen at a time, so logging needs no scrolling. `footer` is the save button.
export default function WorkoutEditor({ workout, setWorkout, footer }) {
  const [addingExercise, setAddingExercise] = useState(false)
  const [index, setIndex] = useState(0)
  const [showMuscles, setShowMuscles] = useState(false)
  const [bestSets, setBestSets] = useState({}) // exerciseId -> { reps, weight } | null

  const exerciseIdsKey = workout.exercises.map((ex) => ex.exerciseId).join(',')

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
    setIndex(workout.exercises.length)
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
    const to = exIdx + dir
    if (to >= 0 && to < workout.exercises.length) setIndex(to)
  }

  const exIdx = Math.min(index, Math.max(0, workout.exercises.length - 1))
  const ex = workout.exercises[exIdx]
  const best = ex ? bestSets[ex.exerciseId] : null
  const groups = workout.muscleGroups || []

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

      <div className="card ed-ex">
        {addingExercise ? (
          <ExercisePicker selected={null} onSelect={addExercise} onClear={() => setAddingExercise(false)} />
        ) : !ex ? (
          <div className="ed-empty">
            <p>No exercises yet.</p>
            <button type="button" className="btn btn-secondary" onClick={() => setAddingExercise(true)}>
              + Choose exercise
            </button>
          </div>
        ) : (
          <>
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
              {ex.sets.map((s, setIdx) => (
                <div className="set-row" key={setIdx}>
                  <div className="set-index">{setIdx + 1}</div>
                  <input type="number" inputMode="numeric" placeholder="reps" value={s.reps} onChange={(e) => updateSet(exIdx, setIdx, 'reps', e.target.value)} />
                  <input type="number" inputMode="decimal" placeholder="kg" value={s.weight} onChange={(e) => updateSet(exIdx, setIdx, 'weight', e.target.value)} />
                  <button type="button" className="remove-set" aria-label="Remove set" onClick={() => removeSetRow(exIdx, setIdx)} disabled={ex.sets.length === 1} style={{ opacity: ex.sets.length === 1 ? 0.3 : 1 }}>
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => addSetRow(exIdx)}>
              + Add set
            </button>
          </>
        )}
      </div>

      {workout.exercises.length > 0 && !addingExercise && (
        <Pager page={exIdx} pages={workout.exercises.length} setPage={setIndex} label={`Exercise ${exIdx + 1} / ${workout.exercises.length}`}>
          <button type="button" className="key key-wide" onClick={() => setAddingExercise(true)}>
            + Exercise
          </button>
        </Pager>
      )}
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
