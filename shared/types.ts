// ── Roles ──

export type Role = "client" | "agent";

// ── Client → Server messages ──

export type RegisterMessage = {
  type: "register";
  role: Role;
  room: string;
  meta?: ClientMeta;
};

export type ClientMeta = {
  ua: string;
  url: string;
  viewport: { width: number; height: number };
};

// ── Agent → Server messages ──

export type EvaluateMessage = {
  type: "evaluate";
  target: string; // client ID or "*" for broadcast
  id: string;     // correlation ID for matching response
  code: string;
};

// ── Server → Agent messages ──

export type ClientsMessage = {
  type: "clients";
  list: ClientInfo[];
};

export type ClientInfo = {
  id: string;
  meta: ClientMeta;
  connectedAt: number;
};

export type ResultMessage = {
  type: "result";
  from: string;  // client ID
  id: string;    // correlation ID
  data: unknown;
  error?: string;
};

export type ConsoleMessage = {
  type: "console";
  from: string;
  level: "log" | "warn" | "error" | "info" | "debug";
  args: unknown[];
};

export type ClientConnectedMessage = {
  type: "client_connected";
  client: ClientInfo;
};

export type ClientDisconnectedMessage = {
  type: "client_disconnected";
  id: string;
};

// ── Union types ──

export type ClientToServer = RegisterMessage | ResultMessage | ConsoleMessage;
export type AgentToServer = RegisterMessage | EvaluateMessage;
export type ServerToAgent =
  | ClientsMessage
  | ResultMessage
  | ConsoleMessage
  | ClientConnectedMessage
  | ClientDisconnectedMessage;
export type ServerToClient = EvaluateMessage;
