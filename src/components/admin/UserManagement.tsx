"use client";

import { useState, useEffect } from "react";
import { signOut } from "next-auth/react";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import type { AllowedUser } from "@/app/api/auth/[...nextauth]/route";

/** Permission key and the page it opens. Scripts kept its old key, "projects". */
const SECTIONS: [string, string][] = [
  ["dashboard", "Today"], ["deliverables", "Deliverables"], ["projects", "Scripts"], ["settings", "Settings"],
];
const ALL_PERMISSIONS = SECTIONS.map(([key]) => key);

type Level = "none" | "view" | "edit";

function getLevel(permissions: string[], key: string): Level {
  if (permissions.includes(key)) return "edit";
  if (permissions.includes(`${key}:view`)) return "view";
  return "none";
}

function withLevel(permissions: string[], key: string, level: Level): string[] {
  const others = permissions.filter((p) => p !== key && p !== `${key}:view`);
  return level === "none" ? others : [...others, level === "view" ? `${key}:view` : key];
}

function Access({ permissions, disabled, onChange }: { permissions: string[]; disabled?: boolean; onChange: (next: string[]) => void }) {
  return (
    <div className="tm-access">
      {SECTIONS.map(([key, label]) => (
        <label key={key} className="ui-field"><span>{label}</span>
          <select disabled={disabled} value={getLevel(permissions, key)} onChange={(e) => onChange(withLevel(permissions, key, e.target.value as Level))}>
            <option value="none">No access</option><option value="view">Can view</option><option value="edit">Can edit</option>
          </select>
        </label>
      ))}
    </div>
  );
}

export function UserManagement() {
  const [users, setUsers] = useState<AllowedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [newEmail, setNewEmail] = useState("");
  const [newPerms, setNewPerms] = useState<string[]>([...ALL_PERMISSIONS]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/admin/users");
    const data = await res.json();
    setUsers(data.users ?? []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function addUser() {
    if (!newEmail.trim()) return;
    setAdding(true);
    setError(null);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: newEmail.trim(), permissions: newPerms }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error); setAdding(false); return; }
    setUsers((u) => [...u, data.user]);
    setNewEmail("");
    setNewPerms([...ALL_PERMISSIONS]);
    setAdding(false);
  }

  async function setPermissions(email: string, permissions: string[]) {
    setSaving(email); setError(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, permissions }),
    }).catch(() => null);
    if (res?.ok) setUsers((us) => us.map((u) => (u.email === email ? { ...u, permissions } : u)));
    else setError("That change didn't save. Try again.");
    setSaving(null);
  }

  async function removeUser(email: string) {
    setError(null);
    const res = await fetch("/api/admin/users", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }).catch(() => null);
    if (res?.ok) setUsers((us) => us.filter((u) => u.email !== email));
    else setError("Couldn't remove that person. Try again.");
    setRemoving(null);
  }

  return (
    <div className="ui-page ui-page-narrow">
      <PageHeader title="Team access" sub="Who can open RM Studio, and what they can change" />
      {error && <p className="ui-error" role="alert">{error}</p>}

      <section className="ui-card">
        <h2>Invite someone</h2>
        <form className="ui-form" onSubmit={(e) => { e.preventDefault(); void addUser(); }}>
          <div className="ui-row">
            <input className="ui-input" type="email" required placeholder="name@company.com" aria-label="Email address" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            <button type="submit" className="ui-btn ui-btn-primary" disabled={adding || !newEmail.trim()}>{adding ? "Adding…" : "Add"}</button>
          </div>
          <Access permissions={newPerms} onChange={setNewPerms} />
        </form>
      </section>

      <section className="ui-card">
        <h2>Team{!loading && <span className="ui-count">{users.length + 1}</span>}</h2>
        <ul>
          <li className="tm-person"><div className="ui-card-head"><span><strong>raunaq@rmmedia.in</strong><small>Admin, full access</small></span></div></li>
          {users.map((user) => (
            <li key={user.email} className="tm-person">
              <div className="ui-card-head">
                <span>
                  <strong>{user.email}</strong>
                  <small>{saving === user.email ? "Saving…" : `Added ${new Date(user.addedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}</small>
                </span>
                {removing === user.email ? (
                  <span className="ui-row">
                    <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setRemoving(null)}>Cancel</button>
                    <button type="button" className="ui-btn ui-btn-danger" onClick={() => removeUser(user.email)}>Remove access</button>
                  </span>
                ) : (
                  <button type="button" className="ui-icon-btn" aria-label={`Remove ${user.email}`} onClick={() => setRemoving(user.email)}><Icon name="trash" /></button>
                )}
              </div>
              <Access permissions={user.permissions} disabled={saving === user.email} onChange={(next) => setPermissions(user.email, next)} />
            </li>
          ))}
        </ul>
        {loading && <div className="ui-skeleton" aria-label="Loading team"><i /><i /></div>}
      </section>

      <section className="ui-card">
        <h2>Something not loading?</h2>
        <p>Signing out and back in refreshes your access. Nothing is lost.</p>
        <button type="button" className="ui-btn" onClick={() => signOut({ callbackUrl: "/auth/signin" })}>Sign out and refresh</button>
      </section>
    </div>
  );
}
