# WebLens — Agent Prompt

Copy the section below into your AI agent's instructions (CLAUDE.md, Cursor rules, Windsurf rules, etc.) so it knows how to use WebLens for real-device debugging.

---

## WebLens — Remote Debug Bridge

WebLens lets you inspect and interact with web pages running on real devices (phones, tablets, desktops) through a WebSocket relay. Use it when you need real browser data that headless tools (Playwright, Puppeteer) can't provide.

### When to use

- Debugging UI on a real phone (viewport, keyboard, safe areas, touch behavior)
- Need `visualViewport`, `env(safe-area-inset-*)`, or keyboard state from an actual device
- Cross-device comparison — run the same JS on multiple devices simultaneously
- Console output from a real browser (errors, warnings, logs)

### CLI commands

```bash
weblens ls                          # List connected devices (ID, UA, URL, viewport)
weblens snap <id>                   # Device snapshot (viewport, platform, keyboard state)
weblens eval <id> "<js>"            # Execute JS on a specific device, get result
weblens eval --all "<js>"           # Execute JS on ALL devices, compare results
weblens console [--timeout <sec>]   # Stream console output from all devices (default 30s)
```

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `WEBLENS_URL` | `ws://localhost:8080` | WebSocket URL of the WebLens server |
| `WEBLENS_ROOM` | `default` | Room name to join |
| `WEBLENS_TOKEN` | *(none)* | Auth token for the room |

### Typical workflow

1. `weblens ls` — see what devices are connected
2. `weblens snap c1` — get device info (viewport, keyboard state, platform)
3. `weblens eval c1 "..."` — run JS to inspect DOM, measure elements, read CSS
4. Fix the code based on real data
5. Ask user to refresh, then verify with another `weblens eval`

### Tips

- Use `weblens eval --all` to compare values across devices in one command
- `snap` returns visualViewport, keyboard open/closed, DPR, color scheme — start here
- Results are JSON when possible — use `JSON.stringify()` for complex objects
- Console forwarding captures `console.log/warn/error` — useful for catching runtime errors on devices you can't inspect otherwise

### Advantages over headless tools

| | WebLens | Playwright/Puppeteer |
|---|---|---|
| Real devices | Yes (iPhone, Android, any browser) | No (emulation only) |
| Keyboard/viewport | Real values | Simulated |
| Multiple devices | Simultaneously | One at a time |
| Token cost | Minimal (JSON text) | High (screenshots, DOM dumps) |
