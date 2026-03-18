# WebLens

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Let AI agents see inside any web page, on any device.**

WebLens is a lightweight debug bridge that connects AI agents to live web pages running on real devices. Inject a tiny SDK (`~2 KB`) into any page — agents connect via WebSocket and can inspect, evaluate JavaScript, and interact with the page remotely.

No browser extensions. No USB cables. No headless browsers.
Just one `<script>` tag and a WebSocket connection.

---

## How It Works

```
 Devices (SDK inside)       WebLens Server                AI Agents
┌──────────────────┐      ┌──────────────────┐       ┌──────────────────┐
│                  │      │                  │       │                  │
│  iPhone Safari   ├──ws─►│   WebSocket      │◄─ws───┤  Claude Code     │
│  Android Chrome  ├──ws─►│   Relay          ├─data─►│  Custom Agent    │
│  MacBook Firefox ├──ws─►│   + Token Auth   │       │  CI/CD Bot       │
│                  │      │                  │       │                  │
└──────────────────┘      └──────────────────┘       └──────────────────┘
     SDK ~2 KB               rooms: staging,             evaluate JS,
     <script> tag              dev, prod                 read console,
     auto-connect                                        compare devices
```

## The Problem

AI agents can control headless browsers (Playwright, Puppeteer), but they **can't see into real devices**:

- How does the page look on an actual iPhone with a real keyboard?
- What is `visualViewport.height` when Safari's toolbar collapses?
- Does the CSS `env(safe-area-inset-bottom)` work on this Android?

These questions require a **real browser on a real device**. WebLens bridges that gap.

## Quick Start

### 1. Start the server

```bash
npx weblens
```

Or clone and run locally:

```bash
git clone https://github.com/duriandrivendesign/weblens.git
cd weblens
npm install
npm run dev
```

### 2. Add SDK to your page

```html
<script src="https://lens.example.com/weblens.js"
        data-room="myapp-staging" data-token="your-secret"></script>
```

For local development without auth:

```html
<script src="http://localhost:8080/weblens.js" data-room="myapp-dev"></script>
```

Open your page on any device — it auto-connects to the bridge.

### 3. Connect your agent

```typescript
import { WebLens } from 'weblens/agent';

const lens = new WebLens('ws://localhost:8080', 'myapp-dev');

// See connected devices
const clients = await lens.clients();
// → [{ id: "c1", ua: "iPhone Safari 18", url: "/dashboard" },
//    { id: "c2", ua: "Chrome 130", url: "/settings" }]

// Run JS on a specific device
const rect = await lens.evaluate('c1', `
  document.querySelector('.editor').getBoundingClientRect()
`);
// → { top: 64, left: 0, width: 375, height: 348 }

// Run JS on ALL connected devices
const viewports = await lens.evaluateAll(`
  JSON.stringify({
    width: window.innerWidth,
    height: window.visualViewport?.height,
    ua: navigator.userAgent
  })
`);

// Listen to console.log from devices
lens.onConsole((clientId, level, args) => {
  console.log(`[${clientId}] ${level}:`, ...args);
});
```

### CLI

The `weblens` CLI is designed for AI agents to call from shell:

```bash
# List connected clients
WEBLENS_TOKEN=your-secret weblens ls

# Evaluate JS on a specific client
WEBLENS_TOKEN=your-secret weblens eval c1 "document.title"

# Evaluate on ALL clients (cross-device comparison)
WEBLENS_TOKEN=your-secret weblens eval --all "window.innerWidth + '×' + window.innerHeight"

# Quick device snapshot (viewport, platform, color scheme, keyboard state)
WEBLENS_TOKEN=your-secret weblens snap c1

# Stream console output from all devices (30s default)
WEBLENS_TOKEN=your-secret weblens console --timeout 60
```

**Environment variables:**

| Variable | Default | Description |
|---|---|---|
| `WEBLENS_URL` | `ws://localhost:8080` | WebSocket URL of the server |
| `WEBLENS_ROOM` | `default` | Room name to join |
| `WEBLENS_TOKEN` | *(none)* | Auth token for the room |

## Security

WebLens uses **room-based token authentication** to control access.

### Token configuration

Set the `WEBLENS_ROOMS` environment variable on the server:

```bash
WEBLENS_ROOMS=myapp-staging:s3cretToken1,myapp-dev:devToken2
```

Format: `room1:token1,room2:token2` — comma-separated pairs of `room_name:token`.

### How tokens work

- **SDK** (browser): pass the token via `data-token` attribute on the `<script>` tag, or set `window.__WEBLENS__ = { token: "..." }`.
- **CLI** (agent): set `WEBLENS_TOKEN=...` environment variable. The CLI sends it in the WebSocket registration message.
- **Agent client** (Node.js library): pass the token in the registration message `{ type: "register", role: "agent", room: "...", token: "..." }`.

### Open access mode

When `WEBLENS_ROOMS` is **not set**, all connections are allowed without any token. This is the default for local development — just `npx weblens` and go.

### Recommendation

Always use tokens on public/staging servers. Even though WebLens is a debug tool, an open relay allows anyone to execute arbitrary JavaScript on connected pages.

## Features

| Feature | Description |
|---|---|
| **`evaluate()`** | Execute JS on any connected device and get the result |
| **`evaluateAll()`** | Run JS on all devices simultaneously, compare results |
| **Console forwarding** | Receive `console.log/warn/error` from devices in real time |
| **Device metadata** | User agent, viewport size, URL, connection time |
| **Rooms** | Isolate sessions by project/environment |
| **Token auth** | Per-room tokens via `WEBLENS_ROOMS` env var |
| **Zero deps SDK** | ~2 KB vanilla JS, works in any browser with WebSocket |
| **Auto-reconnect** | SDK reconnects on network interruptions |

## Architecture

```
┌─────────────────────────────────────────────────┐
│ WebLens Server (:8080)                           │
│                                                  │
│  HTTP  → serves /weblens.js (SDK)                │
│  WS    → relay between clients ↔ agents          │
│  Auth  → validates room:token from WEBLENS_ROOMS │
│                                                  │
│  Rooms:                                          │
│   "myapp-staging"  → 2 clients, 1 agent (token ✓)│
│   "myapp-dev"      → 3 clients, 0 agents         │
└─────────────────────────────────────────────────┘
```

**Three components:**

- **Server** (`server/`) — WebSocket relay + HTTP for SDK. ~100 lines of TypeScript.
- **SDK** (`sdk/`) — Injected into web pages. Vanilla JS, zero dependencies. ~50 lines.
- **Agent Client** (`agent/`) — Node.js library for AI agents. ~80 lines.

## Protocol

All messages are JSON over WebSocket.

### Client → Server (registration)

```json
{
  "type": "register",
  "role": "client",
  "room": "myapp-dev",
  "token": "your-secret",
  "meta": {
    "ua": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)...",
    "url": "https://myapp.com/dashboard",
    "viewport": { "width": 375, "height": 812 }
  }
}
```

### Agent → Server (evaluate)

```json
{
  "type": "evaluate",
  "target": "c1",
  "id": "eval-001",
  "code": "document.title"
}
```

### Server → Agent (result)

```json
{
  "type": "result",
  "from": "c1",
  "id": "eval-001",
  "data": "My App — Dashboard"
}
```

### Server → Agent (console forward)

```json
{
  "type": "console",
  "from": "c1",
  "level": "log",
  "args": ["User clicked button", { "id": "save-btn" }]
}
```

## Deployment

### Standalone Docker container with Traefik

Deploy WebLens as its own service behind Traefik with TLS:

```yaml
# compose.yml for standalone WebLens server
services:
  weblens:
    build: .
    environment:
      - WEBLENS_ROOMS=myapp-staging:TOKEN1,myapp-dev:TOKEN2
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.weblens.rule=Host(`lens.example.com`)"
      - "traefik.http.routers.weblens.tls.certresolver=letsencrypt"
      - "traefik.http.services.weblens.loadbalancer.server.port=8080"
    networks:
      - web
    restart: unless-stopped

networks:
  web:
    external: true
```

Then point your SDK script tag to `https://lens.example.com/weblens.js` and agents connect to `wss://lens.example.com`.

## Embedded Mode

Instead of running WebLens as a separate container, you can embed the relay inside an existing Next.js app. This is useful for local development — same port, same container, no extra services.

### instrumentation.ts approach

Next.js calls `instrumentation.ts` once on server startup. Start the WebLens server there:

```typescript
// instrumentation.ts
export async function onRequestError() {}

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startServer } = await import("weblens/server");
    const port = parseInt(process.env.WEBLENS_PORT ?? "8081", 10);
    startServer(port);
    console.log(`WebLens embedded on :${port}`);
  }
}
```

The WebLens relay runs on a separate port (e.g., 8081) inside the same Node.js process. Your app container exposes both ports — the main Next.js port and the WebLens port.

This approach works well for development. For staging/production, a standalone container (see Deployment above) gives better isolation and independent scaling.

## Use Cases

### Mobile debugging without the voodoo

Debugging on real phones is pain. No DevTools, no inspector, no console. You're stuck adding `alert()` calls and deploying over and over. Safari remote debugger requires a Mac, a cable, and the right moon phase. Android's `chrome://inspect` breaks half the time.

With WebLens, you just add one `<script>` tag. Open the page on your phone. Then ask your AI agent:

> "The modal is covered by the keyboard on iPhone. Figure out what's happening and fix it."

The agent connects to your phone through WebLens and does what you'd do in DevTools — but remotely:

```bash
# Agent checks what's going on
weblens snap c1
# → viewport: 375×812, visualViewport: 375×340, keyboard: open

weblens eval c1 "document.querySelector('.modal').getBoundingClientRect().bottom"
# → 780 (below the 340px visible area — there's the bug)

weblens eval c1 "getComputedStyle(document.querySelector('.modal')).position"
# → "fixed" (positioned relative to viewport, not visual viewport)
```

The agent sees the real numbers from the real device, understands the problem, and writes a fix. No guessing, no "works on desktop".

### Cross-device comparison

Run the same check on every connected device at once:

```bash
weblens eval --all "JSON.stringify({
  w: innerWidth,
  h: visualViewport?.height,
  dpr: devicePixelRatio,
  safe: getComputedStyle(document.documentElement).getPropertyValue('--safe-area-bottom')
})"
# c1 (iPhone 15 Pro): {"w":393,"h":659,"dpr":3,"safe":"34px"}
# c2 (Pixel 8):       {"w":412,"h":774,"dpr":2.625,"safe":"0px"}
# c3 (iPad Air):      {"w":820,"h":1080,"dpr":2,"safe":"20px"}
```

One command, real data from real devices. No emulators, no "device mode".

### AI-assisted development

Your AI coding agent can use WebLens as its eyes into real browsers. Instead of guessing what a layout looks like on mobile, it can measure, inspect, and verify — just like a developer with DevTools open.

The typical workflow:

1. You notice a bug on your phone
2. You tell the agent: "the header overlaps the content on my phone"
3. The agent connects via WebLens, reads the actual DOM measurements
4. It writes a fix and asks you to refresh
5. It verifies the fix through WebLens — no manual confirmation needed

### Remote QA

A tester in another city opens the page on their phone. You (or your AI agent) inspect it remotely through WebLens — read DOM state, check console errors, measure elements. No screen sharing, no "can you scroll down and take a screenshot".

### Staging validation

Before deploying, an agent connects to your staging environment through WebLens and runs a suite of checks across real devices: viewport sizes, safe areas, touch targets, font rendering, CSS variable values. Real data, not "Lighthouse says it's fine".

## Environments

| Environment | Server | SDK |
|---|---|---|
| **Local dev** | `npx weblens` or embedded in Next.js | `localhost:8080/weblens.js` |
| **Staging** | Standalone Docker container | `lens.staging.myapp.com/weblens.js` |
| **CI/CD** | Sidecar container in test pipeline | Injected in test page |

## AI Agent Integration

Want your AI agent (Claude Code, Cursor, Windsurf, etc.) to know how to use WebLens? Copy the prompt from [`AGENT_PROMPT.md`](AGENT_PROMPT.md) into your agent's instructions.

## License

MIT
