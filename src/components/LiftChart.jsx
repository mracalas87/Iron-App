import { useEffect, useState } from 'react'
import { CHART } from '../theme'
import { ResponsiveContainer, ComposedChart, Bar, Cell, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { dailyVolume, syncRunsFromGarminCache } from '../db'
import { readActivityHistory } from '../activityHistory'

// Bar colours by kind of lifting day (see loadType.js). Blue is kept for the run line.
const TYPE_COLOURS = { Heavy: CHART.heavy, Volume: CHART.volume, Mixed: CHART.teal }
const NO_TYPE_COLOUR = CHART.axis

function formatDateShort(iso) {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

// Last 30 days: kg lifted per day (coloured by heavy, volume or mixed) and run distance.
export default function LiftChart({ refreshKey, bare = false }) {
  const [volumeData, setVolumeData] = useState([])

  useEffect(() => {
    syncRunsFromGarminCache()
      .then(() => dailyVolume(30))
      .then((data) => {
        // swims and rides come from Garmin (kept on the phone); several in a day add up
        const byDay = new Map()
        for (const a of readActivityHistory()) {
          const row = byDay.get(a.date) || { swimKm: 0, rideKm: 0 }
          if (a.kind === 'swim') row.swimKm += a.km
          if (a.kind === 'ride') row.rideKm += a.km
          byDay.set(a.date, row)
        }
        setVolumeData(
          data.map((d) => {
            const x = byDay.get(d.date) || {}
            return {
              ...d,
              label: formatDateShort(d.date),
              rideKm: x.rideKm ? Math.round(x.rideKm * 10) / 10 : null,
              swimM: x.swimKm ? Math.round(x.swimKm * 1000) : null
            }
          })
        )
      })
  }, [refreshKey])

  const hasLifts = volumeData.some((d) => d.volume > 0)
  const hasRuns = volumeData.some((d) => d.runKm != null)
  const hasRides = volumeData.some((d) => d.rideKm != null)
  const hasSwims = volumeData.some((d) => d.swimM != null)
  const hasKm = hasRuns || hasRides

  return (
    <>
        {(hasLifts || hasKm || hasSwims) && (
          <div className={bare ? undefined : 'card'} style={{ overflow: 'hidden' }}>
            {!bare && (
              <div style={{ fontSize: 12, color: 'var(--chalk-dim)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Last 30 days
              </div>
            )}
            <div className="chart-legend">
              {['Heavy', 'Volume', 'Mixed']
                .filter((t) => volumeData.some((d) => d.volume > 0 && d.loadType === t))
                .map((t) => (
                  <span key={t}>
                    <span style={{ color: TYPE_COLOURS[t] }}>■</span> {t}
                  </span>
                ))}
              {volumeData.some((d) => d.volume > 0 && !d.loadType) && (
                <span>
                  <span style={{ color: NO_TYPE_COLOUR }}>■</span> Other
                </span>
              )}
              {hasRuns && (
                <span>
                  <span style={{ color: CHART.run }}>━</span> Run km
                </span>
              )}
              {hasRides && (
                <span>
                  <span style={{ color: CHART.ride }}>━</span> Bike km
                </span>
              )}
              {hasSwims && (
                <span>
                  <span style={{ color: CHART.swim }}>━</span> Swim m
                </span>
              )}
            </div>
            <ResponsiveContainer width="100%" height={180}>
              <ComposedChart data={volumeData} margin={{ top: 8, right: hasKm ? 0 : 8, left: 0, bottom: 8 }}>
                <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: CHART.axis, fontSize: 10 }}
                  axisLine={{ stroke: CHART.grid }}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  yAxisId="kg"
                  tick={{ fill: CHART.axis, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={36}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : v)}
                />
                {hasSwims && <YAxis yAxisId="m" orientation="right" hide domain={[0, (max) => Math.max(500, Math.ceil(max * 1.1))]} />}
                {hasKm && (
                  <YAxis
                    yAxisId="km"
                    orientation="right"
                    tick={{ fill: CHART.axis, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={30}
                    domain={[0, (max) => Math.max(5, Math.ceil(max))]}
                  />
                )}
                <Tooltip
                  contentStyle={{ background: CHART.tipBg, border: `1px solid ${CHART.grid}`, borderRadius: 8 }}
                  labelStyle={{ color: CHART.text }}
                  cursor={{ fill: CHART.text, opacity: 0.06 }}
                  formatter={(value, name, item) => {
                    if (name === 'runKm') return [`${value} km`, 'Run']
                    if (name === 'rideKm') return [`${value} km`, 'Bike']
                    if (name === 'swimM') return [`${value} m`, 'Swim']
                    const p = item && item.payload
                    const detail = p && p.loadType ? ` · ${p.loadType}, median ${p.medianReps} reps, ${p.intensity}% of your best` : ''
                    return [`${Number(value).toLocaleString()} kg${detail}`, 'Lifted']
                  }}
                />
                <Bar yAxisId="kg" dataKey="volume" fill={CHART.volume} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                  {volumeData.map((d) => (
                    <Cell key={d.date} fill={TYPE_COLOURS[d.loadType] || NO_TYPE_COLOUR} />
                  ))}
                </Bar>
                {hasRides && (
                  <Line
                    yAxisId="km"
                    dataKey="rideKm"
                    type="monotone"
                    stroke={CHART.ride}
                    strokeWidth={2}
                    connectNulls
                    dot={{ r: 3, fill: CHART.ride, stroke: CHART.tipBg, strokeWidth: 1 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                )}
                {hasSwims && (
                  <Line
                    yAxisId="m"
                    dataKey="swimM"
                    type="monotone"
                    stroke={CHART.swim}
                    strokeWidth={2}
                    connectNulls
                    dot={{ r: 3, fill: CHART.swim, stroke: CHART.tipBg, strokeWidth: 1 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                )}
                {hasRuns && (
                  <Line
                    yAxisId="km"
                    dataKey="runKm"
                    type="monotone"
                    stroke={CHART.run}
                    strokeWidth={2}
                    connectNulls
                    dot={{ r: 3, fill: CHART.run, stroke: CHART.tipBg, strokeWidth: 1 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
    </>
  )
}
