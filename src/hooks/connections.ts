import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_URL,
  openTransport,
  type Status,
  type Transport,
  type TransportConfig,
  type TransportEvent
} from '@/lib/transports';

export type Connection = TransportConfig & {
  id: string;
  name: string;
  /** socket.io event used by Send. */
  event: string;
  payload: string;
  /** Sent payloads, oldest first. */
  history: string[];
};

export type LogEntry = TransportEvent & { id: number; at: number };

export type Columns = 1 | 2 | 3;

type State = {
  connections: Connection[];
  status: Record<string, Status>;
  logs: Record<string, LogEntry[]>;
  columns: Columns;
  /** Index of the first visible connection. */
  start: number;
  add: () => void;
  remove: (id: string) => void;
  update: (id: string, patch: Partial<Omit<Connection, 'id'>>) => void;
  connect: (id: string) => void;
  disconnect: (id: string) => void;
  send: (id: string) => void;
  clearLog: (id: string) => void;
  show: (id: string) => void;
  setColumns: (columns: Columns) => void;
  reset: () => void;
};

const MAX_LOG = 500;
const MAX_HISTORY = 50;
const transports = new Map<string, Transport>();
// Bumped on every connect/disconnect so callbacks from replaced transports are ignored.
const generations = new Map<string, number>();
let nextLogId = 0;

const bump = (id: string) => {
  const gen = (generations.get(id) ?? 0) + 1;
  generations.set(id, gen);
  return gen;
};

function nextName(connections: Connection[]) {
  for (let n = connections.length + 1; ; n++) {
    const name = `Conexão ${n}`;
    if (!connections.some(c => c.name === name)) return name;
  }
}

function newConnection(connections: Connection[]): Connection {
  const last = connections.at(-1);
  return {
    protocol: last?.protocol ?? 'socketio',
    url: last?.url ?? DEFAULT_URL.socketio,
    auth: last?.auth ?? '',
    headers: last?.headers ?? '',
    subprotocols: last?.subprotocols ?? '',
    event: last?.event ?? 'message',
    payload: last?.payload ?? '{\n  "hello": "world"\n}',
    history: [],
    id: crypto.randomUUID(),
    name: nextName(connections)
  };
}

/** socket.io: valid JSON goes as a value, anything else as a string. */
function socketIoData(text: string): unknown {
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const clampStart = (start: number, count: number, columns: number) =>
  Math.max(0, Math.min(start, count - columns));

export const useConnections = create<State>()(
  persist(
    (set, get) => {
      const append = (id: string, event: TransportEvent) =>
        set(state => ({
          logs: {
            ...state.logs,
            [id]: [
              ...(state.logs[id] ?? []).slice(-(MAX_LOG - 1)),
              { ...event, id: nextLogId++, at: Date.now() }
            ]
          }
        }));
      const setStatus = (id: string, status: Status) =>
        set(state => ({ status: { ...state.status, [id]: status } }));

      return {
        connections: [],
        status: {},
        logs: {},
        columns: 2,
        start: 0,

        add: () => {
          const connection = newConnection(get().connections);
          set(state => ({ connections: [...state.connections, connection] }));
          get().show(connection.id);
          get().connect(connection.id);
        },

        remove: id => {
          get().disconnect(id);
          set(state => {
            const connections = state.connections.filter(c => c.id !== id);
            const logs = { ...state.logs };
            delete logs[id];
            return {
              connections,
              logs,
              start: clampStart(state.start, connections.length, state.columns)
            };
          });
        },

        update: (id, patch) =>
          set(state => ({
            connections: state.connections.map(c => (c.id === id ? { ...c, ...patch } : c))
          })),

        connect: id => {
          const connection = get().connections.find(c => c.id === id);
          if (!connection) return;
          const gen = bump(id);
          transports.get(id)?.close();
          transports.delete(id);
          append(id, { direction: 'system', text: `conectando a ${connection.url}`, tone: 'info' });
          try {
            const transport = openTransport(connection, {
              onStatus: status => {
                if (generations.get(id) === gen) setStatus(id, status);
              },
              onEvent: event => append(id, event)
            });
            transports.set(id, transport);
          } catch (error) {
            setStatus(id, 'disconnected');
            append(id, {
              direction: 'system',
              text: error instanceof Error ? error.message : String(error),
              tone: 'error'
            });
          }
        },

        disconnect: id => {
          bump(id);
          const transport = transports.get(id);
          transports.delete(id);
          transport?.close();
          setStatus(id, 'disconnected');
        },

        send: id => {
          const connection = get().connections.find(c => c.id === id);
          const transport = transports.get(id);
          if (!connection) return;
          if (!transport) {
            append(id, {
              direction: 'system',
              text: 'não conectado. clique em conectar primeiro.',
              tone: 'error'
            });
            return;
          }
          const { protocol, event, payload, history } = connection;
          if (protocol === 'socketio') transport.send(event.trim() || 'message', socketIoData(payload));
          // Native frames go out exactly as typed.
          else transport.send(null, payload);

          if (payload.trim() && history.at(-1) !== payload) {
            get().update(id, { history: [...history, payload].slice(-MAX_HISTORY) });
          }
        },

        clearLog: id => set(state => ({ logs: { ...state.logs, [id]: [] } })),

        show: id =>
          set(state => {
            const index = state.connections.findIndex(c => c.id === id);
            if (index === -1) return state;
            let start = state.start;
            if (index < start) start = index;
            if (index >= start + state.columns) start = index - state.columns + 1;
            return { start: clampStart(start, state.connections.length, state.columns) };
          }),

        setColumns: columns =>
          set(state => ({
            columns,
            start: clampStart(state.start, state.connections.length, columns)
          })),

        reset: () => {
          for (const id of transports.keys()) get().disconnect(id);
          set({ connections: [], logs: {}, status: {}, start: 0, columns: 2 });
          bootConnections();
        }
      };
    },
    {
      name: 'ws-tester-connections',
      version: 1,
      partialize: ({ connections, columns, start }) => ({ connections, columns, start })
    }
  )
);

/** Seeds two connections on first run and reconnects every saved one. */
export function bootConnections() {
  const store = useConnections.getState();
  if (store.connections.length === 0) {
    store.add();
    store.add();
    return;
  }
  for (const connection of store.connections) store.connect(connection.id);
}
