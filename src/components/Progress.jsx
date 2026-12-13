import { useEffect, useState } from 'react'
import { CHART } from '../theme'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Dot } from 'recharts'
import { listExercises, listWorkouts, exerciseHistory, sessionMetrics } from '../db'
import { TypeCharts, TargetSetup } from './ProgressTypes'
import { readStats, saveStats } from '../bodyStats'
import { buildTargets } from '../targets'
import { usePaged, Pager } from './Pager'

const formatDateShort = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function PRDot(props) {
  const { cx, cy, payload } = props
  if (!payload.isPR) return null
  return <Dot cx={cx} cy={cy} r={4} fill={CHART.volume} stroke="none" />
}

export default function Progress() {
  const [view, setView] = useState('charts')
  const [data, setData] = useState(null)
  const [group, setGroup] = useState(null)
  const [stats, setStats] = useState(readStats)
  const [targets, setTargets] = useState(null)

  useEffect(() => {
    let live = true
    Promise.all([listWorkouts(), listExercises()]).then(([workouts, exercises]) => {
      if (!live) return
      setData({ workouts, exercises })
      // open on the muscle trained most recently
      const recent = workouts.find((w) => (w.muscleGroups || []).length)
      setGroup((recent && recent.muscleGroups[0]) || 'Chest')
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!data || !group) return
    let live = true
    buildTargets(group, stats, data.workouts).then((t) => live && setTargets(t))
    return () => {
      live = false
    }
  }, [data, group, stats])

  if (!data || !group) return <div className="empty-state"><p>Loading…</p></div>

  return (
    <div className="fill">
      <div className="seg three small">
        <button className={view === 'charts' ? 'active' : ''} onClick={() => setView('charts')}>Types</button>
        <button className={view === 'exercise' ? 'active' : ''} onClick={() => setView('exercise')}>Exercise</button>
        <button className={view === 'setup' ? 'active' : ''} onClick={() => setView('setup')}>Targets</button>
      </div>
      {view === 'charts' && <TypeCharts data={data} group={group} setGroup={setGroup} stats={stats} factor={targets ? targets.factor : 1} />}
      {view === 'exercise' && <SingleExercise exercises={data.exercises} />}
      {view === 'setup' && <TargetSetup group={group} stats={stats} targets={targets} onChange={(patch) => setStats(saveStats(patch))} />}
    </div>
  )
}

function SingleExercise({ exercises }) {
  const [selected, setSelected] = useState(null)
  const [rows, setRows] = useState([])
  const [metric, setMetric] = useState('est1RM')
  const list = usePaged(exercises, 7)

  useEffect(() => {
    if (!selected) return
    exerciseHistory(selected.id).then((sessions) => {
      let best = 0
      setRows(
        sessions.map((s) => {
          const { volume, best1RM } = sessionMetrics(s)
          const isPR = best1RM > best
          if (isPR) best = best1RM
          return { date: formatDateShort(s.date), est1RM: Math.round(best1RM * 10) / 10, volume, isPR }
        })
      )
    })
  }, [selected])

  if (!selected) {
    if (!exercises.length) return <div className="empty-state"><p>Log a few sessions first, then progress charts appear here.</p></div>
    return (
      <div className="fill">
        <div className="card list-card">
          {list.items.map((e) => (
            <button key={e.id} className="list-row" onClick={() => setSelected(e)}>
              <div className="list-main"><b>{e.name}</b></div>
              <span className="list-side">{e.category}</span>
            </button>
          ))}
        </div>
        <Pager {...list} />
      </div>
    )
  }

  const latest = rows[rows.length - 1]
  const first = rows[0]
  const change = latest && first ? Math.round((latest.est1RM - first.est1RM) * 10) / 10 : 0

  return (
    <div className="fill">
      <div className="detail-head">
        <button type="button" className="key" aria-label="Back to all exercises" onClick={() => { setSelected(null); setRows([]) }}>‹</button>
        <div className="detail-title">{selected.name}</div>
      </div>
      {rows.length < 2 ? (
        <div className="empty-state"><p>Need at least 2 sessions to chart a trend.</p></div>
      ) : (
        <div className="card pt-card">
          <div className="seg small">
            <button className={metric === 'est1RM' ? 'active' : ''} onClick={() => setMetric('est1RM')}>Est. max</button>
            <button className={metric === 'volume' ? 'active' : ''} onClick={() => setMetric('volume')}>Volume</button>
          </div>
          <div className="screen pt-screen">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: CHART.axis, fontSize: 10 }} axisLine={{ stroke: CHART.grid }} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fill: CHART.axis, fontSize: 10 }} axisLine={false} tickLine={false} width={36} tickFormatter={(v) => (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : v)} />
                <Tooltip contentStyle={{ background: CHART.tipBg, border: `1px solid ${CHART.grid}`, borderRadius: 8 }} labelStyle={{ color: CHART.text }} itemStyle={{ color: CHART.run }} />
                <Line type="monotone" dataKey={metric} stroke={CHART.run} strokeWidth={2.5} dot={metric === 'est1RM' ? <PRDot /> : false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="metric-grid">
            <div className="metric-box">
              <div className="label">Est. max now</div>
              <div className="value">{latest.est1RM} kg</div>
            </div>
            <div className="metric-box">
              <div className="label">Since first log</div>
              <div className="value">{change >= 0 ? '+' : ''}{change} kg</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
