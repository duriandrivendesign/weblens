# WebLens

**Let AI agents see inside any web page, on any device.**

WebLens is a lightweight debug bridge that connects AI agents to live web pages running on real devices. Inject a tiny SDK (`~2 KB`) into any page — agents connect via WebSocket and can inspect, evaluate JavaScript, and interact with the page remotely.

No browser extensions. No USB cables. No headless browsers.
Just one `<script>` tag and a WebSocket connection.

---

## How It Works

```mermaid
flowchart LR
    subgraph devices ["Any Browser, Any Device"]
        direction TB
        iphone["iPhone 15 Pro\nSafari 18"]
        laptop["MacBook\nChrome 130"]
        android["Pixel 8\nFirefox"]
    end

    subgraph bridge ["WebLens Server"]
        direction TB
        relay["WebSocket Relay\n+ Token Auth"]
        room1(["myapp-staging"])
        room2(["myapp-dev"])
        relay --- room1
        relay --- room2
    end

    subgraph agents ["AI Agents"]
        direction TB
        claude["Claude\nCode"]
        gpt["Custom\nAgent"]
    end

    iphone -- "SDK ~2KB\nauto-connect" --> relay
    laptop -- "SDK ~2KB\nauto-connect" --> relay
    android -- "SDK ~2KB\nauto-connect" --> relay

    claude -. "keyboard height?\nfind .editor rect\nget console errors" .-> relay
    gpt -. "compare viewports\ncheck safe-area\nread CSS vars" .-> relay

    relay -- "375×812, offsetTop: 268\n{top: 64, width: 375}\n[TypeError: ...]" --> claude
    relay -- "{iPhone: 375×812, Pixel: 412×915}\n24px\nlab(50% 32 38)" --> gpt

    style bridge fill:#1a1a2e,stroke:#e94560,color:#fff
    style devices fill:#0f3460,stroke:#16213e,color:#fff
    style agents fill:#533483,stroke:#2b2d42,color:#fff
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
# or
docker run -p 8080:8080 ghcr.io/anthropics/weblens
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
| `WEBLENS_URL` | `ws://localhost:8081` | WebSocket URL of the server |
| `WEBLENS_ROOM` | `holdspace-dev` | Room name to join |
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

- **Mobile UI debugging** — Check `visualViewport`, keyboard behavior, safe areas on real iPhones/Androids
- **Cross-device testing** — Run the same JS on 5 devices, compare results
- **AI-assisted development** — AI agent inspects live pages, suggests fixes based on real device data
- **Remote QA** — Tester opens page on their phone, developer (or AI) inspects remotely
- **Staging validation** — Agent verifies layout/behavior on staging before deploy

## Environments

| Environment | Server | SDK |
|---|---|---|
| **Local dev** | `npx weblens` or embedded in Next.js | `localhost:8080/weblens.js` |
| **Staging** | Standalone Docker container | `lens.staging.myapp.com/weblens.js` |
| **CI/CD** | Sidecar container in test pipeline | Injected in test page |

## License

MIT
