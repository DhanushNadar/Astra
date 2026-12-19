'use client';

import LineChart from '@/components/LineChart';
import Schematic from '@/components/Schematic';
import { Explainer, Impact, Meter, Timeline } from '@/components/Panels';
import { NORMAL_RATE, SCENARIOS } from '@/lib/engine';
import { useSimulation } from '@/lib/useSimulation';

export default function Page() {
  const { snap, pickScenario, toggleRun, reset, toggleAuto, respondNow, startDemo, stopDemo } = useSimulation();
  const { analysis: a, sample: s, points } = snap;

  const state = !a || a.warmup ? 'learning' : a.verdict;
  const first = a?.findings[0];
  const extra = a && a.findings.length > 1 ? ` Plus ${a.findings.length - 1} more finding${a.findings.length > 2 ? 's' : ''}.` : '';

  const headline = {
    learning: 'Learning the plant baseline',
    normal: 'Operating normally',
    fault: 'Machine fault',
    attack: 'Suspected cyber attack',
  }[state];

  const sub =
    state === 'learning'
      ? 'Astra is watching commands, sensor readings and network traffic to learn what normal looks like.'
      : state === 'normal'
        ? 'Commands, sensor readings and network traffic all match the learned baseline.'
        : state === 'fault'
          ? `${first?.title}. ${first?.detail} This looks mechanical, not a cyber attack.${extra}`
          : `${first?.title}. ${first?.detail}${extra}`;

  const alarm = state === 'attack' ? 'critical' : state === 'fault' ? 'warning' : null;
  const floodAlarm = a?.findings.some((f) => f.id === 'flood') ? 'critical' : null;
  const threatTone = (a?.threat ?? 0) > 0 ? 'critical' : 'none';
  const healthTone = (a?.health ?? 100) < 40 ? 'critical' : (a?.health ?? 100) < 80 ? 'warning' : 'none';

  const col = <K extends keyof (typeof points)[number]>(k: K) => points.map((p) => p[k] as number);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="logo">
          <span className="logo-mark" aria-hidden="true">A</span>
          Astra
        </div>
        <span className="tag">Simulated plant, no real equipment connected</span>
        <div className="spacer" />
        <span className="byline">Concept prototype for Thermax InnoMax 2.0</span>
        <button type="button" className="btn" onClick={toggleRun}>{snap.running ? 'Pause' : 'Resume'}</button>
        <button type="button" className="btn" onClick={reset}>Reset</button>
      </header>

      {snap.caption && <p className="caption" role="status">{snap.caption}</p>}

      <section className={`verdict verdict-${state}`} aria-live="polite">
        <div>
          <h1 className="verdict-title">{headline}</h1>
          <p className="verdict-sub">{sub}</p>
        </div>
        <div className="verdict-meters">
          <Meter label="Cyber threat score" value={a?.threat ?? 0} tone={threatTone} />
          <Meter label="Machine health" value={a?.health ?? 100} tone={healthTone} />
          {a && a.failureRisk > 0 && <Meter label="Bearing failure risk" value={a.failureRisk} tone="warning" />}
          {!snap.autoResponse && snap.pendingResponse && (
            <button type="button" className="btn btn-onstrip" onClick={respondNow}>Respond now</button>
          )}
        </div>
      </section>

      <div className="workspace">
        <aside className="rail" aria-label="Demo controls">
          <button type="button" className="btn btn-primary btn-block" onClick={snap.demoActive ? stopDemo : startDemo}>
            {snap.demoActive ? 'Stop guided demo' : 'Run guided demo'}
          </button>
          <p className="fine">A 50 second walkthrough: a rogue device, a spoofed command, then a real machine fault.</p>

          <h2 className="rail-title">Inject a scenario</h2>
          <ul className="scenarios">
            {SCENARIOS.map((sc) => (
              <li key={sc.id}>
                <button type="button" className="scn" aria-pressed={snap.scenario === sc.id} onClick={() => pickScenario(sc.id)}>
                  <strong>{sc.label}</strong>
                  <span>{sc.hint}</span>
                </button>
              </li>
            ))}
          </ul>

          <label className="switch-row">
            <input type="checkbox" role="switch" checked={snap.autoResponse} onChange={toggleAuto} />
            <span>
              <strong>Auto-response</strong>
              <span>Isolate the device or reset the pump about 2 seconds after an alert.</span>
            </span>
          </label>

          <p className="fine">
            These controls exist only for the demo. Astra never sees which scenario is active. It works only from
            sensor readings and network activity.
          </p>
        </aside>

        <main className="center">
          <section className="panel" aria-labelledby="plant-h">
            <h2 id="plant-h" className="panel-title">Plant overview</h2>
            <div className="schematic-scroll">
              <Schematic sample={s} analysis={a} scenario={snap.scenario} running={snap.running} />
            </div>
          </section>

          <div className="charts">
            <LineChart title="Pump current" unit="A" yMin={0} yMax={6} alarm={alarm}
              series={[{ label: 'Measured', values: col('current') }, { label: 'Expected for command', values: col('expCurrent'), dashed: true }]} />
            <LineChart title="Pump vibration" unit="g" yMin={0} yMax={3} alarm={alarm}
              series={[{ label: 'Measured', values: col('vibration') }, { label: 'Expected for command', values: col('expVibration'), dashed: true }]} />
            <LineChart title="Pump power" unit="kW" yMin={0} yMax={1} alarm={alarm}
              series={[{ label: 'Measured', values: col('power') }, { label: 'Expected for command', values: col('expPower'), dashed: true }]} />
            <LineChart title="Network messages" unit="per second" decimals={0} yMin={0} yMax={300} alarm={floodAlarm}
              series={[{ label: 'Measured', values: col('msgRate') }, { label: 'Normal rate', values: points.map(() => NORMAL_RATE), dashed: true }]} />
          </div>
        </main>

        <div className="side">
          <Timeline events={snap.events} />
          <Impact analysis={a} sample={s} />
          <Explainer analysis={a} sample={s} />
        </div>
      </div>

      <footer className="foot">
        <p>
          The plant is simulated in your browser. Detection here uses physics-residual and rule-based checks on the readings.
          The hardware prototype adds ESP32 sensor nodes, MQTT and trained anomaly models. Incident timing, energy and CO₂
          figures are illustrative values from the simulation.
        </p>
      </footer>
    </div>
  );
}
