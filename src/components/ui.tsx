import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

const variants = {
  primary: 'bg-orange font-medium text-void hover:bg-orange-hi disabled:bg-raise disabled:text-dim',
  cell: 'text-dim hover:bg-raise hover:text-fg disabled:hover:bg-transparent disabled:hover:text-dim'
};

type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof variants };

export function Button({ variant = 'cell', className, ...props }: ButtonProps) {
  return (
    <button
      type='button'
      className={cn(
        'inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 px-3 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className
      )}
      {...props}
    />
  );
}

/** A row of hard cells split by 1px rules, like a terminal tab strip. */
export function Bar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-10 shrink-0 items-stretch divide-x divide-line border-b border-line bg-chrome', className)}>
      {children}
    </div>
  );
}

/** One selectable cell inside a Bar. */
export function Cell({
  active,
  className,
  ...props
}: ComponentProps<'button'> & { active?: boolean }) {
  return (
    <button
      type='button'
      className={cn(
        'flex shrink-0 cursor-pointer items-center px-3 text-dim hover:text-fg',
        active && 'bg-void text-fg shadow-[inset_0_-2px_0_var(--color-orange)]',
        className
      )}
      {...props}
    />
  );
}

/** Gray `#` comment, the label style for every section. */
export function Comment({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-dim', className)}># {children}</span>;
}

export function Key({ children }: { children: ReactNode }) {
  return <span className='text-orange'>{children}</span>;
}
