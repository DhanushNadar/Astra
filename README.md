# Astra dashboard

A concept prototype for **Thermax InnoMax 2.0** (theme: OT Security).

Astra tells a cyber attack from a machine fault by comparing what the network *commands* with what the machine
physically *does*. This web app runs a simulated plant (pump, boiler, PLC, network switch) and the detection logic
entirely in the browser, so panelists only need a link. No broker, backend or hardware is required.

## What the demo shows

Press **Run guided demo** for a 50 second walkthrough, or inject scenarios yourself:

| Scenario | What happens | How Astra catches it |
|---|---|---|
| Rogue device | An unknown ESP32 joins and sends the pump a command | Asset allowlist |
| Spoofed command | Controller says 60%, pump really runs at 100% | Command vs physics mismatch |
| Bearing wear | Vibration slowly rises, commands normal | Classified as a machine fault, no cyber alert |
| Traffic flood | 200+ junk messages per second | Message-rate anomaly |

Each incident produces an alert, an automatic response (device isolated, pump reset, rate limit, work order), a
timeline entry, an energy and CO₂ impact estimate, and a plain-language explanation.

Astra never reads the injected scenario. It only sees sensor readings and network activity, like the real system will.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

Needs Node 20.9 or newer.

## Deploy so panelists can open it

### Option A: Vercel (simplest)

1. Push this folder to a GitHub repository.
2. On vercel.com choose **Add New > Project**, import the repository, keep the defaults, click **Deploy**.
3. Share the `*.vercel.app` link.

### Option B: GitHub Pages (included workflow)

1. Push to a repository's `main` branch.
2. In the repo go to **Settings > Pages** and set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/deploy.yml` builds and publishes the site. The link is
   `https://<your-username>.github.io/<repo-name>/`.

If the repository is named `<your-username>.github.io`, remove the `NEXT_PUBLIC_BASE_PATH` line from the workflow.

### Any other host

`npm run build` creates a plain static site in `out/`. Upload that folder to Netlify, S3, nginx, or anything else.

## How it maps to the hardware prototype

| This app | Real prototype |
|---|---|
| `Plant` class in `lib/engine.ts` generates pump and boiler readings | ESP32 nodes publish the same readings over MQTT |
| `Detector` class applies allowlist, physics-residual and rate checks | Same logic in a Node/Python service, plus trained anomaly models |
| Simulated attacks are buttons | Attacks are run from a rogue ESP32 or laptop on an isolated lab network |

`lib/engine.ts` has no browser code, so it can move into a backend unchanged. The matching Node simulator that
publishes the same data over MQTT is the separate `astra-simulator` package.

## Honest limits

- The plant is simulated and the physics curves are simplified.
- Detection here is rule and physics based. It is not a trained ML model yet.
- The explainer panel uses templates filled with live numbers, not a language model.
- Energy and CO₂ figures use a grid factor of about 0.7 kg CO₂ per kWh and are illustrative.

## Project layout

```
app/                  Next.js app router (page, layout, styles)
components/           Schematic, charts, timeline, impact, explainer
lib/engine.ts         Simulated plant and detection logic
lib/useSimulation.ts  React hook that runs the simulation loop and the guided demo
```
