import WebSocket from "ws";
import type {
  ClientInfo,
  ServerToAgent,
  ResultMessage,
} from "../shared/types.js";

type ConsoleHandler = (clientId: string, level: string, args: unknown[]) => void;
type ClientHandler = (client: ClientInfo) => void;
type DisconnectHandler = (clientId: string) => void;

export class WebLens {
  private ws: WebSocket | null = null;
  private url: string;
  private room: string;
  private pendingEvals = new Map<string, {
    resolve: (value: unknown) => void;
    reject: (reason: Error) => void;
  }>();
  private evalCounter = 0;
  private clientList: ClientInfo[] = [];
  private readyPromise: Promise<void>;
  private readyResolve!: () => void;

  // Event handlers
  private consoleHandlers: ConsoleHandler[] = [];
  private clientConnectedHandlers: ClientHandler[] = [];
  private clientDisconnectedHandlers: DisconnectHandler[] = [];

  constructor(url: string, room: string = "default") {
    this.url = url;
    this.room = room;
    this.readyPromise = new Promise((r) => { this.readyResolve = r; });
    this.connect();
  }

  private connect(): void {
    this.ws = new WebSocket(this.url);

    this.ws.on("open", () => {
      this.ws!.send(JSON.stringify({
        type: "register",
        role: "agent",
        room: this.room,
      }));
    });

    this.ws.on("message", (raw) => {
      let msg: ServerToAgent;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      switch (msg.type) {
        case "clients":
          this.clientList = msg.list;
          this.readyResolve();
          break;

        case "client_connected":
          this.clientList.push(msg.client);
          for (const h of this.clientConnectedHandlers) h(msg.client);
          break;

        case "client_disconnected":
          this.clientList = this.clientList.filter((c) => c.id !== msg.id);
          for (const h of this.clientDisconnectedHandlers) h(msg.id);
          break;

        case "result": {
          const pending = this.pendingEvals.get(msg.id);
          if (pending) {
            this.pendingEvals.delete(msg.id);
            if (msg.error) {
              pending.reject(new Error(msg.error));
            } else {
              pending.resolve(msg.data);
            }
          }
          break;
        }

        case "console":
          for (const h of this.consoleHandlers) {
            h(msg.from, msg.level, msg.args);
          }
          break;
      }
    });

    this.ws.on("close", () => {
      // Reject all pending evaluations
      for (const [, pending] of this.pendingEvals) {
        pending.reject(new Error("Connection closed"));
      }
      this.pendingEvals.clear();
    });
  }

  /** Wait for connection to be established and client list received */
  async ready(): Promise<void> {
    return this.readyPromise;
  }

  /** Get list of connected clients */
  async clients(): Promise<ClientInfo[]> {
    await this.ready();
    return [...this.clientList];
  }

  /** Execute JS on a specific client */
  async evaluate(target: string, code: string, timeoutMs: number = 10000): Promise<unknown> {
    await this.ready();
    const id = `eval-${++this.evalCounter}`;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingEvals.delete(id);
        reject(new Error(`Evaluate timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingEvals.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      this.ws?.send(JSON.stringify({
        type: "evaluate",
        target,
        id,
        code,
      }));
    });
  }

  /** Execute JS on all connected clients, returns Map<clientId, result> */
  async evaluateAll(code: string, timeoutMs: number = 10000): Promise<Map<string, unknown>> {
    await this.ready();
    const results = new Map<string, unknown>();
    const promises = this.clientList.map(async (client) => {
      try {
        const result = await this.evaluate(client.id, code, timeoutMs);
        results.set(client.id, result);
      } catch (err) {
        results.set(client.id, { __error: true, message: (err as Error).message });
      }
    });
    await Promise.all(promises);
    return results;
  }

  /** Subscribe to console.log from devices */
  onConsole(handler: ConsoleHandler): () => void {
    this.consoleHandlers.push(handler);
    return () => {
      this.consoleHandlers = this.consoleHandlers.filter((h) => h !== handler);
    };
  }

  /** Subscribe to new client connections */
  onClientConnected(handler: ClientHandler): () => void {
    this.clientConnectedHandlers.push(handler);
    return () => {
      this.clientConnectedHandlers = this.clientConnectedHandlers.filter((h) => h !== handler);
    };
  }

  /** Subscribe to client disconnections */
  onClientDisconnected(handler: DisconnectHandler): () => void {
    this.clientDisconnectedHandlers.push(handler);
    return () => {
      this.clientDisconnectedHandlers = this.clientDisconnectedHandlers.filter((h) => h !== handler);
    };
  }

  /** Close the connection */
  close(): void {
    this.ws?.close();
  }
}
