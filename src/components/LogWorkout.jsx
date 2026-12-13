import { useEffect, useState } from 'react'
import WorkoutEditor, { canSaveWorkout, cleanWorkout } from './WorkoutEditor'
import { MuscleIcon } from './Icons'
import MuscleGroupPage from './MuscleGroupPage'
import { GROUP_STYLE } from '../groupStyle'
import { saveWorkout, listWorkouts, MUSCLE_GROUPS } from '../db'

function todayISO() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

const daysSince = (iso) => Math.round((new Date(todayISO() + 'T12:00:00Z') - new Date(iso + 'T12:00:00Z')) / 86400000)
const lastTrained = (iso) => {
  if (!iso) return 'not logged'
  const n = daysSince(iso)
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`
}

export default function LogWorkout({ activeWorkout, setActiveWorkout, onSaved }) {
  const [draftMuscleGroups, setDraftMuscleGroups] = useState([])
  const [saved, setSaved] = useState(false)
  const [lastDone, setLastDone] = useState({}) // group -> most recent date it was chosen
  const [viewGroup, setViewGroup] = useState(null) // muscle group whose history and research sessions are open

  // When each muscle group was last trained, from the logged workouts.
  useEffect(() => {
    let live = true
    listWorkouts().then((all) => {
      if (!live) return
      const map = {}
      for (const w of all) for (const g of w.muscleGroups || []) if (!map[g] || w.date > map[g]) map[g] = w.date
      setLastDone(map)
    })
    return () => {
      live = false
    }
  }, [saved, activeWorkout])

  function toggleDraftGroup(group) {
    setDraftMuscleGroups((groups) =>
      groups.includes(group) ? groups.filter((g) => g !== group) : [...groups, group]
    )
  }

  function startWorkout() {
    setActiveWorkout({
      title: draftMuscleGroups.length > 0 ? draftMuscleGroups.join(', ') : 'Workout',
      date: todayISO(),
      muscleGroups: draftMuscleGroups,
      exercises: []
    })
    setDraftMuscleGroups([])
  }

  async function handleEnd() {
    await saveWorkout({
      ...cleanWorkout(activeWorkout),
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString()
    })
    setActiveWorkout(null)
    setSaved(true)
    if (onSaved) onSaved()
    setTimeout(() => setSaved(false), 2000)
  }

  if (!activeWorkout && viewGroup) {
    return (
      <MuscleGroupPage
        group={viewGroup}
        onBack={() => setViewGroup(null)}
        onStartDraft={(draft) => {
          setActiveWorkout(draft)
          setViewGroup(null)
        }}
        onStart={(g) => {
          setActiveWorkout({ title: g, date: todayISO(), muscleGroups: [g], exercises: [] })
          setViewGroup(null)
        }}
      />
    )
  }

  if (!activeWorkout) {
    const picked = draftMuscleGroups
    const startLabel =
      picked.length === 0 ? 'Start workout' : `Start ${picked.length > 2 ? `${picked[0]} +${picked.length - 1}` : picked.join(' + ')}`

    return (
      <div className="fill">
        <div className="hw-label">{saved ? 'Workout saved' : 'What are you training?'}</div>

        <div className="pick-grid">
          {MUSCLE_GROUPS.map((g) => {
            const order = picked.indexOf(g)
            const on = order >= 0
            const style = GROUP_STYLE[g] || { colour: '#ea672f' }
            return (
              <div className="pick" key={g} style={{ '--mg': style.colour }}>
                <button type="button" className={`pick-btn${on ? ' on' : ''}`} onClick={() => toggleDraftGroup(g)} aria-pressed={on}>
                  <span className="pick-led" />
                  <span className="pick-ico"><MuscleIcon name={g} size={30} /></span>
                  <span className="pick-name">{g}</span>
                  <span className="pick-sub">{on ? (order === 0 ? 'main' : `extra ${order}`) : lastTrained(lastDone[g])}</span>
                </button>
                <button type="button" className="pick-hist" onClick={() => setViewGroup(g)} aria-label={`${g}: history and research sessions`}>
                  History
                </button>
              </div>
            )
          })}
        </div>

        <button className="btn btn-primary" onClick={startWorkout}>
          {startLabel}
        </button>
      </div>
    )
  }

  const canEnd = canSaveWorkout(activeWorkout)

  return (
    <WorkoutEditor
      workout={activeWorkout}
      setWorkout={setActiveWorkout}
      footer={
        <button className="btn btn-primary" disabled={!canEnd} onClick={handleEnd}>
          End workout &amp; save
        </button>
      }
    />
  )
}
