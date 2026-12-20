import { useState } from 'react'
import { formatMoney } from '../api'
import type { DailyFlowPoint, FlowDistribution } from '../types'

const CATEGORY_COLORS = ['#0f766e', '#2563eb', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b']

interface DonutSlice {
  label: string
  value: number
  color: string
  meta?: string
}

function SvgDonut({
  slices,
  centerValue,
  centerLabel,
}: {
  slices: DonutSlice[]
  centerValue: string
  centerLabel: string
}) {
  const total = slices.reduce((acc, s) => acc + s.value, 0)
  const radius = 56
  const strokeWidth = 18
  const circumference = 2 * Math.PI * radius
  let cumulative = 0

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
      <svg width="150" height="150" viewBox="0 0 150 150" style={{ flexShrink: 0 }}>
        <circle
          cx="75"
          cy="75"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          slices.map((s) => {
            if (s.value <= 0) return null
            const pct = s.value / total
            const dash = pct * circumference
            const offset = -cumulative * circumference
            cumulative += pct
            return (
              <circle
                key={s.label}
                cx="75"
                cy="75"
                r={radius}
                fill="none"
                stroke={s.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                transform="rotate(-90 75 75)"
              />
            )
          })}
        <text x="75" y="71" textAnchor="middle" fontSize="17" fontWeight="700" fill="#0f172a">
          {centerValue}
        </text>
        <text x="75" y="89" textAnchor="middle" fontSize="10.5" fill="#64748b">
          {centerLabel}
        </text>
      </svg>

      <div style={{ flex: 1, minWidth: 180, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {slices.length === 0 || total === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No activity recorded yet.</div>
        ) : (
          slices.map((s) => {
            const pct = Math.round((s.value / total) * 100)
            return (
              <div key={s.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12.5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: 'inline-block', flexShrink: 0 }} />
                  <span style={{ color: '#334155', fontWeight: 500 }}>{s.label}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {s.meta && <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>{s.meta}</span>}
                  <strong>{pct}%</strong>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export function DistributionCharts({
  dailyFlow,
  distribution,
  currency,
  canSeeMoney,
}: {
  dailyFlow: DailyFlowPoint[]
  distribution: FlowDistribution
  currency: string
  canSeeMoney: boolean
}) {
  const [mode, setMode] = useState<'all' | 'stock' | 'sales'>('all')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const width = 760
  const height = 250
  const padLeft = 44
  const padRight = 24
  const padTop = 20
  const padBottom = 34
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  const maxStock = Math.max(
    10,
    ...dailyFlow.map((d) => Math.max(d.stock_in, d.stock_out, d.sales_units)),
  )
  const maxSalesValue = Math.max(
    100,
    ...dailyFlow.map((d) => (canSeeMoney ? d.sales_amount ?? 0 : d.sales_units)),
  )

  const stepW = dailyFlow.length > 0 ? plotW / dailyFlow.length : plotW
  const barW = Math.max(5, Math.min(14, stepW * 0.28))

  const salesPoints = dailyFlow
    .map((d, i) => {
      const cx = padLeft + i * stepW + stepW / 2
      const val = canSeeMoney ? (d.sales_amount ?? 0) : d.sales_units
      const y = padTop + plotH - (val / maxSalesValue) * plotH
      return `${cx},${y}`
    })
    .join(' ')

  const salesAreaPoints =
    dailyFlow.length > 0
      ? `${padLeft + stepW / 2},${padTop + plotH} ${salesPoints} ${
          padLeft + (dailyFlow.length - 1) * stepW + stepW / 2
        },${padTop + plotH}`
      : ''

  const activePoint = hoverIdx !== null ? dailyFlow[hoverIdx] : null

  const stockSlices: DonutSlice[] = [
    {
      label: 'Stock In',
      value: distribution.stock_in_total,
      color: '#10b981',
      meta: `${distribution.stock_in_total.toLocaleString()} units`,
    },
    {
      label: 'Stock Out',
      value: distribution.stock_out_total,
      color: '#ef4444',
      meta: `${distribution.stock_out_total.toLocaleString()} units`,
    },
    {
      label: 'Sales Units',
      value: distribution.sales_units_total,
      color: '#2563eb',
      meta: `${distribution.sales_units_total.toLocaleString()} units`,
    },
  ]

  const categorySalesSlices: DonutSlice[] = distribution.sales_by_category.map((c, idx) => ({
    label: c.category,
    value: canSeeMoney && c.amount !== null ? c.amount : c.units,
    color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
    meta: canSeeMoney && c.amount !== null ? formatMoney(c.amount, currency) : `${c.units} units`,
  }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 16 }}>
      {/* Main 15-day Graphical Distribution */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div>
            <h3 className="card-title">Sales, Stock In &amp; Stock Out Distribution (Last 15 Days)</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Hover over any day to inspect exact inbound units, outbound dispatches, and wholesale sales
            </div>
          </div>
          <div className="tabs">
            <button type="button" className={`tab-btn ${mode === 'all' ? 'active' : ''}`} onClick={() => setMode('all')}>
              Combined
            </button>
            <button type="button" className={`tab-btn ${mode === 'stock' ? 'active' : ''}`} onClick={() => setMode('stock')}>
              Stock In / Out
            </button>
            <button type="button" className={`tab-btn ${mode === 'sales' ? 'active' : ''}`} onClick={() => setMode('sales')}>
              Sales Only
            </button>
          </div>
        </div>

        {/* Legend + Hover Readout */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
            {mode !== 'sales' && (
              <>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: '#10b981' }} />
                  Stock In ({distribution.stock_in_total.toLocaleString()} units)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: '#ef4444' }} />
                  Stock Out ({distribution.stock_out_total.toLocaleString()} units)
                </span>
              </>
            )}
            {mode !== 'stock' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 12, height: 3, borderRadius: 2, background: '#2563eb' }} />
                Sales {canSeeMoney && distribution.sales_amount_total !== null
                  ? `(${formatMoney(distribution.sales_amount_total, currency)})`
                  : `(${distribution.sales_units_total} units)`}
              </span>
            )}
          </div>

          <div
            style={{
              fontSize: 12,
              background: '#f8fafc',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: '4px 10px',
              minHeight: 28,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {activePoint ? (
              <>
                <strong className="mono">{activePoint.label}</strong>
                <span style={{ color: '#059669' }}>In: +{activePoint.stock_in}</span>
                <span style={{ color: '#dc2626' }}>Out: -{activePoint.stock_out}</span>
                <span style={{ color: '#2563eb' }}>
                  Sales: {activePoint.sales_units} units
                  {canSeeMoney && activePoint.sales_amount !== null
                    ? ` (${formatMoney(activePoint.sales_amount, currency)})`
                    : ''}
                </span>
              </>
            ) : (
              <span style={{ color: 'var(--text-muted)' }}>Hover a bar column for daily breakdown</span>
            )}
          </div>
        </div>

        <div style={{ width: '100%', overflowX: 'auto' }}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', minWidth: 580, height: 'auto', display: 'block' }}
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padTop + plotH * (1 - t)
              const axisVal = mode === 'sales'
                ? Math.round(maxSalesValue * t)
                : Math.round(maxStock * t)
              return (
                <g key={t}>
                  <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                  <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                    {mode === 'sales' && canSeeMoney ? `$${axisVal}` : axisVal}
                  </text>
                </g>
              )
            })}

            {/* Sales Area & Line (drawn behind bars when combined, or solo bars when sales-only) */}
            {mode === 'all' && salesAreaPoints && (
              <>
                <polygon points={salesAreaPoints} fill="rgba(37, 99, 235, 0.10)" />
                <polyline
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  points={salesPoints}
                />
              </>
            )}

            {dailyFlow.map((d, i) => {
              const slotX = padLeft + i * stepW
              const cx = slotX + stepW / 2
              const inH = (d.stock_in / maxStock) * plotH
              const outH = (d.stock_out / maxStock) * plotH
              const salesVal = canSeeMoney ? (d.sales_amount ?? 0) : d.sales_units
              const salesBarH = (salesVal / maxSalesValue) * plotH
              const salesDotY = padTop + plotH - salesBarH
              const isHovered = hoverIdx === i

              return (
                <g
                  key={d.date}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={slotX}
                    y={padTop}
                    width={stepW}
                    height={plotH}
                    fill={isHovered ? 'rgba(15, 23, 42, 0.04)' : 'transparent'}
                  />

                  {mode !== 'sales' && (
                    <>
                      <rect
                        x={cx - barW - 1.5}
                        y={padTop + plotH - inH}
                        width={barW}
                        height={Math.max(inH, d.stock_in > 0 ? 3 : 0)}
                        rx={3}
                        fill="#10b981"
                        opacity={isHovered ? 1 : 0.88}
                      />
                      <rect
                        x={cx + 1.5}
                        y={padTop + plotH - outH}
                        width={barW}
                        height={Math.max(outH, d.stock_out > 0 ? 3 : 0)}
                        rx={3}
                        fill="#ef4444"
                        opacity={isHovered ? 1 : 0.88}
                      />
                    </>
                  )}

                  {mode === 'sales' && (
                    <rect
                      x={cx - barW}
                      y={padTop + plotH - salesBarH}
                      width={barW * 2}
                      height={Math.max(salesBarH, salesVal > 0 ? 3 : 0)}
                      rx={4}
                      fill="#2563eb"
                      opacity={isHovered ? 1 : 0.88}
                    />
                  )}

                  {mode === 'all' && salesVal > 0 && (
                    <circle cx={cx} cy={salesDotY} r={isHovered ? 5 : 3.5} fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
                  )}

                  {/* X-axis label (every 2nd day on dense screens, or all if hovered) */}
                  {(i % 2 === 0 || isHovered) && (
                    <text
                      x={cx}
                      y={height - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={isHovered ? '700' : '400'}
                      fill={isHovered ? '#0f172a' : '#64748b'}
                    >
                      {d.label}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
      </div>

      {/* Two Donut Distribution Cards */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Stock In vs. Stock Out &amp; Sales Volume</h3>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Net Stock: {distribution.stock_in_total - distribution.stock_out_total >= 0 ? '+' : ''}
              {(distribution.stock_in_total - distribution.stock_out_total).toLocaleString()} units
            </span>
          </div>
          <SvgDonut
            slices={stockSlices}
            centerValue={(distribution.stock_in_total + distribution.stock_out_total).toLocaleString()}
            centerLabel="Total Moved"
          />
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {distribution.stock_in_by_type.map((it) => (
              <span key={`in-${it.type}`} className="badge badge-success">
                +{it.units} {it.type.replace('_', ' ')}
              </span>
            ))}
            {distribution.stock_out_by_type.map((ot) => (
              <span key={`out-${ot.type}`} className="badge badge-danger">
                -{ot.units} {ot.type.replace('_', ' ')}
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Sales Distribution by Category</h3>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {distribution.sales_units_total.toLocaleString()} total units sold
            </span>
          </div>
          <SvgDonut
            slices={categorySalesSlices}
            centerValue={
              canSeeMoney && distribution.sales_amount_total !== null
                ? formatMoney(distribution.sales_amount_total, currency)
                : String(distribution.sales_units_total)
            }
            centerLabel={canSeeMoney ? 'Gross Sales' : 'Units Sold'}
          />
        </div>
      </div>
    </div>
  )
}
