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
        iphone["iPhone\nSafari"]
        laptop["Chrome\nDesktop"]
        android["Android\nChrome"]
    end

    subgraph bridge ["WebLens Server"]
        direction TB
        relay["WebSocket\nRelay"]
        room1(["room: myapp-dev"])
        room2(["room: myapp-staging"])
        relay --- room1
        relay --- room2
    end

    subgraph agents ["AI Agents"]
        direction TB
        claude["Claude"]
        gpt["GPT"]
        custom["Custom\nAgent"]
    end

    iphone -- "SDK · auto-connect" --> relay
    laptop -- "SDK · auto-connect" --> relay
    android -- "SDK · auto-connect" --> relay

    relay -- "results · console" --> claude
    relay -- "results · console" --> gpt
    relay -- "results · console" --> custom

    claude -. "evaluate · click" .-> relay
    gpt -. "evaluate · click" .-> relay
    custom -. "evaluate · click" .-> relay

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

## Features

| Feature | Description |
|---|---|
| **`evaluate()`** | Execute JS on any connected device and get the result |
| **`evaluateAll()`** | Run JS on all devices simultaneously, compare results |
| **Console forwarding** | Receive `console.log/warn/error` from devices in real time |
| **Device metadata** | User agent, viewport size, URL, connection time |
| **Rooms** | Isolate sessions by project/environment |
| **Zero deps SDK** | ~2 KB vanilla JS, works in any browser with WebSocket |
| **Auto-reconnect** | SDK reconnects on network interruptions |

## Architecture

```
┌─────────────────────────────────────────────────┐
│ WebLens Server (:8080)                           │
│                                                  │
│  HTTP  → serves /weblens.js (SDK)                │
│  WS    → relay between clients ↔ agents          │
│                                                  │
│  Rooms:                                          │
│   "myapp-dev"     → 2 clients, 1 agent           │
│   "myapp-staging" → 3 clients, 0 agents          │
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

## Use Cases

- **Mobile UI debugging** — Check `visualViewport`, keyboard behavior, safe areas on real iPhones/Androids
- **Cross-device testing** — Run the same JS on 5 devices, compare results
- **AI-assisted development** — AI agent inspects live pages, suggests fixes based on real device data
- **Remote QA** — Tester opens page on their phone, developer (or AI) inspects remotely
- **Staging validation** — Agent verifies layout/behavior on staging before deploy

## Environments

| Environment | Server | SDK |
|---|---|---|
| **Local dev** | `docker compose` / `npx weblens` | `localhost:8080/weblens.js` |
| **Staging** | Same container in staging compose | `spy.staging.myapp.com/weblens.js` |
| **CI/CD** | Sidecar container in test pipeline | Injected in test page |

## Security

- **Rooms are isolated** — agents only see clients in their room
- **No data persistence** — relay only, nothing stored
- **SDK injection is opt-in** — only pages with the `<script>` tag are connected
- **Should NOT be used in production** — debug tool only

## License

MIT
