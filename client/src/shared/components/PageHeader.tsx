import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface PageHeaderProps {
  icon: LucideIcon;
  title: ReactNode;
  /** Buttons on the right of the title, e.g. "Create". */
  actions?: ReactNode;
  className?: string;
}

/** The heading of a portal page: a gradient strip, an icon and the title. It carries no subtitle. */
export function PageHeader({ icon: Icon, title, actions, className = '' }: PageHeaderProps) {
  return (
    <header className={`app-surface-elevated overflow-hidden rounded-2xl ${className}`}>
      <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-teal-500 via-emerald-400 to-sky-400" />
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden="true" className="app-icon-badge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"><Icon className="h-6 w-6" /></span>
          <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">{title}</h1>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
