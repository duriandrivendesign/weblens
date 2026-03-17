import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { getOrCreateRoom, cleanupRoom } from "./room.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Room token authentication ──
// Format: WEBLENS_ROOMS=room1:token1,room2:token2
// If not set, all connections are allowed (backwards compatible for local dev)
const roomTokens: Map<string, string> | null = (() => {
  const raw = process.env.WEBLENS_ROOMS;
  if (!raw) return null;
  const map = new Map<string, string>();
  for (const entry of raw.split(",")) {
    const sep = entry.indexOf(":");
    if (sep === -1) continue;
    map.set(entry.slice(0, sep).trim(), entry.slice(sep + 1).trim());
  }
  return map;
})();

// Try to load SDK from multiple possible locations (dev vs built)
function loadSDK(): string {
  const paths = [
    resolve(__dirname, "../../sdk/weblens.js"),  // dev: running from server/
    resolve(__dirname, "../sdk/weblens.js"),      // built: running from dist/server/
  ];
  for (const p of paths) {
    try { return readFileSync(p, "utf-8"); } catch {}
  }
  return "// WebLens SDK not found";
}

export function startServer(port: number = 8080): void {
  const sdkSource = loadSDK();

  // ── HTTP server (serves SDK + health) ──

  const httpServer = createServer((req: IncomingMessage, res: ServerResponse) => {
    // CORS headers for SDK loading from any origin
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET");

    if (req.url === "/weblens.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.end(sdkSource);
      return;
    }

    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    res.writeHead(404);
    res.end("Not found");
  });

  // ── WebSocket server ──

  const wss = new WebSocketServer({ server: httpServer });

  // Track connection → (room, id) for cleanup on disconnect
  const connectionMap = new WeakMap<WebSocket, { room: string; id: string }>();

  wss.on("connection", (ws: WebSocket) => {
    ws.on("message", (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const msgType = msg.type as string;

      // ── Registration ──
      if (msgType === "register") {
        const roomName = (msg.room as string) || "default";
        const role = msg.role as string;

        // Token authentication (only when WEBLENS_ROOMS is configured)
        if (roomTokens) {
          const expectedToken = roomTokens.get(roomName);
          if (!expectedToken || msg.token !== expectedToken) {
            const reason = !expectedToken
              ? `unknown room "${roomName}"`
              : "invalid token";
            console.warn(`[auth] Rejected ${role} for room "${roomName}": ${reason}`);
            ws.send(JSON.stringify({ type: "error", message: "Invalid room token" }));
            ws.close();
            return;
          }
        }

        const room = getOrCreateRoom(roomName);

        let id: string;
        if (role === "agent") {
          id = room.addAgent(ws);
        } else {
          id = room.addClient(ws, msg.meta as any);
        }

        connectionMap.set(ws, { room: roomName, id });
        ws.send(JSON.stringify({ type: "registered", id, room: roomName }));
        return;
      }

      // All subsequent messages require registration
      const info = connectionMap.get(ws);
      if (!info) return;
      const room = getOrCreateRoom(info.room);

      // ── Agent → Client: evaluate ──
      if (msgType === "evaluate") {
        const target = msg.target as string;
        room.forwardToClient(target, JSON.stringify(msg));
        return;
      }

      // ── Client → Agents: result, console ──
      if (msgType === "result" || msgType === "console") {
        // Stamp with client ID
        (msg as Record<string, unknown>).from = info.id;
        room.forwardToAgents(JSON.stringify(msg));
        return;
      }
    });

    ws.on("close", () => {
      const info = connectionMap.get(ws);
      if (!info) return;
      const room = getOrCreateRoom(info.room);
      room.remove(info.id);
      cleanupRoom(info.room);
    });
  });

  httpServer.listen(port, () => {
    console.log(`WebLens server listening on :${port}`);
    console.log(`  SDK:       http://localhost:${port}/weblens.js`);
    console.log(`  WebSocket: ws://localhost:${port}`);
    console.log(`  Health:    http://localhost:${port}/health`);
    console.log(`  Auth:      ${roomTokens ? `${roomTokens.size} room(s) configured` : "disabled (open access)"}`);
  });
}
