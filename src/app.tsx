import { useEffect, useState } from 'react';
import { ConnectionPanel } from '@/components/connection-panel';
import { Button, Cell } from '@/components/ui';
import { type Columns, useConnections } from '@/hooks/connections';
import { cn } from '@/lib/utils';

const STATUS_GLYPH = { connected: '●', connecting: '◌', disconnected: '○' } as const;

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return <time>{now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>;
}

export function App() {
  const connections = useConnections(s => s.connections);
  const status = useConnections(s => s.status);
  const columns = useConnections(s => s.columns);
  const start = useConnections(s => s.start);
  const { add, show, setColumns, reset } = useConnections.getState();

  const visible = connections.slice(start, start + columns);
  // Bottom bar cells: the active ones flip to solid orange.
  const barCell = (active: boolean) =>
    cn('h-full', active ? 'bg-orange text-void shadow-none hover:text-void' : 'hover:bg-raise');

  return (
    <div className='flex h-full flex-col'>
      {connections.length === 0 ? (
        <div className='flex flex-1 flex-col items-center justify-center gap-4'>
          <p className='cursor text-dim'># nenhuma conexão aberta</p>
          <Button variant='primary' onClick={add}>
            nova conexão
          </Button>
        </div>
      ) : (
        <main
          className='grid min-h-0 flex-1 divide-x divide-line max-md:grid-cols-1!'
          style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}
        >
          {visible.map(connection => (
            <ConnectionPanel key={connection.id} connection={connection} />
          ))}
        </main>
      )}

      {/* tmux-style status line: windows on the left, layout and clock on the right. */}
      <footer className='flex h-8 shrink-0 items-stretch divide-x divide-line border-t border-line bg-chrome'>
        <span className='flex items-center bg-orange px-3 font-semibold text-void'>ws-tester</span>
        <nav aria-label='Conexões' className='flex min-w-0 items-stretch divide-x divide-line overflow-x-auto'>
          {connections.map((connection, index) => {
            const isVisible = index >= start && index < start + columns;
            return (
              <Cell
                key={connection.id}
                aria-current={isVisible ? 'true' : undefined}
                onClick={() => show(connection.id)}
                className={cn(barCell(false), isVisible && 'bg-void text-fg shadow-[inset_0_2px_0_var(--color-orange)]')}
              >
                <span className='mr-1.5 text-dim'>{index}</span>
                {connection.name || 'sem-nome'}
                <span className={cn('ml-2', status[connection.id] === 'connected' ? 'text-orange' : 'text-dim')}>
                  {STATUS_GLYPH[status[connection.id] ?? 'disconnected']}
                </span>
              </Cell>
            );
          })}
          <Cell onClick={add} className={barCell(false)}>
            <span className='mr-1.5 text-orange'>+</span>nova
          </Cell>
        </nav>

        <span className='flex-1 border-r border-line' aria-hidden />

        <div className='flex items-stretch divide-x divide-line max-md:hidden'>
          <span className='flex items-center px-3 text-dim'>painéis</span>
          <span role='radiogroup' aria-label='Painéis lado a lado' className='flex divide-x divide-line'>
            {([1, 2, 3] as Columns[]).map(n => (
              <Cell
                key={n}
                role='radio'
                aria-checked={columns === n}
                aria-label={`${n} ${n === 1 ? 'painel' : 'painéis'}`}
                onClick={() => setColumns(n)}
                className={barCell(columns === n)}
              >
                {n}
              </Cell>
            ))}
          </span>
          <Cell
            className={cn(barCell(false), 'hover:text-alarm')}
            onClick={() => {
              if (confirm('Resetar fecha todas as conexões e apaga as configurações salvas. Continuar?')) reset();
            }}
          >
            resetar
          </Cell>
          <span className='flex items-center px-3 text-fg'>
            <Clock />
          </span>
        </div>
      </footer>
    </div>
  );
}
