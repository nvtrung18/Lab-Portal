import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Small building blocks shared by the project and research-group detail pages. */

export interface DetailTabItem<T extends string> {
  value: T;
  label: string;
  /** A number shown next to the label, e.g. how many groups the project has. */
  count?: number;
}

interface DetailTabsProps<T extends string> {
  tabs: Array<DetailTabItem<T>>;
  active: T;
  onChange: (value: T) => void;
  label: string;
}

/** One scrollable row of tabs: never wraps into a second row, however many tabs there are. */
export function DetailTabs<T extends string>({ tabs, active, onChange, label }: DetailTabsProps<T>) {
  return (
    <div className="-mx-1 overflow-x-auto overscroll-x-contain px-1 pb-1">
      <div
        aria-label={label}
        className="inline-flex min-w-full gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/70 sm:min-w-0"
        role="tablist"
      >
        {tabs.map((tab) => {
          const selected = tab.value === active;
          return (
            <button
              aria-selected={selected}
              className={`!min-w-0 inline-flex shrink-0 items-center gap-2 whitespace-nowrap !rounded-xl !border-0 !px-4 !py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 ${
                selected
                  ? '!bg-white !text-slate-950 shadow-sm dark:!bg-slate-950 dark:!text-white'
                  : '!bg-transparent !text-slate-600 hover:!text-slate-950 dark:!text-slate-300 dark:hover:!text-white'
              }`}
              key={tab.value}
              onClick={() => onChange(tab.value)}
              role="tab"
              type="button"
            >
              {tab.label}
              {tab.count != null ? (
                <span className="rounded-full bg-slate-200 px-1.5 text-xs tabular-nums text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A labelled fact with a leading icon, used in the header of a detail page. */
export function InfoTile({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-300">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{children}</dd>
      </div>
    </div>
  );
}

type MetricTone = 'teal' | 'amber' | 'rose' | 'indigo' | 'emerald' | 'slate';

const TONES: Record<MetricTone, string> = {
  teal: 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

interface MetricCardProps {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  suffix?: string;
  tone?: MetricTone;
  /** Highlights a number that needs attention, e.g. overdue tasks. */
  attention?: boolean;
  /** 0-100: draws a thin progress bar under the number. */
  progress?: number;
}

export function MetricCard({ icon: Icon, label, value, suffix, tone = 'teal', attention = false, progress }: MetricCardProps) {
  return (
    <article className={`app-surface-elevated min-w-0 rounded-2xl p-4 ${attention ? '!border-amber-300 dark:!border-amber-700' : ''}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[attention ? 'amber' : tone]}`}>
          <Icon className="h-5 w-5" />
        </span>
        <p className="min-w-0 text-sm font-medium text-slate-600 dark:text-slate-300">{label}</p>
      </div>
      <p className="mt-3 text-3xl font-semibold leading-none tabular-nums text-slate-950 dark:text-white">
        {value}
        {suffix ? <span className="ml-1 text-base font-semibold text-slate-500 dark:text-slate-400">{suffix}</span> : null}
      </p>
      {progress != null ? <ProgressBar className="mt-3" value={progress} /> : null}
    </article>
  );
}

export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  const width = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={Math.round(width)}
      className={`h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 ${className}`}
      role="progressbar"
    >
      <div className="h-full rounded-full bg-teal-500 transition-[width] duration-500" style={{ width: `${width}%` }} />
    </div>
  );
}

/** A titled white card; `action` sits on the right of the title row. */
export function SectionCard({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`app-surface-elevated min-w-0 rounded-2xl p-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-950 dark:text-white">{title}</h3>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function personInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-slate-100 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200 ${size === 'sm' ? 'h-8 w-8 text-xs' : 'h-11 w-11 text-sm'}`}
    >
      {personInitials(name)}
    </span>
  );
}

export function RolePill({ leader, children }: { leader: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
      leader
        ? 'bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-950/50 dark:text-teal-200 dark:ring-teal-800'
        : 'bg-slate-50 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
    }`}>
      {children}
    </span>
  );
}
