import { useState } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { CHART } from '../theme'
import { MUSCLE_GROUPS } from '../db'
import { groupSeries, verdict } from '../liftStats'
import { TYPES, TYPE_INFO, TYPE_COLOUR, MAX_SESSION_SETS } from '../research'
import { EXPERIENCE, proteinRange } from '../bodyStats'
import { usePaged, Pager } from './Pager'

const short = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const kfmt = (v) => (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : v)

function Tip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null
  const row = payload[0].payload
  return (
    <div className="pt-tip">
      <div className="pt-tip-date">{label}</div>
      <div>You: {row.actual.toLocaleString('en-GB')} kg · {row.sets} sets · about {row.medianReps} reps · {row.intensity}%</div>
      {row.optimal ? <div>Target: {row.optimal.toLocaleString('en-GB')} kg · {row.optimalSets} sets</div> : null}
      {row.perBodyweight ? <div>Top lift {row.perBodyweight} x body weight</div> : null}
    </div>
  )
}

// One chart on screen: pick the muscle and the type of workout.
export function TypeCharts({ data, group, setGroup, stats, factor }) {
  const [type, setType] = useState('Heavy')
  const info = TYPE_INFO[type]
  const colour = TYPE_COLOUR[type]
  const { rows, optimal, optimalSets, hasLifts } = groupSeries(data.workouts, data.exercises, group, type, stats, factor)
  const chart = rows.map((r) => ({ ...r, label: short(r.date) }))
  const last = rows[rows.length - 1]
  const say = verdict(type, rows, group)

  return (
    <div className="fill">
      <div className="pt-pick">
        <select aria-label="Muscle group" value={group} onChange={(e) => setGroup(e.target.value)}>
          {MUSCLE_GROUPS.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <div className="seg three small">
          {TYPES.map((t) => (
            <button key={t} className={type === t ? 'active' : ''} onClick={() => setType(t)}>{t}</button>
          ))}
        </div>
      </div>

      <div className="card pt-card">
        <div className="pt-goal">
          Aim: {optimalSets} sets, {info.reps[0]} to {info.reps[1]} reps, {info.intensity[0]} to {info.intensity[1]}% of max
          {optimal ? `, about ${optimal.toLocaleString('en-GB')} kg` : ''}
        </div>
        <div className="screen pt-screen">
          {!hasLifts ? (
            <div className="pt-empty">No {group.toLowerCase()} lifts logged yet.</div>
          ) : rows.length < 2 ? (
            <div className="pt-empty">
              {rows.length === 0 ? `No ${type.toLowerCase()} ${group.toLowerCase()} workouts yet.` : 'One workout so far. The chart starts with two.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: CHART.axis, fontSize: 10 }} axisLine={{ stroke: CHART.grid }} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fill: CHART.axis, fontSize: 10 }} axisLine={false} tickLine={false} width={34} tickFormatter={kfmt} domain={[(min) => Math.max(0, Math.floor((Math.min(min, optimal || min) * 0.85) / 100) * 100), (max) => Math.ceil((Math.max(max, optimal || max) * 1.1) / 100) * 100]} />
                <Tooltip content={<Tip />} />
                <Line type="linear" dataKey="optimal" name="Target" stroke={CHART.text} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="actual" name="You" stroke={colour} strokeWidth={2.5} dot={{ r: 3, fill: colour, stroke: 'none' }} activeDot={{ r: 5 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        <div className="pt-metrics">
          <div className="metric-box">
            <div className="label">Sets</div>
            <div className="value">{last ? last.sets : '—'}</div>
            <div className="pt-target">aim {optimalSets}</div>
          </div>
          <div className="metric-box">
            <div className="label">Reps</div>
            <div className="value">{last ? last.medianReps : '—'}</div>
            <div className="pt-target">{info.reps[0]} to {info.reps[1]}</div>
          </div>
          <div className="metric-box">
            <div className="label">Intensity</div>
            <div className="value">{last ? `${last.intensity}%` : '—'}</div>
            <div className="pt-target">{info.intensity[0]} to {info.intensity[1]}%</div>
          </div>
        </div>
        <div className="pt-verdict">{say || (last ? `Latest ${type.toLowerCase()} workout ${short(last.date)}.` : 'Solid line: your kg lifted. Dashed line: the target.')}</div>
      </div>
    </div>
  )
}

// Your stats and the variables that set the target, a page at a time.
export function TargetSetup({ group, stats, onChange, targets }) {
  const pages = [{ key: 'stats' }, ...(targets ? targets.items.map((i) => ({ key: i.key, item: i })) : []), { key: 'keep' }]
  const view = usePaged(pages, 1)
  const page = view.items[0]
  const protein = proteinRange(stats.weightKg)

  return (
    <div className="fill">
      <div className="card setup-card">
        {page.key === 'stats' && (
          <>
            <div className="pt-label">Your stats</div>
            <div className="pt-stats">
              <div className="field">
                <label htmlFor="st-age">Age</label>
                <input id="st-age" type="number" inputMode="numeric" defaultValue={stats.age} onBlur={(e) => onChange({ age: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="st-kg">Weight (kg)</label>
                <input id="st-kg" type="number" inputMode="decimal" placeholder="e.g. 80" defaultValue={stats.weightKg ?? ''} onBlur={(e) => onChange({ weightKg: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="st-exp">Lifting for</label>
                <select id="st-exp" value={stats.experience} onChange={(e) => onChange({ experience: e.target.value })}>
                  {EXPERIENCE.map((x) => (
                    <option key={x.id} value={x.id}>{x.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="st-freq">Sessions a week</label>
                <select id="st-freq" value={stats.sessionsPerWeek || ''} onChange={(e) => onChange({ sessionsPerWeek: e.target.value || null })}>
                  <option value="">From your log</option>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>{n} a week</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="pt-note">
              {protein ? `Protein for muscle: about ${protein[0]} to ${protein[1]} g a day. ` : 'Add your weight for a protein range. '}
              Target sets now x{targets ? targets.factor : 1} for {group.toLowerCase()} (most {MAX_SESSION_SETS.Volume} a session).
            </div>
          </>
        )}
        {page.item && (
          <>
            <div className="pt-label">What sets your {group.toLowerCase()} target</div>
            <div className="pt-var-top">
              <span className="pt-var-name">{page.item.label}</span>
              <span className="pt-var-val">{page.item.value} · x{page.item.effect}</span>
            </div>
            <div className="pt-var-src">from {page.item.source}</div>
            <div className="pt-var-note">{page.item.note}</div>
          </>
        )}
        {page.key === 'keep' && targets && (
          <>
            <div className="pt-label">Also keep in mind</div>
            <ul className="mgp-why">
              {targets.keep.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      <Pager {...view} />
    </div>
  )
}
