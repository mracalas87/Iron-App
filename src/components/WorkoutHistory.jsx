import { useEffect, useState } from 'react'
import {
  listWorkouts,
  deleteWorkout,
  updateWorkout,
  saveWorkout,
  workoutVolume,
  listRuns,
  deleteRun,
  formatPace,
  syncRunsFromGarminCache
} from '../db'
import WorkoutEditor, { canSaveWorkout, cleanWorkout } from './WorkoutEditor'
import ExercisesByCategory from './ExercisesByCategory'
import { usePaged, Pager } from './Pager'
import { buildReference, classifyDay } from '../loadType'
import { readCachedWeightSessions, clock } from '../weights'

function ModeToggle({ mode, setMode }) {
  return (
    <div className="seg three small">
      <button className={mode === 'sessions' ? 'active' : ''} onClick={() => setMode('sessions')}>Workouts</button>
      <button className={mode === 'bodypart' ? 'active' : ''} onClick={() => setMode('bodypart')}>Body part</button>
      <button className={mode === 'runs' ? 'active' : ''} onClick={() => setMode('runs')}>Runs</button>
    </div>
  )
}

function formatDate(iso) {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function todayISO() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

// Convert a saved workout (numeric sets) into editor-shape (string fields, editable)
function toDraft(workout) {
  return {
    title: workout.title,
    date: workout.date,
    muscleGroups: workout.muscleGroups || [],
    exercises: workout.exercises.map((ex) => ({
      exerciseId: ex.exerciseId,
      exerciseName: ex.exerciseName,
      sets: ex.sets.map((s) => ({ reps: String(s.reps), weight: String(s.weight) }))
    }))
  }
}

export default function WorkoutHistory({ onRepeat }) {
  const [workouts, setWorkouts] = useState([])
  const [selected, setSelected] = useState(null)
  const [editDraft, setEditDraft] = useState(null) // non-null while editing
  const [editingId, setEditingId] = useState(null) // id being edited, null if editing a fresh copy
  const [mode, setMode] = useState('sessions') // 'sessions' | 'bodypart' | 'runs'
  const [runs, setRuns] = useState([])
  // Morning heart-rate blocks from the Garmin data saved on this phone; matched to workouts by date.
  const [blocks] = useState(readCachedWeightSessions)
  const blockFor = (date) => blocks.find((b) => b.date === date) || null
  const list = usePaged(workouts, 6)
  const runList = usePaged(runs, 6)

  useEffect(() => {
    syncRunsFromGarminCache().then(refresh)
  }, [])

  async function refresh() {
    const all = await listWorkouts()
    setWorkouts(all)
    setRuns(await listRuns())
    if (selected) {
      const fresh = all.find((w) => w.id === selected.id)
      setSelected(fresh || null)
    }
  }

  async function handleDelete(id) {
    await deleteWorkout(id)
    setSelected(null)
    refresh()
  }

  async function handleDeleteRun(id) {
    await deleteRun(id)
    refresh()
  }

  function handleRepeat(workout) {
    onRepeat({ ...toDraft(workout), date: todayISO() })
  }

  function startEdit(workout) {
    setEditingId(workout.id)
    setEditDraft(toDraft(workout))
  }

  function startCopy(workout) {
    setEditingId(null) // saving will create a new record, not overwrite
    setEditDraft({ ...toDraft(workout), date: todayISO() })
  }

  async function handleSaveEdit() {
    const cleaned = cleanWorkout(editDraft)
    if (editingId) {
      await updateWorkout(editingId, cleaned)
    } else {
      await saveWorkout({ ...cleaned, createdAt: new Date().toISOString(), completedAt: new Date().toISOString() })
    }
    setEditDraft(null)
    setEditingId(null)
    setSelected(null)
    refresh()
  }

  function cancelEdit() {
    setEditDraft(null)
    setEditingId(null)
  }

  // ---- Editing or copying a workout ----
  if (editDraft) {
    const canSave = canSaveWorkout(editDraft)
    return (
      <WorkoutEditor
        workout={editDraft}
        setWorkout={setEditDraft}
        footer={
          <div className="btn-row">
            <button className="btn btn-secondary" onClick={cancelEdit}>Cancel</button>
            <button className="btn btn-primary" disabled={!canSave} onClick={handleSaveEdit}>
              {editingId ? 'Save changes' : 'Save copy'}
            </button>
          </div>
        }
      />
    )
  }

  // ---- Browsing exercise history by body part ----
  if (mode === 'bodypart') {
    return (
      <div className="fill">
        <ModeToggle mode={mode} setMode={setMode} />
        <ExercisesByCategory />
      </div>
    )
  }

  // ---- Run log ----
  if (mode === 'runs') {
    return (
      <div className="fill">
        <ModeToggle mode={mode} setMode={setMode} />
        {runs.length === 0 ? (
          <div className="empty-state"><p>No runs yet. Runs come from Garmin: tap Refresh on Home.</p></div>
        ) : (
          <div className="card list-card">
            {runList.items.map((r) => (
              <div key={r.id} className="list-row">
                <div className="list-main">
                  <b>{r.distanceKm} km</b>
                  <span>{r.durationMin} min · {formatPace(r.distanceKm, r.durationMin)}</span>
                </div>
                <span className="list-side">{formatDate(r.date)}</span>
                <button type="button" className="key" aria-label={`Delete run of ${formatDate(r.date)}`} onClick={() => handleDeleteRun(r.id)}>✕</button>
              </div>
            ))}
          </div>
        )}
        <Pager {...runList} />
      </div>
    )
  }

  if (workouts.length === 0) {
    return (
      <div className="fill">
        <ModeToggle mode={mode} setMode={setMode} />
        <div className="empty-state"><p>No workouts recorded yet. Start on the Log tab.</p></div>
      </div>
    )
  }

  // ---- Workout detail ----
  if (selected) {
    const hr = blockFor(selected.date)
    const kind = classifyDay([selected], buildReference(workouts))
    return (
      <div className="fill">
        <div className="detail-head">
          <button type="button" className="key" aria-label="Back to all workouts" onClick={() => setSelected(null)}>‹</button>
          <div>
            <div className="detail-title">{selected.title}</div>
            <div className="detail-sub">
              {formatDate(selected.date)}
              {hr && ` · HR up ${clock(hr.start)}-${clock(hr.end)}, peak ${hr.peak}`}
            </div>
          </div>
        </div>
        <div className="card full-card">
          {kind && (
            <div className="full-summary">
              <span className={`type-chip ${kind.type.toLowerCase()}`}>{kind.type}</span>
              <span>{selected.exercises.reduce((n, x) => n + x.sets.length, 0)} sets · {workoutVolume(selected).toLocaleString('en-GB')} kg</span>
            </div>
          )}
          {selected.exercises.map((ex, idx) => (
            <div className="full-ex" key={idx}>
              <div className="full-ex-name">{ex.exerciseName}</div>
              <div className="full-sets">
                {ex.sets.map((x, i) => (
                  <span key={i}>{x.reps}×{x.weight}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button className="btn btn-primary" onClick={() => handleRepeat(selected)}>Repeat this workout</button>
        <div className="btn-row">
          <button className="btn btn-secondary" onClick={() => startEdit(selected)}>Edit</button>
          <button className="btn btn-secondary" onClick={() => startCopy(selected)}>Copy</button>
          <button className="btn btn-secondary danger" onClick={() => handleDelete(selected.id)}>Delete</button>
        </div>
      </div>
    )
  }

  // ---- Workout list ----
  return (
    <div className="fill">
      <ModeToggle mode={mode} setMode={setMode} />
      <div className="card list-card">
        {list.items.map((w) => (
          <button key={w.id} className="list-row" onClick={() => setSelected(w)}>
            <div className="list-main">
              <b>{w.title}</b>
              <span>{w.exercises.length} exercise{w.exercises.length !== 1 ? 's' : ''} · {workoutVolume(w)} kg</span>
            </div>
            <span className="list-side">{formatDate(w.date)}</span>
          </button>
        ))}
      </div>
      <Pager {...list} />
    </div>
  )
}
