import { useEffect, useState } from 'react'
import { listExercises, exerciseHistory, updateExerciseCategory, CATEGORIES } from '../db'
import { usePaged, Pager } from './Pager'

function formatDate(iso) {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function ExercisesByCategory() {
  const [exercises, setExercises] = useState([])
  const [category, setCategory] = useState(null)
  const [selectedExercise, setSelectedExercise] = useState(null)
  const [history, setHistory] = useState([])
  const past = usePaged(history, 4)
  const inCategory = usePaged(exercises.filter((x) => x.category === category), 6)

  useEffect(() => {
    refreshExercises()
  }, [])

  async function refreshExercises() {
    setExercises(await listExercises())
  }

  useEffect(() => {
    if (!selectedExercise) return
    exerciseHistory(selectedExercise.id).then((entries) =>
      setHistory(entries.slice().sort((a, b) => new Date(b.date) - new Date(a.date)))
    )
  }, [selectedExercise])

  async function changeCategory(exercise, newCategory) {
    await updateExerciseCategory(exercise.id, newCategory)
    await refreshExercises()
  }

  // ---- Exercise history detail ----
  if (selectedExercise) {
    return (
      <div className="fill">
        <div className="detail-head">
          <button type="button" className="key" aria-label={`Back to ${category}`} onClick={() => { setSelectedExercise(null); setHistory([]) }}>‹</button>
          <div className="detail-title">{selectedExercise.name}</div>
        </div>
        {history.length === 0 ? (
          <div className="empty-state"><p>No history yet for this exercise.</p></div>
        ) : (
          <div className="card list-card">
            {past.items.map((entry, i) => (
              <div className="list-row" key={i}>
                <div className="list-main">
                  <b>{formatDate(entry.date)}</b>
                  <span>{entry.sets.map((x) => `${x.reps}×${x.weight}`).join('  ')}</span>
                </div>
              </div>
            ))}
          </div>
        )}
        <Pager {...past} />
      </div>
    )
  }

  // ---- Exercises within a category ----
  if (category) {
    return (
      <div className="fill">
        <div className="detail-head">
          <button type="button" className="key" aria-label="Back to body parts" onClick={() => setCategory(null)}>‹</button>
          <div className="detail-title">{category}</div>
        </div>
        {inCategory.items.length === 0 ? (
          <div className="empty-state"><p>No exercises tagged {category} yet.</p></div>
        ) : (
          <div className="card list-card">
            {inCategory.items.map((x) => (
              <div key={x.id} className="list-row">
                <button type="button" className="list-main link" onClick={() => setSelectedExercise(x)}>
                  <b>{x.name}</b>
                </button>
                <select aria-label={`Body part for ${x.name}`} value={x.category} onChange={(ev) => changeCategory(x, ev.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}
        <Pager {...inCategory} />
      </div>
    )
  }

  // ---- Body part sections ----
  return (
    <div className="part-grid">
      {CATEGORIES.map((c) => {
        const count = exercises.filter((x) => x.category === c).length
        return (
          <button key={c} className="part-key" onClick={() => setCategory(c)}>
            <b>{c}</b>
            <span>{count} exercise{count !== 1 ? 's' : ''}</span>
          </button>
        )
      })}
    </div>
  )
}
