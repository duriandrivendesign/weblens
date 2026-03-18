#!/usr/bin/env node
/**
 * WebLens CLI — minimal, stateless commands for AI agents.
 *
 * Usage:
 *   weblens ls                          — list connected clients
 *   weblens eval <id> <js>              — evaluate JS on a client
 *   weblens eval --all <js>             — evaluate JS on all clients
 *   weblens snap <id>                   — quick device/page snapshot
 *   weblens console [--timeout <sec>]   — stream console.log from all clients
 *
 * Environment:
 *   WEBLENS_URL    — WebSocket URL (default: ws://localhost:8080)
 *   WEBLENS_ROOM   — room name (default: default)
 *   WEBLENS_TOKEN  — auth token (default: none)
 */

import WebSocket from "ws";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { resolve, dirname } from "path";

const SERVER = process.env.WEBLENS_URL ?? "ws://localhost:8080";
const ROOM = process.env.WEBLENS_ROOM ?? "default";
const TOKEN = process.env.WEBLENS_TOKEN ?? "";
const TIMEOUT = 8000;

// ── Helpers ──

type Client = { id: string; meta?: Record<string, unknown> };

function connect(): Promise<{ ws: WebSocket; clients: Client[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(SERVER);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`Connection timeout (${SERVER})`));
    }, TIMEOUT);

    ws.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Cannot connect to ${SERVER}: ${e.message}`));
    });

    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "register", role: "agent", room: ROOM, token: TOKEN }));
    });

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "error") {
        clearTimeout(timer);
        ws.close();
        reject(new Error(msg.message ?? "Unknown server error"));
        return;
      }
      if (msg.type === "clients") {
        clearTimeout(timer);
        resolve({ ws, clients: msg.list });
      }
    });
  });
}

function evaluate(
  ws: WebSocket,
  target: string,
  code: string,
  timeoutMs = TIMEOUT,
): Promise<{ data?: unknown; error?: string }> {
  const id = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ error: "timeout" });
    }, timeoutMs);

    const handler = (raw: WebSocket.RawData) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "result" && msg.id === id) {
        clearTimeout(timer);
        ws.off("message", handler);
        resolve({ data: msg.data, error: msg.error });
      }
    };
    ws.on("message", handler);
    ws.send(JSON.stringify({ type: "evaluate", target, id, code }));
  });
}

function shortUA(ua: string): string {
  if (/iPhone/.test(ua)) return "iPhone Safari";
  if (/iPad/.test(ua)) return "iPad Safari";
  if (/Android.*Firefox/.test(ua)) return "Android Firefox";
  if (/Android.*Chrome/.test(ua)) return "Android Chrome";
  if (/Android/.test(ua)) return "Android";
  if (/Firefox/.test(ua)) return "Firefox Desktop";
  if (/Chrome/.test(ua)) return "Chrome Desktop";
  if (/Safari/.test(ua)) return "Safari Desktop";
  return ua.slice(0, 40);
}

function die(msg: string): never {
  console.error(msg);
  process.exit(1);
}

function printResult(label: string, data: unknown, error?: string) {
  if (error) {
    console.log(`${label}: ERROR ${error}`);
    return;
  }
  if (typeof data === "string") {
    // Try to parse JSON for pretty printing
    try {
      const parsed = JSON.parse(data);
      if (typeof parsed === "object" && parsed !== null) {
        console.log(`${label}:`);
        for (const [k, v] of Object.entries(parsed)) {
          const val = typeof v === "object" ? JSON.stringify(v) : String(v);
          console.log(`  ${k}: ${val}`);
        }
        return;
      }
      console.log(`${label}: ${JSON.stringify(parsed)}`);
    } catch {
      console.log(`${label}: ${data}`);
    }
  } else {
    console.log(`${label}: ${JSON.stringify(data)}`);
  }
}

// ── Commands ──

async function cmdLs() {
  const { ws, clients } = await connect();
  if (clients.length === 0) {
    console.log("No clients connected");
  } else {
    for (const c of clients) {
      const ua = shortUA((c.meta?.ua as string) ?? "");
      const url = (c.meta?.url as string)?.replace(/https?:\/\/[^/]+/, "") ?? "";
      const vp = c.meta?.viewport as { width: number; height: number } | undefined;
      const vpStr = vp ? `${vp.width}×${vp.height}` : "";
      console.log(`${c.id}  ${ua.padEnd(20)} ${url.padEnd(30)} ${vpStr}`);
    }
  }
  ws.close();
}

async function cmdEval(target: string, code: string) {
  const { ws, clients } = await connect();

  if (target === "--all" || target === "*") {
    if (clients.length === 0) die("No clients connected");
    const results = await Promise.all(
      clients.map(async (c) => {
        const r = await evaluate(ws, c.id, code);
        return { id: c.id, ...r };
      }),
    );
    for (const r of results) {
      printResult(r.id, r.data, r.error);
    }
  } else {
    if (!clients.find((c) => c.id === target)) {
      die(`Client "${target}" not found. Use "weblens ls" to see connected clients.`);
    }
    const r = await evaluate(ws, target, code);
    printResult(target, r.data, r.error);
  }
  ws.close();
}

const SNAP_CODE = `JSON.stringify({
  url: location.pathname,
  title: document.title.slice(0, 60),
  viewport: innerWidth + '×' + innerHeight,
  visualViewport: window.visualViewport
    ? Math.round(visualViewport.width) + '×' + Math.round(visualViewport.height)
      + ' (offset:' + Math.round(visualViewport.offsetTop) + ')'
    : 'n/a',
  dpr: devicePixelRatio,
  platform: navigator.platform,
  touch: navigator.maxTouchPoints,
  standalone: navigator.standalone ?? 'n/a',
  online: navigator.onLine,
  colorScheme: matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light',
  editor: document.querySelector('.ProseMirror')
    ? (() => { var r = document.querySelector('.ProseMirror').getBoundingClientRect();
       return Math.round(r.width) + '×' + Math.round(r.height) + ' at (' + Math.round(r.left) + ',' + Math.round(r.top) + ')'; })()
    : 'none',
  keyboardOpen: window.visualViewport
    ? (visualViewport.height / innerHeight < 0.75 ? 'yes' : 'no')
    : 'unknown'
})`;

async function cmdSnap(target: string) {
  const { ws, clients } = await connect();
  if (!clients.find((c) => c.id === target)) {
    die(`Client "${target}" not found. Use "weblens ls" to see connected clients.`);
  }
  const r = await evaluate(ws, target, SNAP_CODE);
  printResult(target, r.data, r.error);
  ws.close();
}

async function cmdConsole(timeoutSec: number) {
  const { ws } = await connect();
  console.log(`Listening for console output (${timeoutSec}s)...`);

  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === "console") {
      const args = (msg.args as unknown[])
        .map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a)))
        .join(" ");
      console.log(`[${msg.from} ${msg.level}] ${args}`);
    }
    if (msg.type === "client_connected") {
      console.log(`[+] ${msg.client.id} connected`);
    }
    if (msg.type === "client_disconnected") {
      console.log(`[-] ${msg.id} disconnected`);
    }
  });

  setTimeout(() => {
    ws.close();
    process.exit(0);
  }, timeoutSec * 1000);
}

const PROMPT_SHORT = `## WebLens — Real Device Debugging
WebLens CLI lets AI agents inspect live web pages on real phones/tablets/desktops.
Commands: \`weblens ls\`, \`eval <id> "<js>"\`, \`snap <id>\`, \`console\`, \`eval --all "<js>"\`
Env: WEBLENS_URL (ws://localhost:8080), WEBLENS_ROOM (default), WEBLENS_TOKEN
Before first use, run \`weblens prompt --full\` to read the complete reference.`;

function cmdPrompt(full: boolean) {
  if (!full) {
    console.log(PROMPT_SHORT);
    return;
  }
  // AGENT_PROMPT.md is the single source of truth — read it relative to this script
  const thisFile = fileURLToPath(import.meta.url);
  const root = resolve(dirname(thisFile), "..");
  const promptPath = resolve(root, "AGENT_PROMPT.md");
  try {
    console.log(readFileSync(promptPath, "utf-8"));
  } catch {
    console.error(`Cannot read ${promptPath}`);
    console.error("AGENT_PROMPT.md should be next to package.json in the weblens package.");
    process.exit(1);
  }
}

// ── Main ──

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === "help" || cmd === "--help") {
    console.log(`WebLens CLI — remote page inspection for AI agents

Commands:
  ls                      List connected clients
  eval <id> <js>          Evaluate JS on a client
  eval --all <js>         Evaluate JS on all clients
  snap <id>               Quick device/page snapshot
  console [--timeout N]   Stream console output (default: 30s)
  prompt                  Print a snippet for AI agent config (CLAUDE.md, etc.)

Environment:
  WEBLENS_URL    WebSocket URL (default: ws://localhost:8080)
  WEBLENS_ROOM   Room name (default: default)
  WEBLENS_TOKEN  Auth token (default: none)`);
    return;
  }

  try {
    switch (cmd) {
      case "ls":
        await cmdLs();
        break;
      case "eval": {
        const target = args[1];
        const code = args.slice(2).join(" ");
        if (!target || !code) die("Usage: weblens eval <id|--all> <js>");
        await cmdEval(target, code);
        break;
      }
      case "snap": {
        const target = args[1];
        if (!target) die("Usage: weblens snap <id>");
        await cmdSnap(target);
        break;
      }
      case "prompt":
        cmdPrompt(args.includes("--full"));
        break;
      case "console": {
        const timeoutIdx = args.indexOf("--timeout");
        const timeout = timeoutIdx >= 0 ? parseInt(args[timeoutIdx + 1], 10) : 30;
        await cmdConsole(timeout);
        break;
      }
      default:
        die(`Unknown command: ${cmd}. Run "weblens help" for usage.`);
    }
  } catch (e) {
    die((e as Error).message);
  }
}

main();
