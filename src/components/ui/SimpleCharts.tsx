import React from 'react';

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

export const BarChart: React.FC<{
  data: ChartDatum[];
  height?: number;
  valueFormatter?: (v: number) => string;
  primaryColor?: string;
  secondaryColor?: string;
  emptyLabel?: string;
}> = ({
  data,
  height = 170,
  valueFormatter = (v) => String(Math.round(v)),
  primaryColor = 'var(--heimdal-primary)',
  secondaryColor = 'var(--heimdal-accent)',
  emptyLabel = 'No records in selected range',
}) => {
  if (data.length === 0) {
    return (
      <div className="h-[140px] flex items-center justify-center rounded-lg border border-dashed border-outline-variant text-body-sm text-on-surface-variant">
        {emptyLabel}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0))
  );

  return (
    <div className="w-full overflow-x-auto">
      <div
        className="min-w-[260px] flex items-end gap-2 pt-4 pb-1"
        style={{ height }}
        role="img"
        aria-label="Bar chart"
      >
        {data.map((d, idx) => {
          const pct = Math.max(4, Math.round((d.value / maxVal) * 100));
          const secPct =
            typeof d.secondaryValue === 'number'
              ? Math.max(4, Math.round((d.secondaryValue / maxVal) * 100))
              : null;
          return (
            <div
              key={`${d.label}-${idx}`}
              className="flex-1 min-w-[28px] h-full flex flex-col items-center justify-end gap-1.5 group"
              title={`${d.label}: ${valueFormatter(d.value)}${
                typeof d.secondaryValue === 'number'
                  ? ` / ${valueFormatter(d.secondaryValue)}`
                  : ''
              }`}
            >
              <span className="font-mono text-[10px] text-on-surface-variant tabular-nums opacity-85 group-hover:opacity-100">
                {valueFormatter(d.value)}
              </span>
              <div className="w-full flex-1 flex items-end justify-center gap-1 px-0.5">
                <div
                  className="w-full max-w-[26px] rounded-t transition-all duration-300"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: d.color || primaryColor,
                  }}
                />
                {secPct !== null && (
                  <div
                    className="w-full max-w-[18px] rounded-t transition-all duration-300 opacity-80"
                    style={{
                      height: `${secPct}%`,
                      backgroundColor: secondaryColor,
                    }}
                  />
                )}
              </div>
              <span className="font-mono text-[10px] text-on-surface-variant truncate max-w-full">
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const LineTrendChart: React.FC<{
  data: ChartDatum[];
  height?: number;
  stroke?: string;
  valueFormatter?: (v: number) => string;
  emptyLabel?: string;
}> = ({
  data,
  height = 160,
  stroke = 'var(--heimdal-primary)',
  valueFormatter = (v) => String(Math.round(v)),
  emptyLabel = 'No trend data recorded yet',
}) => {
  if (data.length === 0) {
    return (
      <div className="h-[140px] flex items-center justify-center rounded-lg border border-dashed border-outline-variant text-body-sm text-on-surface-variant">
        {emptyLabel}
      </div>
    );
  }

  const width = 480;
  const padX = 18;
  const padY = 18;
  const minVal = Math.min(...data.map((d) => d.value));
  const maxVal = Math.max(...data.map((d) => d.value));
  const span = Math.max(1, maxVal - minVal);

  const coords = data.map((d, i) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (i / (data.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((d.value - minVal) / span) * (height - padY * 2);
    return { x, y, ...d };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x},${height - padY} L ${coords
          .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
          .join(' L ')} L ${coords[coords.length - 1].x},${height - padY} Z`
      : '';

  return (
    <div className="w-full flex flex-col gap-1.5">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        role="img"
        aria-label="Trend line chart"
      >
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="var(--heimdal-outline-variant)"
          strokeWidth="1"
        />
        {areaPath && (
          <path d={areaPath} fill={stroke} fillOpacity="0.12" />
        )}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle cx={c.x} cy={c.y} r="4" fill={stroke} />
            <title>{`${c.label}: ${valueFormatter(c.value)}`}</title>
          </g>
        ))}
      </svg>
      <div className="flex items-center justify-between gap-2 px-1">
        {data.map((d, i) => (
          <span
            key={`${d.label}-${i}`}
            className="font-mono text-[10px] text-on-surface-variant truncate tabular-nums"
          >
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
};

export const DonutChart: React.FC<{
  segments: { label: string; value: number; color: string }[];
  centerLabel?: string;
  centerValue?: string;
  valueFormatter?: (v: number) => string;
}> = ({
  segments,
  centerLabel = 'Total',
  centerValue,
  valueFormatter = (v) => String(Math.round(v)),
}) => {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="relative w-28 h-28 shrink-0">
        <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90" role="img" aria-label="Breakdown donut chart">
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke="var(--heimdal-surface-highest)"
            strokeWidth="12"
          />
          {total > 0 &&
            segments.map((seg, idx) => {
              const frac = Math.max(0, seg.value) / total;
              const dashLen = frac * circumference;
              const dashOffset = -cumulative * circumference;
              cumulative += frac;
              return (
                <circle
                  key={`${seg.label}-${idx}`}
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="12"
                  strokeDasharray={`${dashLen} ${circumference}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="font-mono text-[10px] uppercase text-on-surface-variant">{centerLabel}</span>
          <span className="font-mono text-sm font-semibold text-on-surface tabular-nums truncate max-w-full">
            {centerValue ?? valueFormatter(total)}
          </span>
        </div>
      </div>
      <div className="flex-1 min-w-0 w-full flex flex-col gap-1.5">
        {segments.length === 0 || total === 0 ? (
          <span className="text-body-sm text-on-surface-variant">No data recorded yet.</span>
        ) : (
          segments.map((seg, idx) => {
            const pct = Math.round((seg.value / Math.max(1, total)) * 100);
            return (
              <div key={`${seg.label}-${idx}`} className="flex items-center justify-between gap-2 text-body-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="text-on-surface truncate">{seg.label}</span>
                </div>
                <span className="font-mono text-[11px] text-on-surface-variant tabular-nums shrink-0">
                  {valueFormatter(seg.value)} · {pct}%
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
