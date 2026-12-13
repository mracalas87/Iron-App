import { useEffect, useState } from 'react'
import { CHART } from '../theme'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import LiftChart from './LiftChart'
import MuscleHeatmap from './MuscleHeatmap'
import SportIcon from './Icons'
import Panel from './Panel'
import { useGarmin } from '../useGarmin'
import { buildReport } from '../report'
import { getVitals, round } from '../vitals'
import { syncRunsFromGarminCache } from '../db'

const tooltipStyle = { background: CHART.tipBg, border: `1px solid ${CHART.grid}`, borderRadius: 8 }

const firstSentence = (s) => (s ? s.split(/(?<=\.)\s/)[0] : s)

function timeAgo(iso) {
  if (!iso) return ''
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 2) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

const shortDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const fmtSwim = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${round(km, 1)} km`)

// What was done in the last 30 days, one icon and figure for each kind that has any.
function Last30Chips({ last30, size = 15 }) {
  if (!last30) return 'Lifting and running'
  const items = [
    last30.lifts > 0 && ['Lift', `${last30.lifts} ${last30.lifts === 1 ? 'lift' : 'lifts'}`],
    last30.runKm > 0 && ['Run', `${last30.runKm} km`],
    last30.swimKm > 0 && ['Swim', fmtSwim(last30.swimKm)],
    last30.rideKm > 0 && ['Ride', `${last30.rideKm} km`]
  ].filter(Boolean)
  if (!items.length) return 'Nothing logged in the last 30 days'
  return items.map(([kind, text]) => (
    <span key={kind} className="stat-chip">
      <SportIcon kind={kind} size={size} /> {text}
    </span>
  ))
}

// Six lamps from worst (1) to best (6), lit up to the current level.
const LAMPS = ['#ff4d3d', '#ff7a2f', '#ffb02e', '#e6d03a', '#8ed94a', '#3fd07a']
function Meter({ label, word, level }) {
  return (
    <div className="meter">
      <div className="meter-label">{label}</div>
      <div className="meter-word">{word || '—'}</div>
      <div className="meter-lamps">
        {LAMPS.map((c, i) => (
          <span key={c} className={`lamp${level != null && i < level ? ' lit' : ''}`} style={{ '--lamp': c }} />
        ))}
      </div>
    </div>
  )
}

function Readout({ label, value, unit, sub }) {
  return (
    <div className="readout">
      <div className="readout-label">{label}</div>
      <div className="readout-value">
        {value ?? '—'}
        {value != null && unit ? <span className="unit">{unit}</span> : null}
      </div>
      <div className="readout-sub">{sub || ' '}</div>
    </div>
  )
}

// What still needs to come up in the next 7 days: the lift block, then each run, ride and swim. Tap a line for the detail.
function NextSeven({ week }) {
  const [openRow, setOpenRow] = useState(null)
  if (!week) return null
  return (
    <div className="card week-card">
      <div className="week-head">
        <span className="hw-label">Next 7 days</span>
        <span className="week-range">
          {shortDate(week.from)} to {shortDate(week.to)}
        </span>
      </div>

      <div className="lift-block">
        {week.lifts.map((l) => (
          <div key={l.name} className={`lift-key${l.done ? ' done' : ''}${l.next ? ' next' : ''}`}>
            <span className="lift-led" />
            {l.name}
          </div>
        ))}
      </div>

      <div className="screen week-screen">
        {week.items.map((it, i) => (
          <div key={it.kind + it.date + i}>
            <button className={`week-row${it.done ? ' done' : ''}`} onClick={() => setOpenRow(openRow === i ? null : i)}>
              <span className="week-check">{it.done ? '✓' : ''}</span>
              <SportIcon kind={it.kind} size={16} />
              <span className="week-title">
                {it.title}
                {it.hold && !it.done ? <span className="week-hold">HOLD</span> : null}
              </span>
              <span className="week-dist">{it.dist}</span>
              <span className="week-by">{it.done ? 'done' : it.by}</span>
            </button>
            {openRow === i && <div className="week-detail">{it.detail}</div>}
          </div>
        ))}
        {week.items.length === 0 && <div className="week-detail">Nothing planned.</div>}
      </div>
      <div className="week-totals">
        <span>Run {week.totals.run} km</span>
        <span>Bike {week.totals.ride} km</span>
        <span>Swim {week.totals.swim ? `${week.totals.swim.toLocaleString('en-GB')} m` : 'none'}</span>
      </div>
      <div className="week-note">{week.note}</div>
    </div>
  )
}

function Trend({ title, data, dataKey, color, domain }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="dim-label">{title}</div>
      <div className="screen">
        <ResponsiveContainer width="100%" height={110}>
          <LineChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: CHART.axis, fontSize: 10 }} axisLine={{ stroke: CHART.grid }} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={{ fill: CHART.axis, fontSize: 11 }} axisLine={false} tickLine={false} width={28} domain={domain} />
            <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: CHART.text }} itemStyle={{ color }} />
            <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} dot={{ r: 2 }} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

function KeyCard({ onSave }) {
  const [value, setValue] = useState('')
  return (
    <div className="card">
      <div className="dim-label">Connect Garmin</div>
      <div className="field" style={{ marginBottom: 10 }}>
        <input type="password" placeholder="Garmin access key" value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <button className="btn btn-primary" disabled={!value.trim()} onClick={() => onSave(value)}>
        Save
      </button>
    </div>
  )
}

export default function Home({ activeWorkout, onOpenLog, resetTick }) {
  const garmin = useGarmin()
  const [open, setOpen] = useState(null) // which panel is open: 'today' | 'month' | 'details' | null
  const [stats, setStats] = useState(null)
  const idle = !activeWorkout // recompute after a workout is saved

  // Close the open panel and return to the top.
  const goHome = () => {
    setOpen(null)
    document.querySelector('.app-content')?.scrollTo({ top: 0 })
  }
  // Tapping the Home tab while already on Home does the same.
  useEffect(() => {
    if (resetTick) goHome()
  }, [resetTick])

  // Recompute whenever Garmin data changes or a workout has just been saved.
  useEffect(() => {
    let live = true
    syncRunsFromGarminCache()
      .then(() => buildReport())
      .then((s) => live && setStats(s))
    return () => {
      live = false
    }
  }, [garmin.data, idle])

  const v = getVitals(garmin.data)
  const hasData = v.hasData
  const chart = v.dates.map((date, i) => ({
    label: shortDate(date),
    hrv: v.hrv.values[i],
    rhr: v.restingHR.values[i],
    sleep: v.sleepHours.values[i] != null ? round(v.sleepHours.values[i], 1) : null
  }))
  const advice = stats?.advice
  const reasonsLine = stats ? [...stats.reasons, ...(advice?.reasons || [])].slice(0, 2).join(' · ') : ''
  const normal = stats?.trend?.normal || {}
  const monthSummary = (
    <span className="chips-inline">
      <Last30Chips last30={stats?.last30} />
    </span>
  )

  const todayPreview =
    stats && hasData ? (
      <div className="today-preview">
        <div className="screen meters">
          <Meter label="Recovery" word={stats.status} level={stats.level} />
          <Meter label="Training" word={advice.zone} level={advice.level} />
        </div>
        <div className="today-line">{advice.headline}</div>
      </div>
    ) : null

  return (
    <div>
      <div className="home-top">
        <span className="hw-label">{garmin.data?.fetchedAt ? `Synced ${timeAgo(garmin.data.fetchedAt)}` : 'Not synced yet'}</span>
        <button className="refresh-btn" onClick={garmin.refresh} disabled={garmin.loading || !garmin.accessKey}>
          {garmin.loading ? 'Refreshing…' : '↻ Refresh'}
        </button>
      </div>
      {garmin.error && <div className="err-line">{garmin.error}</div>}
      {!garmin.accessKey && !hasData && <KeyCard onSave={garmin.saveKey} />}

      {activeWorkout && (
        <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={onOpenLog}>
          Resume workout
        </button>
      )}

      {!open && stats?.warning && <div className="warn-strip">{stats.warning}</div>}

      <div className="bento">
        <Panel id="today" icon="today" title="Today" summary={hasData ? advice?.headline : 'Tap Refresh to load your Garmin data'} preview={todayPreview} open={open} onToggle={setOpen} onHome={goHome}>
          {stats && hasData ? (
            <>
              <div className="screen meters">
                <Meter label="Recovery" word={stats.status} level={stats.level} />
                <Meter label="Training" word={advice.zone} level={advice.level} />
              </div>
              <div className="advice">
                <div className="advice-headline">{advice.headline}</div>
                {advice.plan && <div className="advice-line"><span>Plan</span> {advice.plan}</div>}
                {advice.strength && <div className="advice-line"><SportIcon kind="Lift" /> {advice.liftBrief || firstSentence(advice.strength)}</div>}
                {advice.run && <div className="advice-line"><SportIcon kind="Run" /> {firstSentence(advice.run)}</div>}
                {advice.swim && <div className="advice-line"><SportIcon kind="Swim" /> {firstSentence(advice.swim)}</div>}
                {stats.trend && stats.trend.level !== 'steady' && (
                  <div className={`trend-line ${stats.trend.level}`}><span>Trend</span> {stats.trend.summary}</div>
                )}
                {reasonsLine && <div className="advice-why">{reasonsLine}</div>}
              </div>
            </>
          ) : (
            <div className="dim-text">Tap Refresh to load your Garmin data.</div>
          )}
        </Panel>

        {!open && (
          <div className="readouts">
            <Readout label="HRV" value={round(v.hrv.latest)} unit="ms" sub={normal.hrv ? `norm ${round(normal.hrv)}` : ''} />
            <Readout label="Rest HR" value={round(v.restingHR.latest)} unit="bpm" sub={normal.rhr ? `norm ${round(normal.rhr)}` : ''} />
            <Readout label="Sleep" value={v.sleepHours.latest != null ? round(v.sleepHours.latest, 1) : null} unit="h" sub={v.sleepHours.avg != null ? `avg ${round(v.sleepHours.avg, 1)}` : ''} />
            <Readout label="VO2 max" value={stats?.vo2?.garmin ?? null} sub={stats?.vo2?.score ? `score ${stats.vo2.score}` : ''} />
          </div>
        )}

        {!open && stats && (
          <div className="bento-wide">
            <NextSeven week={stats.week} />
          </div>
        )}

        <Panel id="month" icon="month" title="Last 30 days" summary={monthSummary} open={open} onToggle={setOpen} onHome={goHome}>
          <div className="chips-row">
            <Last30Chips last30={stats?.last30} size={18} />
          </div>
          <div className="screen">
            <LiftChart refreshKey={idle} bare />
          </div>
        </Panel>

        {stats && hasData && (
          <Panel id="details" icon="details" title="Detailed look" summary="Vitals, trends, muscles" open={open} onToggle={setOpen} onHome={goHome}>
            {stats.vitalRows.length > 0 && (
              <div>
                <div className="dim-label">Vitals</div>
                {stats.vitalRows.map((row) => (
                  <div className="vital-row" key={row.name}>
                    <div>
                      <div className="name">{row.name}</div>
                      {row.detail && <div className="detail">{row.detail}</div>}
                    </div>
                    <div className="figure">
                      <div>{row.figure}</div>
                      {row.trend.text && <div style={{ fontSize: 11, color: row.trend.color, marginTop: 2 }}>{row.trend.text}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <Trend title="HRV (ms)" data={chart} dataKey="hrv" color={CHART.run} domain={['dataMin - 8', 'dataMax + 8']} />
              <Trend title="Resting HR (bpm)" data={chart} dataKey="rhr" color={CHART.volume} domain={['dataMin - 3', 'dataMax + 3']} />
              <Trend title="Sleep (h)" data={chart} dataKey="sleep" color={CHART.teal} domain={[0, 'dataMax + 1']} />
            </div>

            <MuscleHeatmap />

            <div style={{ marginTop: 14 }}>
              <div className="dim-label">Advice in full</div>
              {advice.plan && <div className="detail-line"><span>Plan</span> {advice.plan}</div>}
              {advice.strength && <div className="detail-line"><span>Lift</span> {advice.strength}</div>}
              {advice.run && <div className="detail-line"><span>Run</span> {advice.run}</div>}
              {advice.tip && <div className="detail-line">{advice.tip}</div>}
              {stats.notes.map((n) => (
                <div className="detail-line" key={n}>{n}</div>
              ))}
              <div className="basis">
                {stats.basis} Rules: sleep 7h or more (AASM/SRS 2015), multi-day HRV and resting-HR trends (Plews 2013), a week of
                running over 1.5x your recent average (Gabbett 2016), hard days followed by easy ones (convention). Not medical advice.
              </div>
            </div>

            <button className="btn-ghost" style={{ color: 'var(--danger)', display: 'block', margin: '12px auto 0' }} onClick={garmin.forgetKey}>
              Forget access key
            </button>
          </Panel>
        )}
      </div>
    </div>
  )
}
