import type { WebSocket } from "ws";
import type { ClientInfo, ClientMeta } from "../shared/types.js";

type Connection = {
  ws: WebSocket;
  id: string;
  role: "client" | "agent";
  meta?: ClientMeta;
  connectedAt: number;
};

let nextId = 1;

export class Room {
  readonly name: string;
  private clients = new Map<string, Connection>();
  private agents = new Map<string, Connection>();

  constructor(name: string) {
    this.name = name;
  }

  addClient(ws: WebSocket, meta?: ClientMeta): string {
    const id = `c${nextId++}`;
    const conn: Connection = { ws, id, role: "client", meta, connectedAt: Date.now() };
    this.clients.set(id, conn);

    // Notify all agents about new client
    const msg = JSON.stringify({
      type: "client_connected",
      client: this.clientInfo(conn),
    });
    for (const agent of this.agents.values()) {
      agent.ws.send(msg);
    }

    return id;
  }

  addAgent(ws: WebSocket): string {
    const id = `a${nextId++}`;
    this.agents.set(id, { ws, id, role: "agent", connectedAt: Date.now() });

    // Send current client list to the new agent
    ws.send(JSON.stringify({
      type: "clients",
      list: this.clientList(),
    }));

    return id;
  }

  remove(id: string): void {
    if (this.clients.has(id)) {
      this.clients.delete(id);
      // Notify agents
      const msg = JSON.stringify({ type: "client_disconnected", id });
      for (const agent of this.agents.values()) {
        agent.ws.send(msg);
      }
    } else {
      this.agents.delete(id);
    }
  }

  /** Forward an evaluate message from agent to target client(s) */
  forwardToClient(target: string, message: string): void {
    if (target === "*") {
      // Broadcast to all clients
      for (const client of this.clients.values()) {
        client.ws.send(message);
      }
    } else {
      const client = this.clients.get(target);
      if (client) {
        client.ws.send(message);
      }
    }
  }

  /** Forward a result/console message from client to all agents */
  forwardToAgents(message: string): void {
    for (const agent of this.agents.values()) {
      agent.ws.send(message);
    }
  }

  clientList(): ClientInfo[] {
    return Array.from(this.clients.values()).map((c) => this.clientInfo(c));
  }

  get isEmpty(): boolean {
    return this.clients.size === 0 && this.agents.size === 0;
  }

  private clientInfo(conn: Connection): ClientInfo {
    return {
      id: conn.id,
      meta: conn.meta ?? { ua: "unknown", url: "unknown", viewport: { width: 0, height: 0 } },
      connectedAt: conn.connectedAt,
    };
  }
}

// ── Room registry ──

const rooms = new Map<string, Room>();

export function getOrCreateRoom(name: string): Room {
  let room = rooms.get(name);
  if (!room) {
    room = new Room(name);
    rooms.set(name, room);
  }
  return room;
}

export function cleanupRoom(name: string): void {
  const room = rooms.get(name);
  if (room?.isEmpty) {
    rooms.delete(name);
  }
}
