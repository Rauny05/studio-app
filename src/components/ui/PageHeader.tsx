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

export type Tone = "progress" | "waiting" | "done" | "late";

/** Counts across the top of a page. Each one is also the filter for what it counts. */
export function Overview<T extends string>({ label, value, onChange, items }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: { key: T; label: string; tone?: Tone; count?: number }[];
}) {
  return (
    <div className="ui-overview" role="group" aria-label={label}>
      {items.map((t) => (
        <button key={t.key} type="button" aria-pressed={value === t.key} data-tone={t.tone} onClick={() => onChange(t.key)}>
          <span>{t.label}</span><b>{t.count ?? "–"}</b>
        </button>
      ))}
    </div>
  );
}

/** A settings block: explanation on the left, controls on the right. */
export function Section({ title, about, wide, children }: { title: ReactNode; about?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`ui-section${wide ? " ui-section-wide" : ""}`}>
      <div className="ui-section-about"><h2>{title}</h2>{about && <p>{about}</p>}</div>
      <div className="ui-section-body">{children}</div>
    </section>
  );
}
