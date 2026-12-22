import type { ReactNode } from "react";

/** The same top line on every page: title, one line of context, actions. */
export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="ui-page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="ui-page-actions">{children}</div>}
    </header>
  );
}

export function Tabs<T extends string>({ label, value, onChange, items }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: { key: T; label: string; count?: number }[];
}) {
  return (
    <div className="ui-tabs" role="group" aria-label={label}>
      {items.map((t) => (
        <button key={t.key} type="button" aria-pressed={value === t.key} onClick={() => onChange(t.key)}>
          {t.label}{t.count !== undefined && <span>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
