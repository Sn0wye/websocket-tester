import { io } from 'socket.io-client';

export type Protocol = 'websocket' | 'socketio';

export type TransportConfig = {
  protocol: Protocol;
  url: string;
  /** socket.io: JSON object sent as the handshake `auth` payload. */
  auth: string;
  /** socket.io: JSON object of extra headers (browsers send them on polling only). */
  headers: string;
  /** native WebSocket: comma-separated subprotocols. */
  subprotocols: string;
};

export type Status = 'disconnected' | 'connecting' | 'connected';

export type TransportEvent =
  | {
      direction: 'in' | 'out';
      /** socket.io event name, or null for native WebSocket frames. */
      event: string | null;
      data: unknown;
      bytes: number;
    }
  | {
      direction: 'system';
      text: string;
      tone: 'info' | 'success' | 'error';
    };

export type Transport = {
  send: (event: string | null, data: unknown) => void;
  close: () => void;
};

type Handlers = {
  onStatus: (status: Status) => void;
  onEvent: (event: TransportEvent) => void;
};

export const DEFAULT_URL: Record<Protocol, string> = {
  socketio: 'http://localhost:8080',
  websocket: 'ws://localhost:8081'
};

export const PROTOCOL_LABEL: Record<Protocol, string> = {
  websocket: 'WebSocket',
  socketio: 'Socket.IO'
};

const encoder = new TextEncoder();
const byteSize = (value: unknown) =>
  value === undefined
    ? 0
    : encoder.encode(typeof value === 'string' ? value : JSON.stringify(value)).length;

/** Parses a JSON object field; throws a readable error for the log. */
function parseObject(field: string, text: string) {
  if (!text.trim()) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${field} não é um JSON válido`);
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${field} precisa ser um objeto JSON`);
  }
  return value as Record<string, string>;
}

/** Shows text frames as JSON when they parse, so the log can pretty-print them. */
function decodeFrame(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

function connectSocketIo(config: TransportConfig, h: Handlers): Transport {
  const auth = parseObject('Auth', config.auth);
  const headers = parseObject('Headers', config.headers);
  const socket = io(config.url, { auth, extraHeaders: headers });
  const unwrap = (args: unknown[]) => (args.length === 1 ? args[0] : args);

  socket.on('connect', () => {
    h.onStatus('connected');
    h.onEvent({ direction: 'system', text: `conexão estabelecida (id ${socket.id})`, tone: 'success' });
  });
  socket.on('disconnect', reason => {
    h.onStatus(socket.active ? 'connecting' : 'disconnected');
    h.onEvent({ direction: 'system', text: `desconectado: ${reason}`, tone: 'info' });
  });
  socket.on('connect_error', error => {
    h.onStatus(socket.active ? 'connecting' : 'disconnected');
    h.onEvent({
      direction: 'system',
      text: `falha ao conectar: ${error.message}${socket.active ? '. tentando de novo…' : ''}`,
      tone: 'error'
    });
  });
  socket.onAny((event, ...args) =>
    h.onEvent({ direction: 'in', event, data: unwrap(args), bytes: byteSize([event, ...args]) })
  );
  socket.onAnyOutgoing((event, ...args) =>
    h.onEvent({ direction: 'out', event, data: unwrap(args), bytes: byteSize([event, ...args]) })
  );

  return {
    send: (event, data) =>
      data === undefined ? socket.emit(event ?? 'message') : socket.emit(event ?? 'message', data),
    close: () => socket.disconnect()
  };
}

function connectWebSocket(config: TransportConfig, h: Handlers): Transport {
  const protocols = config.subprotocols
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
  const ws = new WebSocket(config.url, protocols);
  ws.binaryType = 'arraybuffer';
  const openedAt = { value: 0 };

  ws.onopen = () => {
    openedAt.value = Date.now();
    h.onStatus('connected');
    const extra = ws.protocol ? ` (subprotocolo ${ws.protocol})` : '';
    h.onEvent({ direction: 'system', text: `conexão estabelecida${extra}`, tone: 'success' });
  };
  ws.onmessage = e => {
    const isText = typeof e.data === 'string';
    h.onEvent({
      direction: 'in',
      event: null,
      data: isText ? decodeFrame(e.data) : `[binário, ${(e.data as ArrayBuffer).byteLength} bytes]`,
      bytes: isText ? byteSize(e.data) : (e.data as ArrayBuffer).byteLength
    });
  };
  // The browser hides error details; the close event that follows has the code.
  ws.onerror = () =>
    h.onEvent({ direction: 'system', text: `não foi possível falar com ${config.url}`, tone: 'error' });
  ws.onclose = e => {
    h.onStatus('disconnected');
    const after = openedAt.value ? ` após ${Math.round((Date.now() - openedAt.value) / 1000)}s` : '';
    h.onEvent({
      direction: 'system',
      text: `fechada${after} (código ${e.code}${e.reason ? `: ${e.reason}` : ''})`,
      tone: e.wasClean ? 'info' : 'error'
    });
  };

  return {
    send: (_event, data) => {
      if (ws.readyState !== WebSocket.OPEN) {
        h.onEvent({ direction: 'system', text: 'não conectado. clique em conectar primeiro.', tone: 'error' });
        return;
      }
      const frame = data === undefined ? '' : typeof data === 'string' ? data : JSON.stringify(data);
      ws.send(frame);
      h.onEvent({ direction: 'out', event: null, data: decodeFrame(frame), bytes: byteSize(frame) });
    },
    close: () => ws.close(1000)
  };
}

/** Opens a connection; throws if the config itself is invalid. */
export function openTransport(config: TransportConfig, handlers: Handlers) {
  handlers.onStatus('connecting');
  return config.protocol === 'socketio'
    ? connectSocketIo(config, handlers)
    : connectWebSocket(config, handlers);
}
