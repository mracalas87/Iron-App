import { useEffect, useState } from 'react'
import { CHART } from '../theme'
import { ResponsiveContainer, ComposedChart, BarChart, Bar, Cell, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { dailyVolume, syncRunsFromGarminCache } from '../db'
import { readActivityHistory } from '../activityHistory'

// Bar colours by kind of lifting day (see loadType.js).
const TYPE_COLOURS = { Heavy: CHART.heavy, Volume: CHART.volume, Mixed: CHART.teal }
const NO_TYPE_COLOUR = CHART.axis

const tipStyle = { background: CHART.tipBg, border: `1px solid ${CHART.grid}`, borderRadius: 8 }

function formatDateShort(iso) {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

// One small chart for one kind of cardio, on its own scale: a bar for each day it was done.
function CardioChart({ title, data, dataKey, colour, unit, total }) {
  const max = Math.max(...data.map((d) => d[dataKey] || 0))
  return (
    <div className="cardio-chart">
      <div className="cardio-head">
        <span style={{ color: colour }}>■ {title}</span>
        <span>{total}</span>
      </div>
      <ResponsiveContainer width="100%" height={84}>
        <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: CHART.axis, fontSize: 9 }} axisLine={{ stroke: CHART.grid }} tickLine={false} interval="preserveStartEnd" minTickGap={30} />
          <YAxis
            tick={{ fill: colour, fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            width={40}
            tickCount={3}
            tickFormatter={(v) => `${v}${unit}`}
            domain={[0, unit === 'm' ? Math.max(500, Math.ceil(max / 100) * 100) : Math.max(5, Math.ceil(max))]}
          />
          <Tooltip contentStyle={tipStyle} labelStyle={{ color: CHART.text }} cursor={{ fill: CHART.text, opacity: 0.06 }} formatter={(value) => [`${value} ${unit}`, title]} />
          <Bar dataKey={dataKey} fill={colour} radius={[2, 2, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

const sum = (data, key) => data.reduce((s, d) => s + (d[key] || 0), 0)
const count = (data, key) => data.filter((d) => d[key] != null).length
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// Last 30 days: kg lifted per day (coloured by heavy, volume or mixed), then a small chart each for running, biking and swimming.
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
  if (!hasLifts && !hasRuns && !hasRides && !hasSwims) return null

  return (
    <div className={bare ? undefined : 'card'} style={{ overflow: 'hidden' }}>
      {!bare && <div className="dim-label">Last 30 days</div>}

      {hasLifts && (
        <div className="cardio-chart">
          <div className="cardio-head">
            <span>Lifting (kg)</span>
            <span className="chart-legend" style={{ margin: 0 }}>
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
            </span>
          </div>
          <ResponsiveContainer width="100%" height={130}>
            <ComposedChart data={volumeData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: CHART.axis, fontSize: 9 }} axisLine={{ stroke: CHART.grid }} tickLine={false} interval="preserveStartEnd" minTickGap={30} />
              <YAxis tick={{ fill: CHART.axis, fontSize: 10 }} axisLine={false} tickLine={false} width={40} tickCount={4} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : v)} />
              <Tooltip
                contentStyle={tipStyle}
                labelStyle={{ color: CHART.text }}
                cursor={{ fill: CHART.text, opacity: 0.06 }}
                formatter={(value, name, item) => {
                  const p = item && item.payload
                  const detail = p && p.loadType ? ` · ${p.loadType}, median ${p.medianReps} reps, ${p.intensity}% of your best` : ''
                  return [`${Number(value).toLocaleString()} kg${detail}`, 'Lifted']
                }}
              />
              <Bar dataKey="volume" fill={CHART.volume} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                {volumeData.map((d) => (
                  <Cell key={d.date} fill={TYPE_COLOURS[d.loadType] || NO_TYPE_COLOUR} />
                ))}
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {hasRuns && (
        <CardioChart title="Run" data={volumeData} dataKey="runKm" colour={CHART.run} unit="km" total={`${Math.round(sum(volumeData, 'runKm') * 10) / 10} km · ${plural(count(volumeData, 'runKm'), 'run', 'runs')}`} />
      )}
      {hasRides && (
        <CardioChart title="Bike" data={volumeData} dataKey="rideKm" colour={CHART.ride} unit="km" total={`${Math.round(sum(volumeData, 'rideKm') * 10) / 10} km · ${plural(count(volumeData, 'rideKm'), 'ride', 'rides')}`} />
      )}
      {hasSwims && (
        <CardioChart title="Swim" data={volumeData} dataKey="swimM" colour={CHART.swim} unit="m" total={`${sum(volumeData, 'swimM').toLocaleString('en-GB')} m · ${plural(count(volumeData, 'swimM'), 'swim', 'swims')}`} />
      )}
    </div>
  )
}
