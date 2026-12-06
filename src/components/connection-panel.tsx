import { useMemo, useRef, useState } from 'react';
import { Editor } from '@/components/editor';
import { LogView } from '@/components/log-view';
import { Bar, Button, Cell, Comment, Key } from '@/components/ui';
import { type Connection, useConnections } from '@/hooks/connections';
import { DEFAULT_URL, PROTOCOL_LABEL, type Protocol } from '@/lib/transports';
import { cn, formatBytes } from '@/lib/utils';

const STATUS = {
  connected: { label: 'conectado', glyph: '●', className: 'text-orange' },
  connecting: { label: 'conectando', glyph: '◌', className: 'animate-pulse text-orange' },
  disconnected: { label: 'desconectado', glyph: '○', className: 'text-dim' }
} as const;

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
// A section that shows the "active line" bar while you work inside it.
const section = 'border-b border-line focus-within:shadow-[inset_2px_0_0_var(--color-orange)]';
const field =
  'min-w-0 border border-line bg-void px-2 py-1.5 text-fg placeholder:text-dim/60 focus:border-orange focus:outline-none';

export function ConnectionPanel({ connection }: { connection: Connection }) {
  const { id } = connection;
  const status = useConnections(s => s.status[id] ?? 'disconnected');
  const log = useConnections(s => s.logs[id]);
  const { update, connect, disconnect, send, remove } = useConnections.getState();
  const [optionsOpen, setOptionsOpen] = useState(false);

  const stats = useMemo(() => {
    const s = { sent: 0, sentBytes: 0, received: 0, receivedBytes: 0 };
    for (const entry of log ?? []) {
      if (entry.direction === 'out') {
        s.sent++;
        s.sentBytes += entry.bytes;
      } else if (entry.direction === 'in') {
        s.received++;
        s.receivedBytes += entry.bytes;
      }
    }
    return s;
  }, [log]);

  const setProtocol = (protocol: Protocol) => {
    // Swap the URL too when it is still the other protocol's default.
    const url =
      connection.url === DEFAULT_URL[connection.protocol] ? DEFAULT_URL[protocol] : connection.url;
    update(id, { protocol, url });
  };

  return (
    <section className='flex h-full min-h-0 min-w-0 flex-col' aria-label={connection.name}>
      <Bar>
        <input
          aria-label='Nome da conexão'
          value={connection.name}
          onChange={e => update(id, { name: e.target.value })}
          className='w-0 min-w-24 flex-1 bg-transparent px-3 text-fg focus:bg-void focus:outline-none'
        />
        <span role='radiogroup' aria-label='Protocolo' className='flex divide-x divide-line'>
          {(['websocket', 'socketio'] as const).map(protocol => (
            <Cell
              key={protocol}
              role='radio'
              aria-checked={connection.protocol === protocol}
              active={connection.protocol === protocol}
              onClick={() => setProtocol(protocol)}
            >
              {PROTOCOL_LABEL[protocol].toLowerCase()}
            </Cell>
          ))}
        </span>
        <Cell aria-label={`Fechar ${connection.name}`} onClick={() => remove(id)} className='hover:text-alarm'>
          ✕
        </Cell>
      </Bar>

      <div className={section}>
        <form
          className='flex h-10 items-stretch border-b border-line'
          onSubmit={e => {
            e.preventDefault();
            if (status === 'disconnected') connect(id);
            else disconnect(id);
          }}
        >
          <span aria-hidden className='flex items-center pr-2 pl-3 text-orange'>❯</span>
          <input
            aria-label='URL do servidor'
            value={connection.url}
            onChange={e => update(id, { url: e.target.value })}
            placeholder={DEFAULT_URL[connection.protocol]}
            spellCheck={false}
            className='min-w-0 flex-1 bg-transparent text-fg placeholder:text-dim/60 focus:outline-none'
          />
          <Button
            type='submit'
            variant={status === 'disconnected' ? 'primary' : 'cell'}
            className={cn('h-auto px-5', status !== 'disconnected' && 'border-l border-line')}
          >
            {status === 'disconnected' ? 'conectar' : status === 'connecting' ? 'cancelar' : 'desconectar'}
          </Button>
        </form>

        <div className='flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-2.5 text-dim'>
          <span className={STATUS[status].className}>
            {STATUS[status].glyph} {STATUS[status].label}
          </span>
          <span>
            <span className='text-orange'>↑</span> {stats.sent} ({formatBytes(stats.sentBytes)})
          </span>
          <span>
            <span className='text-fg'>↓</span> {stats.received} ({formatBytes(stats.receivedBytes)})
          </span>
          <button
            type='button'
            aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen(o => !o)}
            className='ml-auto cursor-pointer hover:text-fg'
          >
            opções {optionsOpen ? '▾' : '▸'}
          </button>
        </div>

        {optionsOpen && <ConnectionOptions connection={connection} />}
      </div>

      <MessageSection connection={connection} onSend={() => send(id)} />

      <LogView connection={connection} entries={log ?? []} />
    </section>
  );
}

function jsonState(text: string) {
  if (!text.trim()) return 'empty' as const;
  try {
    JSON.parse(text);
    return 'valid' as const;
  } catch {
    return 'invalid' as const;
  }
}

function MessageSection({ connection, onSend }: { connection: Connection; onSend: () => void }) {
  const { id, payload, history, protocol, event } = connection;
  const update = useConnections.getState().update;
  const setPayload = (value: string) => update(id, { payload: value });
  // Position while browsing history with Alt+↑/↓; resets when you type.
  const historyIndex = useRef<number | null>(null);
  const json = jsonState(payload);

  const browseHistory = (step: -1 | 1) => {
    if (history.length === 0) return;
    let next = (historyIndex.current ?? history.length) + step;
    // Skip the entry that matches what is already in the editor.
    if (historyIndex.current === null && history[next] === payload) next += step;
    next = Math.max(0, Math.min(history.length - 1, next));
    historyIndex.current = next;
    setPayload(history[next]);
  };

  const reformat = (indent?: number) => {
    if (json === 'valid') setPayload(JSON.stringify(JSON.parse(payload), null, indent));
  };

  return (
    <div className={cn(section, 'shrink-0')}>
      <div className='flex flex-wrap items-center gap-x-4 gap-y-1 px-3 pt-2.5 pb-1'>
        <Comment>mensagem</Comment>
        {protocol === 'socketio' && (
          <label className='flex items-center gap-1.5 text-dim'>
            evento
            <input
              aria-label='Evento do Socket.IO'
              value={event}
              onChange={e => update(id, { event: e.target.value })}
              placeholder='message'
              spellCheck={false}
              size={Math.max(event.length, 7)}
              className='border-b border-line bg-transparent text-orange placeholder:text-dim/60 focus:border-orange focus:outline-none'
            />
          </label>
        )}
        <span className={cn('ml-auto', json === 'valid' ? 'text-fg' : 'text-dim')}>
          {json === 'valid' ? 'json ✓' : json === 'invalid' ? 'texto puro' : 'vazio'}
        </span>
      </div>

      <div className='h-32 pl-2'>
        <Editor
          value={payload}
          onChange={value => {
            // Monaco echoes our own history updates; only real typing resets browsing.
            const index = historyIndex.current;
            if (index === null || value !== history[index]) historyIndex.current = null;
            setPayload(value);
          }}
          onSubmit={onSend}
          onHistory={browseHistory}
        />
      </div>

      <div className='flex h-10 items-stretch border-t border-line'>
        <span className='flex min-w-0 flex-1 items-center gap-4 overflow-hidden px-3 whitespace-nowrap text-dim'>
          <span>
            <Key>{isMac ? '⌘↵' : 'ctrl+↵'}</Key> enviar
          </span>
          <span>
            <Key>{isMac ? '⌥↑↓' : 'alt+↑↓'}</Key> histórico
          </span>
          <span>{payload.length} chars</span>
        </span>
        <span className='flex divide-x divide-line border-l border-line'>
          <Button disabled={json !== 'valid'} onClick={() => reformat(2)} className='h-auto'>
            formatar
          </Button>
          <Button disabled={json !== 'valid'} onClick={() => reformat()} className='h-auto'>
            minificar
          </Button>
        </span>
        <Button variant='primary' onClick={onSend} className='h-auto px-6'>
          enviar
        </Button>
      </div>
    </div>
  );
}

function ConnectionOptions({ connection }: { connection: Connection }) {
  const { id, protocol } = connection;
  const { update, connect } = useConnections.getState();
  const label = 'flex flex-col gap-1.5 text-dim';

  return (
    <form
      className='flex flex-col gap-3 border-t border-line px-3 py-3'
      onSubmit={e => {
        e.preventDefault();
        connect(id);
      }}
    >
      {protocol === 'socketio' ? (
        <>
          <label className={label}>
            <Comment>auth: json enviado no handshake</Comment>
            <textarea
              rows={2}
              value={connection.auth}
              onChange={e => update(id, { auth: e.target.value })}
              placeholder='{ "auth_session": "..." }'
              spellCheck={false}
              className={field}
            />
          </label>
          <label className={label}>
            <Comment>headers: json, o navegador só envia no polling</Comment>
            <textarea
              rows={2}
              value={connection.headers}
              onChange={e => update(id, { headers: e.target.value })}
              placeholder='{ "auth_session": "..." }'
              spellCheck={false}
              className={field}
            />
          </label>
        </>
      ) : (
        <label className={label}>
          <Comment>subprotocolos, separados por vírgula</Comment>
          <input
            value={connection.subprotocols}
            onChange={e => update(id, { subprotocols: e.target.value })}
            placeholder='chat, v2'
            spellCheck={false}
            className={field}
          />
        </label>
      )}
      <div className='flex flex-wrap items-center gap-3'>
        <Button type='submit' variant='primary'>
          aplicar e reconectar
        </Button>
        <Comment>
          {protocol === 'socketio'
            ? 'query string vai na URL'
            : 'websocket no navegador não aceita headers, use a query da URL'}
        </Comment>
      </div>
    </form>
  );
}
