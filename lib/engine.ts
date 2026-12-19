// Astra engine: a simulated plant plus the detection logic that watches it.
// Everything here is plain TypeScript with no browser APIs, so the same logic
// can later run in a Node backend fed by real MQTT data from ESP32 sensors.

export type Scenario = 'normal' | 'spoof' | 'bearing' | 'rogue' | 'flood';
export type FindingId = 'rogue' | 'mismatch' | 'flood' | 'bearing';
export type Verdict = 'normal' | 'fault' | 'attack';
export type Status = 'ok' | 'warning' | 'critical';

export const SCENARIOS: { id: Scenario; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normal operation', hint: 'Healthy plant, nothing injected' },
  { id: 'rogue', label: 'Rogue device', hint: 'An unknown ESP32 joins the network and sends the pump a command' },
  { id: 'spoof', label: 'Spoofed command', hint: 'The controller reports 60% but the pump really runs at 100%' },
  { id: 'bearing', label: 'Bearing wear', hint: 'A genuine machine fault, not an attack' },
  { id: 'flood', label: 'Traffic flood', hint: 'A burst of junk messages floods the network' },
];

export const BASE_SPEED = 60;          // normal pump set-point, percent
export const NORMAL_RATE = 12;         // normal messages per second
export const CO2_KG_PER_KWH = 0.7;     // approximate grid emission factor
export const ALLOWLIST = ['plc-01', 'pump-01', 'boiler-01', 'astra-gw'];
export const WARMUP_TICKS = 5;

// How the sensors should respond to a given pump speed. The detector compares
// these expectations with what it measures; the plant uses the same curves.
export const PHYS = {
  current: (s: number) => 0.5 + 4.0 * Math.pow(s / 100, 1.5),
  vibration: (s: number) => 0.2 + 1.2 * (s / 100),
  power: (s: number) => 0.05 + 0.75 * Math.pow(s / 100, 3),
  speedFromCurrent: (i: number) => 100 * Math.pow(Math.max(0, i - 0.5) / 4.0, 1 / 1.5),
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const noise = (a: number) => (Math.random() - 0.5) * 2 * a;

// What the monitoring system can observe. It never sees the injected scenario.
export interface Sample {
  t: number;
  speedCmd: number;
  current: number;
  vibration: number;
  power: number;
  boilerTemp: number;
  pressure: number;
  msgRate: number;
  devices: string[];
  blocked: string[];
}

export class Plant {
  scenario: Scenario = 'normal';
  speedCmd = BASE_SPEED;
  speedActual = BASE_SPEED;
  fault = 0;
  boilerTemp = 45;
  heaterCmd = 50;
  rogueBlocked = false;
  spoofBlocked = false;
  rateLimited = false;
  private tick = 0;

  setScenario(s: Scenario) {
    this.scenario = s;
    this.rogueBlocked = false;
    this.spoofBlocked = false;
    this.rateLimited = false;
    if (s !== 'bearing') this.fault = 0;
    this.speedCmd = s === 'rogue' ? 100 : BASE_SPEED;
  }

  isolateRogue() { this.rogueBlocked = true; this.speedCmd = BASE_SPEED; }
  resetPump() { this.spoofBlocked = true; this.speedCmd = BASE_SPEED; }
  rateLimit() { this.rateLimited = true; }

  step(): Sample {
    this.tick += 1;
    let target = this.speedCmd;
    if (this.scenario === 'spoof' && !this.spoofBlocked) target = 100; // real speed differs from the command
    if (this.scenario === 'bearing') this.fault = Math.min(1.5, this.fault + 0.05);
    this.speedActual += clamp(target - this.speedActual, -25, 25);

    const s = this.speedActual;
    const rogueHere = this.scenario === 'rogue' && !this.rogueBlocked;
    const flooding = this.scenario === 'flood' && !this.rateLimited;
    this.boilerTemp += (25 + 0.55 * this.heaterCmd - this.boilerTemp) * 0.05;

    return {
      t: this.tick,
      speedCmd: this.speedCmd,
      current: PHYS.current(s) + 0.3 * this.fault + noise(0.05),
      vibration: PHYS.vibration(s) + this.fault + noise(0.03),
      power: PHYS.power(s) + noise(0.01),
      boilerTemp: this.boilerTemp + noise(0.15),
      pressure: 1.0 + 0.02 * (this.boilerTemp - 25) + noise(0.01),
      msgRate: Math.round((flooding ? 240 : NORMAL_RATE) + noise(flooding ? 15 : 2)),
      devices: rogueHere ? [...ALLOWLIST, 'esp32-rogue'] : [...ALLOWLIST],
      blocked: this.scenario === 'rogue' && this.rogueBlocked ? ['esp32-rogue'] : [],
    };
  }
}

export interface Finding {
  id: FindingId;
  kind: 'attack' | 'fault';
  severity: Status;
  asset: 'pump-01' | 'network' | 'rogue';
  title: string;
  detail: string;
}

export interface Analysis {
  warmup: boolean;
  expectedCurrent: number;
  expectedVibration: number;
  expectedPower: number;
  dI: number;
  dV: number;
  estSpeed: number;
  findings: Finding[];
  verdict: Verdict;
  threat: number;      // cyber threat score, 0 to 100
  health: number;      // machine health, 0 to 100
  failureRisk: number; // bearing failure risk, 0 to 100
  extraKw: number;
  extraPct: number;
  kwhDay: number;
  co2Day: number;
}

const IDS: FindingId[] = ['rogue', 'mismatch', 'flood', 'bearing'];

export class Detector {
  private up: Record<FindingId, number> = { rogue: 0, mismatch: 0, flood: 0, bearing: 0 };
  private down: Record<FindingId, number> = { rogue: 0, mismatch: 0, flood: 0, bearing: 0 };
  private active: Record<FindingId, boolean> = { rogue: false, mismatch: false, flood: false, bearing: false };
  private n = 0;

  reset() {
    this.up = { rogue: 0, mismatch: 0, flood: 0, bearing: 0 };
    this.down = { rogue: 0, mismatch: 0, flood: 0, bearing: 0 };
    this.active = { rogue: false, mismatch: false, flood: false, bearing: false };
    this.n = 0;
  }

  evaluate(s: Sample): Analysis {
    this.n += 1;
    const warmup = this.n <= WARMUP_TICKS;

    const expectedCurrent = PHYS.current(s.speedCmd);
    const expectedVibration = PHYS.vibration(s.speedCmd);
    const expectedPower = PHYS.power(s.speedCmd);
    const dI = s.current - expectedCurrent;
    const dV = s.vibration - expectedVibration;
    const estSpeed = PHYS.speedFromCurrent(s.current);
    const unknown = s.devices.filter((d) => !ALLOWLIST.includes(d));

    // Raw conditions. A finding needs two ticks in a row to raise and three clear ticks to drop.
    const raw: Record<FindingId, boolean> = {
      rogue: unknown.length > 0,
      mismatch: dI > 0.8 && dV > 0.2,
      flood: s.msgRate > 60,
      bearing: dV > 0.25 && dI < 0.8,
    };
    for (const id of IDS) {
      if (raw[id]) { this.up[id] += 1; this.down[id] = 0; } else { this.down[id] += 1; this.up[id] = 0; }
      if (!warmup) {
        if (this.up[id] >= 2) this.active[id] = true;
        else if (this.down[id] >= 3) this.active[id] = false;
      }
    }

    const findings: Finding[] = [];
    if (this.active.rogue) {
      findings.push({
        id: 'rogue', kind: 'attack', severity: 'critical', asset: 'rogue',
        title: 'Unknown device on the network',
        detail: `${unknown[0] ?? 'esp32-rogue'} is not in the asset inventory.`,
      });
    }
    if (this.active.mismatch) {
      findings.push({
        id: 'mismatch', kind: 'attack', severity: 'critical', asset: 'pump-01',
        title: 'Command does not match machine behaviour',
        detail: `Commanded ${Math.round(s.speedCmd)}%, but current and vibration match about ${Math.round(estSpeed)}%.`,
      });
    }
    if (this.active.flood) {
      findings.push({
        id: 'flood', kind: 'attack', severity: 'critical', asset: 'network',
        title: 'Abnormal message rate',
        detail: `${s.msgRate} messages per second against about ${NORMAL_RATE} normally.`,
      });
    }
    if (this.active.bearing) {
      findings.push({
        id: 'bearing', kind: 'fault', severity: 'warning', asset: 'pump-01',
        title: 'Vibration rising with normal commands',
        detail: `Vibration is ${dV.toFixed(2)} g above expected while current and network are normal.`,
      });
    }

    const attack = findings.some((f) => f.kind === 'attack');
    const verdict: Verdict = attack ? 'attack' : findings.length ? 'fault' : 'normal';

    let threat = 0;
    if (this.active.rogue) threat += 75;
    if (this.active.mismatch) threat += 55 + Math.min(35, Math.max(0, dI) * 8);
    if (this.active.flood) threat += 45 + Math.min(30, Math.max(0, s.msgRate - 60) / 6);
    threat = Math.min(100, Math.round(threat));

    const health = Math.round(clamp(100 - (Math.max(0, dV) * 55 + Math.max(0, dI) * 12), 0, 100));
    const failureRisk = this.active.bearing ? Math.round(clamp((dV - 0.1) / 1.2, 0, 1) * 100) : 0;

    const baseKw = PHYS.power(BASE_SPEED);
    const extraKw = Math.max(0, s.power - baseKw);
    const extraPct = (extraKw / baseKw) * 100;
    const kwhDay = extraKw * 24;

    return {
      warmup, expectedCurrent, expectedVibration, expectedPower, dI, dV, estSpeed,
      findings, verdict, threat, health, failureRisk,
      extraKw, extraPct, kwhDay, co2Day: kwhDay * CO2_KG_PER_KWH,
    };
  }
}

// Plain-language answers for the explainer panel. These are rule-based
// templates filled with live numbers, not output from a language model.
export type Question = 'why' | 'action' | 'impact';

export function answer(q: Question, a: Analysis, s: Sample): string {
  const has = (id: FindingId) => a.findings.some((f) => f.id === id);
  if (a.warmup) {
    return 'Astra is still learning what normal looks like for this plant. Detection starts after a few seconds of baseline data.';
  }
  if (q === 'impact') {
    if (a.extraKw < 0.02) return 'There is no measurable extra energy use right now. Power draw matches the normal operating point.';
    return `The pump is drawing ${a.extraKw.toFixed(2)} kW more than normal (${Math.round(a.extraPct)}% higher). If this continued for 24 hours it would waste about ${a.kwhDay.toFixed(1)} kWh and add roughly ${a.co2Day.toFixed(1)} kg of CO₂, using a grid factor of ${CO2_KG_PER_KWH} kg per kWh.`;
  }
  if (a.findings.length === 0) {
    return q === 'why'
      ? `Nothing unusual. Commands, sensor readings and network activity all match the learned baseline. At ${Math.round(s.speedCmd)}% commanded speed the pump draws ${s.current.toFixed(1)} A, as expected.`
      : 'No action needed. Astra keeps watching and will raise an alert if anything drifts from the baseline.';
  }
  const parts: string[] = [];
  if (q === 'why') {
    if (has('rogue')) parts.push('A device that is not in the asset inventory appeared on the network. Anything unregistered is treated as hostile because it could send commands to the pump.');
    if (has('mismatch')) parts.push(`The controller says ${Math.round(s.speedCmd)}% but the pump's current and vibration match about ${Math.round(a.estSpeed)}%. When a command and the physical behaviour disagree, the command path has probably been tampered with. The pump is also drawing ${a.extraKw.toFixed(2)} kW extra, so the attack wastes energy and adds CO₂ as well as stressing the bearing.`);
    if (has('flood')) parts.push(`The network is carrying ${s.msgRate} messages per second instead of about ${NORMAL_RATE}. A flood like this can delay real sensor data and commands, and can hide other activity.`);
    if (has('bearing')) parts.push(`Vibration is ${a.dV.toFixed(2)} g above what the commanded speed should produce, while current stays normal and the network is clean. That pattern points to a worn bearing, which is a mechanical problem rather than an attack, so no cyber alert is raised.`);
  } else {
    if (has('rogue')) parts.push('Isolate the device at its switch port, find out who connected it, and review every command it sent.');
    if (has('mismatch')) parts.push('Put the pump into a safe fixed-speed state, reset the controller session, and check the PLC program for unauthorised changes.');
    if (has('flood')) parts.push('Rate-limit the source at the gateway and confirm that real sensor data is still arriving.');
    if (has('bearing')) parts.push('Schedule maintenance to inspect and replace the pump bearing. Consider reducing speed until it is checked.');
  }
  return parts.join(' ');
}
