export interface ChartSeries {
  name: string
  color: string
  data: [number, number][]
}

/**
 * Lightweight SVG timeseries (line or bars) replacing ECharts for the single
 * usage chart: same series, axis ticks and hover titles, no chart library.
 */
export function UsageChart({ series, type, height = 280, formatValue, formatTick, formatTime }: {
  series: ChartSeries[]
  type: 'line' | 'bar'
  height?: number
  formatValue: (v: number) => string
  formatTick: (ts: number) => string
  formatTime: (ts: number) => string
}) {
  const w = 720
  const h = height
  const padL = 56
  const padR = 12
  const padT = 12
  const padB = 28
  const points = series.flatMap((s) => s.data)
  if (!points.length) return <div style={{ height }} />
  const minX = Math.min(...points.map((p) => p[0]))
  const maxX = Math.max(...points.map((p) => p[0]))
  const maxY = Math.max(...points.map((p) => p[1]), 1)
  const x = (ts: number) => padL + (maxX === minX ? 0.5 : (ts - minX) / (maxX - minX)) * (w - padL - padR)
  const y = (v: number) => padT + (1 - v / maxY) * (h - padT - padB)
  const ticksY = [0, 0.25, 0.5, 0.75, 1].map((f) => maxY * f)
  const n = series[0]?.data.length ?? 0
  const tickIdx = [...new Set([0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4), n - 1])].filter((i) => i >= 0)
  const barW = Math.max(2, ((w - padL - padR) / Math.max(n, 1)) * 0.7)

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full" role="img" aria-label={series.map((s) => s.name).join(', ')}>
      {ticksY.map((v) => (
        <g key={v}>
          <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} className="stroke-kumo-hairline" strokeWidth="1" />
          <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" className="fill-kumo-subtle">{formatValue(v)}</text>
        </g>
      ))}
      {tickIdx.map((i) => {
        const ts = series[0].data[i][0]
        return (
          <text key={i} x={x(ts)} y={h - 8} textAnchor="middle" fontSize="11" className="fill-kumo-subtle">{formatTick(ts)}</text>
        )
      })}
      {series.map((s) =>
        type === 'bar' ? (
          <g key={s.name} fill={s.color}>
            {s.data.map(([ts, v]) => (
              <rect key={ts} x={x(ts) - barW / 2} y={y(v)} width={barW} height={Math.max(0, y(0) - y(v))} rx="2">
                <title>{`${formatTime(ts)} · ${s.name}: ${formatValue(v)}`}</title>
              </rect>
            ))}
          </g>
        ) : (
          <g key={s.name}>
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              strokeLinejoin="round"
              points={s.data.map(([ts, v]) => `${x(ts)},${y(v)}`).join(' ')}
            />
            {s.data.map(([ts, v]) => (
              <circle key={ts} cx={x(ts)} cy={y(v)} r="6" fill="transparent">
                <title>{`${formatTime(ts)} · ${s.name}: ${formatValue(v)}`}</title>
              </circle>
            ))}
          </g>
        ),
      )}
    </svg>
  )
}
