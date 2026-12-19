'use client';

import { useState } from 'react';
import { Analysis, Question, Sample, answer, BASE_SPEED, PHYS } from '@/lib/engine';
import type { EventKind, TimelineEvent } from '@/lib/useSimulation';

export function Meter({ label, value, tone }: { label: string; value: number; tone: 'none' | 'warning' | 'critical' }) {
  return (
    <div className="meter">
      <div className="meter-head">
        <span>{label}</span>
        <strong className={`tone-${tone}`}>{value}</strong>
      </div>
      <div className="meter-track" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className={`meter-fill tone-bg-${tone}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

const KIND_LABEL: Record<EventKind, string> = {
  sim: 'Injected', detect: 'Detected', alert: 'Alert sent', response: 'Response', resolved: 'Resolved',
};

export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <section className="panel" aria-labelledby="tl-h">
      <h2 id="tl-h" className="panel-title">Incident timeline</h2>
      {events.length === 0 ? (
        <p className="empty">Nothing has happened yet. Inject a scenario or run the guided demo and every step will be logged here.</p>
      ) : (
        <ol className="timeline">
          {events.slice(0, 14).map((e) => (
            <li key={e.id} className={`tl tl-${e.kind}`}>
              <time>{e.time}</time>
              <div>
                <span className="tl-tag">{KIND_LABEL[e.kind]}</span>
                <p>{e.text}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function Impact({ analysis, sample }: { analysis: Analysis | null; sample: Sample | null }) {
  const base = PHYS.power(BASE_SPEED);
  const now = sample?.power ?? base;
  const max = Math.max(base, now, 0.9);
  const extra = analysis?.extraKw ?? 0;
  const notable = extra >= 0.02;
  return (
    <section className="panel" aria-labelledby="im-h">
      <h2 id="im-h" className="panel-title">Energy and carbon impact</h2>
      <div className="bars">
        <div className="bar-row">
          <span>Normal pump power</span>
          <div className="bar-track"><div className="bar-fill bar-base" style={{ width: `${(base / max) * 100}%` }} /></div>
          <strong>{base.toFixed(2)} kW</strong>
        </div>
        <div className="bar-row">
          <span>Pump power now</span>
          <div className="bar-track"><div className={`bar-fill ${notable ? 'bar-hot' : 'bar-base'}`} style={{ width: `${(now / max) * 100}%` }} /></div>
          <strong>{now.toFixed(2)} kW</strong>
        </div>
      </div>
      {notable && analysis ? (
        <p className="impact-line">
          If this ran for 24 hours: <strong>{analysis.kwhDay.toFixed(1)} kWh</strong> wasted and about{' '}
          <strong>{analysis.co2Day.toFixed(1)} kg CO₂</strong> extra ({Math.round(analysis.extraPct)}% above normal).
        </p>
      ) : (
        <p className="impact-line muted">No extra energy use right now. CO₂ is estimated at 0.7 kg per kWh.</p>
      )}
    </section>
  );
}

const QUESTIONS: { id: Question; label: string }[] = [
  { id: 'why', label: 'Why did this happen?' },
  { id: 'action', label: 'What should the engineer do?' },
  { id: 'impact', label: 'How much energy is wasted?' },
];

export function Explainer({ analysis, sample }: { analysis: Analysis | null; sample: Sample | null }) {
  const [q, setQ] = useState<Question>('why');
  return (
    <section className="panel" aria-labelledby="ex-h">
      <h2 id="ex-h" className="panel-title">Ask Astra</h2>
      <div className="chips" role="group" aria-label="Questions">
        {QUESTIONS.map((x) => (
          <button key={x.id} type="button" className="chip" aria-pressed={q === x.id} onClick={() => setQ(x.id)}>{x.label}</button>
        ))}
      </div>
      <p className="answer" aria-live="polite">
        {analysis && sample ? answer(q, analysis, sample) : 'Waiting for the first readings.'}
      </p>
      <p className="fine">Answers are built from rules and the live readings. They are not written by a language model.</p>
    </section>
  );
}
