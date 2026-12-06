import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bar, Cell } from '@/components/ui';
import { type Connection, type LogEntry, useConnections } from '@/hooks/connections';
import { formatBytes } from '@/lib/utils';

const FILTERS = {
  all: { label: 'todos', match: () => true },
  out: { label: 'enviados', match: (e: LogEntry) => e.direction === 'out' },
  in: { label: 'recebidos', match: (e: LogEntry) => e.direction === 'in' },
  info: { label: 'info', match: (e: LogEntry) => e.direction === 'system' && e.tone !== 'error' },
  error: { label: 'erros', match: (e: LogEntry) => e.direction === 'system' && e.tone === 'error' }
} as const;

type Filter = keyof typeof FILTERS;

const time = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour12: false });

function formatData(data: unknown, pretty: boolean) {
  if (data === undefined) return '';
  if (typeof data === 'string') return data;
  return JSON.stringify(data, null, pretty ? 2 : undefined);
}

function searchText(entry: LogEntry) {
  return (
    entry.direction === 'system' ? entry.text : `${entry.event ?? ''} ${formatData(entry.data, false)}`
  ).toLowerCase();
}

export function LogView({ connection, entries }: { connection: Connection; entries: LogEntry[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [pretty, setPretty] = useState(true);
  const clearLog = useConnections(s => s.clearLog);
  const scrollRef = useRef<HTMLOListElement>(null);
  const stickToBottom = useRef(true);

  // Keep the line number of each entry stable while filtering.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries
      .map((entry, index) => ({ entry, line: index + 1 }))
      .filter(({ entry }) => FILTERS[filter].match(entry) && (!q || searchText(entry).includes(q)));
  }, [entries, filter, query]);

  // Terminal behaviour: new output lands at the bottom and follows unless you scrolled up.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [visible.length, pretty]);

  const exportLog = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${connection.name.replace(/\W+/g, '-').toLowerCase()}-log.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <Bar className='border-t-0'>
        <span role='tablist' aria-label='Filtrar mensagens' className='flex divide-x divide-line overflow-x-auto'>
          {(Object.keys(FILTERS) as Filter[]).map(key => (
            <Cell
              key={key}
              role='tab'
              aria-selected={filter === key}
              active={filter === key}
              onClick={() => setFilter(key)}
            >
              {FILTERS[key].label}
            </Cell>
          ))}
        </span>
        <label className='flex min-w-24 flex-1 items-center gap-1.5 px-3'>
          <span aria-hidden className='text-orange'>/</span>
          <input
            type='search'
            aria-label='Buscar no log'
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder='buscar'
            className='min-w-0 flex-1 bg-transparent text-fg placeholder:text-dim/60 focus:outline-none'
          />
        </label>
        <Cell aria-pressed={pretty} onClick={() => setPretty(p => !p)}>
          <span className={pretty ? 'text-orange' : undefined}>[{pretty ? 'x' : ' '}]</span>&nbsp;pretty
        </Cell>
        <Cell onClick={exportLog} disabled={entries.length === 0} className='disabled:cursor-not-allowed disabled:opacity-40'>
          exportar
        </Cell>
        <Cell
          onClick={() => clearLog(connection.id)}
          disabled={entries.length === 0}
          className='disabled:cursor-not-allowed disabled:opacity-40'
        >
          limpar
        </Cell>
      </Bar>

      <ol
        ref={scrollRef}
        onScroll={e => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
        }}
        className='min-h-0 flex-1 overflow-auto py-2'
      >
        {visible.map(({ entry, line }) => (
          <LogLine key={entry.id} entry={entry} line={line} pretty={pretty} />
        ))}
        {visible.length === 0 && (
          <li className='flex gap-4 px-3 leading-8'>
            <span className='w-8 text-right text-dim/50'>1</span>
            <span className='cursor text-dim'>
              # {entries.length === 0 ? 'aguardando mensagens' : 'nada corresponde ao filtro'}
            </span>
          </li>
        )}
      </ol>
    </div>
  );
}

const GLYPH = {
  out: { char: '>', className: 'text-orange', label: 'enviada' },
  in: { char: '<', className: 'text-fg', label: 'recebida' }
} as const;

const LogLine = memo(function LogLine({
  entry,
  line,
  pretty
}: {
  entry: LogEntry;
  line: number;
  pretty: boolean;
}) {
  let body;

  if (entry.direction === 'system') {
    // System events read like shell comments; errors break the pattern on purpose.
    body =
      entry.tone === 'error' ? (
        <span className='text-alarm'>! {entry.text}</span>
      ) : (
        <span className={entry.tone === 'success' ? 'text-orange' : 'text-dim'}># {entry.text}</span>
      );
  } else {
    const g = GLYPH[entry.direction];
    const glyph = (
      <span className={g.className} title={g.label}>
        {g.char}{' '}
      </span>
    );
    const data = formatData(entry.data, pretty);
    const multiline = pretty && data.includes('\n');
    body = (
      <>
        {glyph}
        {entry.event !== null && <span className='text-orange'>{entry.event}</span>}
        {entry.event !== null && data && (multiline ? '\n' : ' ')}
        {data || (entry.event === null ? <span className='text-dim'>(vazio)</span> : null)}
      </>
    );
  }

  return (
    <li className='log-line group flex gap-4 px-3 leading-6'>
      <span className='w-8 shrink-0 text-right text-dim/50 tabular-nums select-none group-hover:text-dim'>
        {line}
      </span>
      <time className='shrink-0 text-dim tabular-nums'>{time(entry.at)}</time>
      <pre className='min-w-0 flex-1 font-mono break-words whitespace-pre-wrap text-fg'>{body}</pre>
      {entry.direction !== 'system' && (
        <span className='shrink-0 text-dim tabular-nums'>{formatBytes(entry.bytes)}</span>
      )}
    </li>
  );
});
