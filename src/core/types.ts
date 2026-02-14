export type GatewayRequestFrame = {
  type: "req";
  id: string;
  method: string;
  params?: unknown;
};

export type GatewayResponseFrame = {
  type: "res";
  id: string;
  ok: boolean;
  payload?: unknown;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
};

export type GatewayEventFrame = {
  type: "event";
  event: string;
  payload?: unknown;
  seq?: number;
  stateVersion?: unknown;
};

export type NodeInvokeRequestPayload = {
  id: string;
  nodeId: string;
  command: string;
  paramsJSON?: string | null;
  timeoutMs?: number | null;
  idempotencyKey?: string | null;
};

export type NodeInvokeResultParams = {
  id: string;
  nodeId: string;
  ok: boolean;
  payload?: unknown;
  payloadJSON?: string;
  error?: { code?: string; message?: string };
};

export type GatewayClientInfo = {
  id: "node-host";
  displayName?: string;
  version: string;
  platform: string;
  mode: "node";
  instanceId?: string;
};

export type GatewayConnectParams = {
  minProtocol: number;
  maxProtocol: number;
  client: GatewayClientInfo;
  caps?: string[];
  commands?: string[];
  permissions?: Record<string, boolean>;
  pathEnv?: string;
  role: "node";
  scopes: string[];
  device: {
    id: string;
    publicKey: string;
    signature: string;
    signedAt: number;
    nonce?: string;
  };
  auth?: {
    token?: string;
    password?: string;
  };
};

export type InvokeResult = {
  ok: boolean;
  payload?: unknown;
  error?: { code: string; message: string };
};

export type CommandHandler = (params: unknown, timeoutMs?: number | null) => Promise<unknown>;
