import { Analysis, Sample, Scenario, Status } from '@/lib/engine';

type NodeProps = {
  x: number; y: number; w: number; h: number;
  title: string; lines: string[]; status: Status; label?: string; dashed?: boolean; brand?: boolean;
};

const STATUS_LABEL: Record<Status, string> = { ok: 'Normal', warning: 'Warning', critical: 'Critical' };

function Node({ x, y, w, h, title, lines, status, label, dashed, brand }: NodeProps) {
  const cls = `node node-${status}${dashed ? ' node-dashed' : ''}`;
  return (
    <g className={cls}>
      <rect x={x} y={y} width={w} height={h} rx="5" className="node-box" />
      {brand && <rect x={x} y={y} width="6" height={h} className="node-brand" />}
      <text x={x + (brand ? 18 : 12)} y={y + 22} className="node-title">{title}</text>
      {lines.map((l, i) => (
        <text key={i} x={x + (brand ? 18 : 12)} y={y + 42 + i * 17} className="node-line">{l}</text>
      ))}
      <text x={x + w - 10} y={y + h - 10} textAnchor="end" className="node-status">{label ?? STATUS_LABEL[status]}</text>
    </g>
  );
}

export default function Schematic({
  sample, analysis, scenario, running,
}: { sample: Sample | null; analysis: Analysis | null; scenario: Scenario; running: boolean }) {
  const has = (id: string) => analysis?.findings.some((f) => f.id === id) ?? false;
  const warmup = analysis?.warmup ?? true;

  const pumpStatus: Status = has('mismatch') ? 'critical' : has('bearing') ? 'warning' : 'ok';
  const switchStatus: Status = has('flood') ? 'critical' : 'ok';
  const rogueShown = scenario === 'rogue';
  const rogueBlocked = (sample?.blocked.length ?? 0) > 0;
  const rogueStatus: Status = rogueBlocked ? 'ok' : 'critical';

  const cmd = sample ? Math.round(sample.speedCmd) : 60;
  const est = analysis ? Math.round(analysis.estSpeed) : 60;
  const anim = running ? 'flow' : '';

  return (
    <svg viewBox="0 0 680 350" className="schematic" role="img"
      aria-label="Plant network diagram showing the controller, pump, boiler, network switch, Astra gateway and any rogue device">
      {/* links */}
      <g className="links">
        <line x1="206" y1="72" x2="262" y2="158" className={`link ${anim}`} />
        <line x1="474" y1="72" x2="418" y2="158" className={`link ${anim}`} />
        <line x1="226" y1="268" x2="288" y2="202" className={`link ${anim} ${pumpStatus === 'critical' ? 'link-hot' : ''}`} />
        <line x1="454" y1="268" x2="392" y2="202" className={`link ${anim}`} />
        {rogueShown && (
          <line x1="340" y1="262" x2="340" y2="202"
            className={rogueBlocked ? 'link link-blocked' : `link link-hot ${anim}`} />
        )}
      </g>

      <Node x={16} y={20} w={190} h={88} title="PLC-01" lines={['Controller', 'Sends pump commands']} status="ok" />
      <Node x={474} y={20} w={190} h={88} title="Astra gateway" lines={['Reads traffic and sensors', warmup ? 'Learning the baseline' : 'Watching']} status="ok" brand label={warmup ? 'Learning' : 'Active'} />
      <Node x={255} y={146} w={170} h={56} title="Network switch" lines={[]} status={switchStatus} label={sample ? `${sample.msgRate} msg/s` : undefined} />
      <Node x={16} y={236} w={210} h={102} title="Pump-01"
        lines={[`Command says ${cmd}%`, `Sensors imply ${est}%`, sample ? `${sample.current.toFixed(1)} A, ${sample.vibration.toFixed(2)} g` : '']}
        status={pumpStatus} />
      <Node x={454} y={236} w={210} h={102} title="Boiler-01"
        lines={[sample ? `${sample.boilerTemp.toFixed(1)} °C` : '', sample ? `${sample.pressure.toFixed(2)} bar` : '']}
        status="ok" />
      {rogueShown && (
        <Node x={255} y={262} w={170} h={76} title="esp32-rogue"
          lines={[rogueBlocked ? 'Blocked by Astra' : 'Not in asset inventory']}
          status={rogueStatus} label={rogueBlocked ? 'Isolated' : 'Critical'} dashed />
      )}
    </svg>
  );
}
