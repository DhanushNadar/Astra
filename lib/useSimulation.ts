'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Analysis, Detector, FindingId, Plant, SCENARIOS, Sample, Scenario,
} from './engine';

export const MAX_POINTS = 40;

export interface Point {
  current: number; expCurrent: number;
  vibration: number; expVibration: number;
  power: number; expPower: number;
  boilerTemp: number;
  msgRate: number;
}

export type EventKind = 'sim' | 'detect' | 'alert' | 'response' | 'resolved';
export interface TimelineEvent { id: number; time: string; kind: EventKind; text: string }

export interface Snap {
  running: boolean;
  scenario: Scenario;
  points: Point[];
  sample: Sample | null;
  analysis: Analysis | null;
  events: TimelineEvent[];
  autoResponse: boolean;
  caption: string | null;
  demoActive: boolean;
  pendingResponse: boolean;
}

const RESPONSES: Record<FindingId, { text: string; run: (p: Plant) => void }> = {
  rogue: { text: 'Device esp32-rogue isolated at its switch port. Pump returned to its safe speed.', run: (p) => p.isolateRogue() },
  mismatch: { text: 'Pump put into a safe state and the controller session reset.', run: (p) => p.resetPump() },
  flood: { text: 'Rate limit applied at the gateway.', run: (p) => p.rateLimit() },
  bearing: { text: 'Maintenance work order created: inspect the pump-01 bearing.', run: () => {} },
};

const DEMO = [
  { at: 0, scenario: 'normal' as Scenario, caption: 'Step 1 of 4. Normal operation. Astra learns the plant baseline.' },
  { at: 9, scenario: 'rogue' as Scenario, caption: 'Step 2 of 4. A rogue device joins the network and sends the pump a command.' },
  { at: 21, scenario: 'spoof' as Scenario, caption: 'Step 3 of 4. The command path is spoofed: the controller says 60% but the pump really runs at 100%.' },
  { at: 34, scenario: 'bearing' as Scenario, caption: 'Step 4 of 4. A real bearing fault. Similar symptoms, different cause, so no cyber alert is raised.' },
];
const DEMO_END = 48;
const DEMO_DONE = 'Demo complete. Pick any scenario yourself, or switch auto-response off to respond manually.';

const clock = () => new Date().toLocaleTimeString('en-GB');

const initial: Snap = {
  running: true, scenario: 'normal', points: [], sample: null, analysis: null, events: [],
  autoResponse: true, caption: null, demoActive: false, pendingResponse: false,
};

export function useSimulation() {
  const plant = useRef(new Plant());
  const det = useRef(new Detector());
  const points = useRef<Point[]>([]);
  const events = useRef<TimelineEvent[]>([]);
  const evId = useRef(0);
  const tickN = useRef(0);
  const active = useRef<Set<FindingId>>(new Set());
  const responded = useRef<Set<FindingId>>(new Set());
  const pending = useRef<{ id: FindingId; due: number }[]>([]);
  const demo = useRef({ on: false, sec: 0 });
  const caption = useRef<string | null>(null);
  const auto = useRef(true);
  const last = useRef<{ s: Sample; a: Analysis } | null>(null);
  const scenarioRef = useRef<Scenario>('normal');
  const titles = useRef<Partial<Record<FindingId, string>>>({});

  const [running, setRunning] = useState(true);
  const [snap, setSnap] = useState<Snap>(initial);

  const publish = useCallback((isRunning: boolean) => {
    setSnap({
      running: isRunning,
      scenario: scenarioRef.current,
      points: [...points.current],
      sample: last.current?.s ?? null,
      analysis: last.current?.a ?? null,
      events: [...events.current],
      autoResponse: auto.current,
      caption: caption.current,
      demoActive: demo.current.on,
      pendingResponse: [...active.current].some((id) => !responded.current.has(id)),
    });
  }, []);

  const addEvent = useCallback((kind: EventKind, text: string) => {
    evId.current += 1;
    events.current = [{ id: evId.current, time: clock(), kind, text }, ...events.current].slice(0, 60);
  }, []);

  const execute = useCallback((id: FindingId) => {
    if (responded.current.has(id)) return;
    RESPONSES[id].run(plant.current);
    responded.current.add(id);
    addEvent('response', RESPONSES[id].text);
  }, [addEvent]);

  const applyScenario = useCallback((sc: Scenario, announce = true) => {
    plant.current.setScenario(sc);
    scenarioRef.current = sc;
    if (announce) {
      const meta = SCENARIOS.find((x) => x.id === sc)!;
      addEvent('sim', sc === 'normal' ? 'Simulation reset to normal operation.' : `Injected: ${meta.label.toLowerCase()}. ${meta.hint}.`);
    }
  }, [addEvent]);

  const tick = useCallback(() => {
    tickN.current += 1;

    if (demo.current.on) {
      demo.current.sec += 1;
      const step = DEMO.find((d) => d.at === demo.current.sec);
      if (step) { applyScenario(step.scenario); caption.current = step.caption; }
      if (demo.current.sec >= DEMO_END) { demo.current.on = false; caption.current = DEMO_DONE; }
    }

    const s = plant.current.step();
    const a = det.current.evaluate(s);

    const now = new Set(a.findings.map((f) => f.id));
    for (const f of a.findings) {
      titles.current[f.id] = f.title;
      if (!active.current.has(f.id)) {
        // newest event is listed first, so add the alert before the detection it follows from
        addEvent('alert', f.kind === 'attack' ? 'Alert sent to the plant engineer and security console.' : 'Maintenance alert sent to the plant engineer.');
        addEvent('detect', `${f.title}. ${f.detail}`);
        if (auto.current) pending.current.push({ id: f.id, due: tickN.current + 2 });
      }
    }
    for (const id of active.current) {
      if (!now.has(id)) {
        responded.current.delete(id);
        addEvent('resolved', `Cleared: ${(titles.current[id] ?? 'finding').toLowerCase()}.${a.findings.length ? '' : ' Plant is back to normal.'}`);
      }
    }
    active.current = now;

    pending.current = pending.current.filter((p) => {
      if (!now.has(p.id)) return false;
      if (tickN.current >= p.due) { execute(p.id); return false; }
      return true;
    });

    points.current = [...points.current, {
      current: s.current, expCurrent: a.expectedCurrent,
      vibration: s.vibration, expVibration: a.expectedVibration,
      power: s.power, expPower: a.expectedPower,
      boilerTemp: s.boilerTemp, msgRate: s.msgRate,
    }].slice(-MAX_POINTS);
    last.current = { s, a };
    publish(true);
  }, [addEvent, applyScenario, execute, publish]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [running, tick]);

  const pickScenario = useCallback((sc: Scenario) => {
    demo.current.on = false;
    caption.current = null;
    applyScenario(sc);
    publish(running);
  }, [applyScenario, publish, running]);

  const toggleRun = useCallback(() => {
    const next = !running;
    setRunning(next);
    publish(next);
  }, [publish, running]);

  const reset = useCallback(() => {
    plant.current = new Plant();
    det.current.reset();
    points.current = []; events.current = []; pending.current = [];
    active.current = new Set(); responded.current = new Set(); titles.current = {};
    tickN.current = 0; demo.current = { on: false, sec: 0 }; caption.current = null;
    last.current = null; scenarioRef.current = 'normal';
    publish(running);
  }, [publish, running]);

  const toggleAuto = useCallback(() => {
    auto.current = !auto.current;
    if (!auto.current) pending.current = [];
    publish(running);
  }, [publish, running]);

  const respondNow = useCallback(() => {
    for (const id of active.current) execute(id);
    pending.current = [];
    publish(running);
  }, [execute, publish, running]);

  const startDemo = useCallback(() => {
    plant.current = new Plant();
    det.current.reset();
    points.current = []; events.current = []; pending.current = [];
    active.current = new Set(); responded.current = new Set(); titles.current = {};
    tickN.current = 0; last.current = null; scenarioRef.current = 'normal';
    auto.current = true;
    demo.current = { on: true, sec: 0 };
    caption.current = DEMO[0].caption;
    setRunning(true);
    publish(true);
  }, [publish]);

  const stopDemo = useCallback(() => {
    demo.current.on = false;
    caption.current = null;
    publish(running);
  }, [publish, running]);

  return { snap, pickScenario, toggleRun, reset, toggleAuto, respondNow, startDemo, stopDemo };
}
