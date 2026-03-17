# WebLens — Development Guidelines

## What is this

WebLens is a lightweight debug bridge that lets AI agents see inside any web page on any real device. Three components: server (WebSocket relay), SDK (browser script), agent client (Node.js library), CLI (stateless commands for agents).

## Philosophy

**This is a universal open-source tool, NOT tied to any specific project.**

When adding features or fixing bugs:
- Keep everything general-purpose — no hardcoded references to specific projects
- Think about all potential users, not just the current use case
- If a feature was motivated by a specific project's need, abstract it into a general capability
- Document everything clearly — other developers and agents will use this
- Keep the protocol simple — JSON over WebSocket, easy to implement in any language

## Architecture

- `server/` — WebSocket relay + HTTP server for SDK + token auth. Node.js + `ws`.
- `sdk/` — Browser SDK. **Vanilla JS only**, zero dependencies. Must stay under 3 KB gzip.
- `agent/` — Node.js client for AI agents. TypeScript, depends only on `ws`.
- `cli/` — Stateless CLI for AI agents. `weblens ls`, `eval`, `snap`, `console`.
- `shared/` — Shared TypeScript types for the protocol.
- `bin/` — Bash wrapper for CLI (`bin/weblens` → `tsx cli/index.ts`).

## Rules

- SDK must remain vanilla JS (no TypeScript, no build step) — served directly by HTTP server
- SDK must work in ALL browsers that support WebSocket (including old mobile Safari)
- Server must have zero required configuration — `npx weblens` should just work (open access by default)
- Protocol messages must be self-describing JSON — easy to debug with any WebSocket client
- No data persistence — relay only, nothing stored on disk
- Token auth via `WEBLENS_ROOMS` env var — optional, for public deployments

## Running locally

```bash
npm install
npx tsx server/cli.ts        # Start server on :8080
# or
npm run dev                   # Same thing
# or with Docker
docker compose -f compose.local.yml up -d
```

## Building

```bash
npm run build                 # TypeScript → dist/
```

## Deployment

Staging server: `lens.nsilence.com` (VPS `~/weblens/`)

```bash
ssh hz
cd ~/weblens
git pull
docker compose up -d --build
```

`.env` on server (NOT in git):
```
WEBLENS_HOST=lens.nsilence.com
WEBLENS_ROOMS=room1:token1,room2:token2
```

## Integrating with Next.js projects

Two files in the consuming project:

1. **layout.tsx** — conditional `<script>` tag (server component, runtime env)
2. **middleware.ts** — CSP extension (MUST be in middleware, NOT next.config.ts — build-time headers can't use runtime env vars)

Projects need: `NEXT_PUBLIC_WEBLENS_URL`, `WEBLENS_ROOM`, `WEBLENS_ROOM_TOKEN` env vars.

**Critical lesson:** `next.config.ts` `headers()` are baked at build time. Any CSP that depends on runtime env vars MUST be set in middleware.

## Communication
- Prefer Russian for discussions with Sasha
