# WebLens — Development Guidelines

## What is this

WebLens is a lightweight debug bridge that lets AI agents see inside any web page on any real device. Three components: server (WebSocket relay), SDK (browser script), agent client (Node.js library).

## Philosophy

**This is a universal open-source tool, NOT tied to any specific project.**

When adding features or fixing bugs:
- Keep everything general-purpose — no hardcoded references to specific projects
- Think about all potential users, not just the current use case
- If a feature was motivated by a specific project's need, abstract it into a general capability
- Document everything clearly — other developers and agents will use this
- Keep the protocol simple — JSON over WebSocket, easy to implement in any language

## Architecture

- `server/` — WebSocket relay + HTTP server for SDK. Node.js + `ws` library.
- `sdk/` — Browser SDK. **Vanilla JS only**, zero dependencies. Must stay under 3 KB gzip.
- `agent/` — Node.js client for AI agents. TypeScript, depends only on `ws`.
- `shared/` — Shared TypeScript types for the protocol.

## Rules

- SDK must remain vanilla JS (no TypeScript, no build step) — it's served directly by the HTTP server
- SDK must work in ALL browsers that support WebSocket (including old mobile Safari)
- Server must have zero required configuration — `npx weblens` should just work
- Protocol messages must be self-describing JSON — easy to debug with any WebSocket client
- No data persistence — relay only, nothing stored on disk

## Running locally

```bash
npm install
npx tsx server/cli.ts        # Start server on :8080
# or
npm run dev                   # Same thing
```

## Building

```bash
npm run build                 # TypeScript → dist/
```

## Communication
- Prefer Russian for discussions with Sasha
