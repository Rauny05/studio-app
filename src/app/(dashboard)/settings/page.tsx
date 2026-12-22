"use client";
import { ConnectVault } from "@/components/vault/ConnectVault";
import { Icon } from "@/components/ui/Icon";
import { PageHeader, Section } from "@/components/ui/PageHeader";
import { usePush } from "@/hooks/use-push";
import { useSession } from "next-auth/react";
import { useState, useEffect, useCallback } from "react";
import type { Reminder } from "@/app/api/reminders/route";
import type { DeliverableRow } from "@/app/api/deliverables/route";

// ─── Go-live reminders ──────────────────────────────────────────────────────

function PushNotificationsSection() {
  const { state, subscribe, unsubscribe } = usePush();
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"idle" | "ok" | "error">("idle");
  const [ntfyTopic, setNtfyTopic] = useState<string | null>(null);

  useEffect(() => {
    if (state === "unsupported") {
      fetch("/api/push/ntfy-info")
        .then((r) => r.ok ? r.json() : null)
        .then((d) => { if (d?.topic) setNtfyTopic(d.topic); })
        .catch(() => {});
    }
  }, [state]);

  async function sendTest() {
    setTesting(true);
    setTestResult("idle");
    try {
      const res = await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "📅 Samsung Reel goes live tomorrow",
          body: "60-second Instagram Reel · 29 May",
          url: "/deliverables",
        }),
      });
      setTestResult(res.ok ? "ok" : "error");
    } catch {
      setTestResult("error");
    } finally {
      setTesting(false);
      setTimeout(() => setTestResult("idle"), 3000);
    }
  }

  return (
    <Section title="Go-live reminders" about="A reminder at 8:00 AM IST when a campaign goes live today or tomorrow. Dates come from the Google Sheet.">
      {state === "unsupported" && (
        <>
          <p className="st-warn">Brave and Chrome on iPhone can&apos;t receive notifications from websites. Use one of these instead.</p>
          <ul className="st-list">
            <li className="st-item">
              <span><strong>The free ntfy app</strong>Subscribe to your private channel{ntfyTopic && <>, <code>ntfy.sh/{ntfyTopic}</code></>}. Easiest option.</span>
              <span className="ui-row">
                <a href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener noreferrer" className="ui-btn">Get ntfy</a>
                {ntfyTopic && <a href={`https://ntfy.sh/${ntfyTopic}`} target="_blank" rel="noopener noreferrer" className="ui-btn">Subscribe</a>}
              </span>
            </li>
            <li className="st-item">
              <span><strong>Safari, from your home screen</strong>Open this app in Safari, tap Share, then Add to Home Screen. Turn on reminders here once it opens.</span>
              <a href={typeof window !== "undefined" ? window.location.origin : "#"} target="_blank" rel="noopener noreferrer" className="ui-btn">Open in Safari</a>
            </li>
          </ul>
        </>
      )}
      {state === "denied" && <p className="st-warn">Notifications are blocked. Allow them for this site in your browser settings.</p>}
      {(state === "unsubscribed" || state === "loading") && (
        <div className="ui-row">
          <button type="button" className="ui-btn ui-btn-primary" onClick={subscribe} disabled={state === "loading"}>{state === "loading" ? "Loading…" : "Enable notifications"}</button>
        </div>
      )}
      {state === "subscribed" && (
        <div className="st-list">
          <div className="st-item">
            <span className="st-on">Notifications are on</span>
            <button type="button" className="ui-btn" onClick={sendTest} disabled={testing}>
              {testing ? "Sending…" : testResult === "ok" ? "Sent" : testResult === "error" ? "Failed" : "Send a test"}
            </button>
            <button type="button" className="ui-btn ui-btn-quiet" onClick={unsubscribe}>Turn off</button>
          </div>
        </div>
      )}
    </Section>
  );
}

// ─── Reminders (admin only) ───────────────────────────────────────────────────

function RemindersSection() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form state
  const [selectedId, setSelectedId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, dRes] = await Promise.all([
        fetch("/api/reminders"),
        fetch("/api/deliverables"),
      ]);
      const rData = await rRes.json();
      const dData = await dRes.json();
      setReminders(rData.reminders ?? []);
      setDeliverables(dData.deliverables ?? []);
    } catch { /* ignore */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function addReminder() {
    if (!date || !time) return;
    setSaving(true);
    const dl = deliverables.find((d) => d.id === selectedId);
    const firstLabel = dl?.deliverables?.[0]?.label ?? "";
    try {
      await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId: selectedId,
          deliverableLabel: firstLabel,
          brand: dl?.brand ?? "",
          date,
          time,
        }),
      });
      setDate("");
      setTime("09:00");
      setSelectedId("");
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function deleteReminder(id: string) {
    await fetch(`/api/reminders/${id}`, { method: "DELETE" });
    setReminders((prev) => prev.filter((r) => r.id !== id));
  }

  const upcoming = reminders
    .filter((r) => !r.sent)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));

  const past = reminders.filter((r) => r.sent);

  function fmtDate(d: string) {
    try {
      return new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    } catch { return d; }
  }

  function fmtTime(t: string) {
    const [h, m] = t.split(":").map(Number);
    const ampm = h >= 12 ? "PM" : "AM";
    const hr = h % 12 || 12;
    return `${hr}:${String(m).padStart(2, "0")} ${ampm}`;
  }

  return (
    <Section title="Custom reminders" about="Set one for any campaign. It arrives within 15 minutes of the time you pick.">
      <form className="ui-form" onSubmit={(e) => { e.preventDefault(); void addReminder(); }}>
        <label className="ui-field"><span>Campaign <em>optional</em></span>
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
            <option value="">General reminder</option>
            {deliverables.map((d) => <option key={d.id} value={d.id}>{d.brand} {d.pnNo ? `(${d.pnNo})` : ""}</option>)}
          </select>
        </label>
        <div className="ui-field-pair">
          <label className="ui-field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="ui-field"><span>Time <em>IST</em></span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <div className="ui-row"><button type="submit" className="ui-btn ui-btn-primary" disabled={saving || !date || !time}>{saving ? "Saving…" : "Add reminder"}</button></div>
      </form>

      {loading ? <div className="ui-skeleton" aria-label="Loading reminders"><i /></div> : upcoming.length === 0 ? <p className="ui-empty">No upcoming reminders.</p> : (
        <ul className="st-list">
          {upcoming.map((r) => (
            <li key={r.id} className="st-item">
              <span><strong>{r.brand || r.deliverableLabel || "General reminder"}</strong>{r.brand && r.deliverableLabel}</span>
              <span>{fmtDate(r.date)}, {fmtTime(r.time)}</span>
              <button type="button" onClick={() => deleteReminder(r.id)} className="ui-icon-btn" aria-label={`Delete reminder for ${r.brand || "general"}`}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
      {past.length > 0 && <p className="ui-hint">{past.length} sent reminder{past.length > 1 ? "s" : ""} hidden.</p>}
    </Section>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const { data: session, status } = useSession();
  const isAdmin = status === "authenticated" && session?.user?.role === "admin";

  return (
    <div className="ui-page">
      <PageHeader title="Settings" sub="Reminders and connections" />
      <div>
        <PushNotificationsSection />
        {isAdmin && <RemindersSection />}
        <Section title="Obsidian vault" about={<>Saves project cards as markdown files in <code>ContentApp/Projects/</code> inside your vault, with status, tags and priority.</>}>
          <ConnectVault />
        </Section>
      </div>
    </div>
  );
}
