import { MAX_POINTS } from '@/lib/useSimulation';

export interface Series { label: string; values: number[]; dashed?: boolean; tone?: 'ink' | 'steel' | 'alarm' }

const W = 300;
const H = 96;

export default function LineChart({
  title, unit, series, decimals = 2, yMin, yMax, alarm,
}: {
  title: string; unit: string; series: Series[]; decimals?: number;
  yMin?: number; yMax?: number; alarm?: 'warning' | 'critical' | null;
}) {
  const all = series.flatMap((s) => s.values);
  const lo = yMin ?? Math.min(0, ...all);
  let hi = yMax ?? Math.max(0.1, ...all) * 1.12;
  if (hi - lo < 0.001) hi = lo + 1;

  const pts = (vals: number[]) =>
    vals.map((v, i) => {
      const x = ((MAX_POINTS - vals.length + i) / (MAX_POINTS - 1)) * W;
      const y = H - ((v - lo) / (hi - lo)) * H;
      return `${x.toFixed(1)},${Math.min(H, Math.max(0, y)).toFixed(1)}`;
    }).join(' ');

  const main = series[0];
  const latest = main.values.length ? main.values[main.values.length - 1] : null;
  const mainColor = alarm === 'critical' ? 'var(--crit)' : alarm === 'warning' ? 'var(--warn-ink)' : 'var(--ink)';

  return (
    <figure className="chart">
      <figcaption className="chart-head">
        <span className="chart-title">{title}</span>
        <span className="chart-value" style={{ color: mainColor }}>
          {latest === null ? '–' : latest.toFixed(decimals)} <span className="chart-unit">{unit}</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`${title} over the last ${MAX_POINTS} seconds`}>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="grid-line" vectorEffect="non-scaling-stroke" />
        ))}
        {series.map((s, i) => (
          <polyline
            key={s.label}
            points={pts(s.values)}
            fill="none"
            strokeWidth={i === 0 ? 2.2 : 1.6}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            stroke={i === 0 ? mainColor : 'var(--steel)'}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <div className="legend">
        {series.map((s, i) => (
          <span key={s.label} className="legend-item">
            <i className={s.dashed ? 'swatch dashed' : 'swatch'} style={{ background: i === 0 ? mainColor : 'var(--steel)' }} />
            {s.label}
          </span>
        ))}
      </div>
    </figure>
  );
}
