'use client';

import { Copy } from 'lucide-react';
import { useState } from 'react';
import { Feedback, useSave } from '@/components/useSave';

interface Member {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  designation: string | null;
  status: string;
  /** Already formatted on the server, so server and browser render the same text. */
  lastSignIn: string | null;
}

interface Invite {
  id: string;
  email: string;
  role: string;
  expires: string;
}

export function TeamPanel(props: {
  currentUserId: string;
  members: Member[];
  invitations: Invite[];
  roles: { value: string; label: string }[];
  seats: { max: number };
}) {
  const { run, pending, error, fieldErrors, saved } = useSave();
  const memberSave = useSave();
  const [reset, setReset] = useState<{ name: string; url: string } | null>(null);
  async function resetLink(m: Member) {
    if (!confirm(`Create a password reset link for ${m.name}? Their current sessions end when they use it.`)) return;
    const r = await memberSave.run<{ url: string }>(`/api/team/${m.id}/reset-link`, 'POST', {});
    if (r?.url) setReset({ name: m.name, url: r.url });
  }
  const [link, setLink] = useState('');
  const roleLabel = (r: string) => props.roles.find((x) => x.value === r)?.label ?? r;
  const staffCount = props.members.filter((m) => m.status === 'ACTIVE' && m.role !== 'CLIENT').length;

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const body = Object.fromEntries(new FormData(formEl));
    const result = await run<{ url: string }>('/api/invitations', 'POST', body);
    if (result) {
      setLink(result.url);
      formEl.reset();
    }
  }

  return (
    <div className="space-y-6">
      <section className="card p-6">
        <h2 className="text-base font-semibold">Invite someone</h2>
        <p className="mt-1 text-sm text-slate-500">
          {staffCount} of {props.seats.max} team seats used. Client logins do not use a seat.
        </p>
        <form onSubmit={invite} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block min-w-64 flex-1">
            <span className="text-sm font-medium text-slate-700">Email</span>
            <input name="email" type="email" required className="input mt-1" />
            {fieldErrors.email?.[0] && <span className="text-xs text-rose-600">{fieldErrors.email[0]}</span>}
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Role</span>
            <select name="role" defaultValue="SALES" className="input mt-1">
              {props.roles.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn-primary" disabled={pending}>
            {pending ? 'Inviting…' : 'Create invite link'}
          </button>
        </form>
        <div className="mt-3">
          <Feedback error={error} saved={saved && !link} />
        </div>
        {link && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <p className="text-emerald-800">Invite created. Send this link to them (valid 7 days):</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-white px-2 py-1 text-xs">{link}</code>
              <button type="button" className="btn-secondary px-2 py-1" onClick={() => navigator.clipboard.writeText(link)} aria-label="Copy link">
                <Copy className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        {props.invitations.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {props.invitations.map((i) => (
              <li key={i.id} className="flex items-center justify-between py-2">
                <span>
                  {i.email} · <span className="text-slate-500">{roleLabel(i.role)}</span>
                  <span className="ml-2 text-xs text-slate-400">pending, link expires {i.expires}</span>
                </span>
                <button className="rounded px-1 text-xs text-rose-600 hover:underline" disabled={pending} onClick={() => run(`/api/invitations/${i.id}`, 'DELETE')}>
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Last sign-in</th>
              <th className="px-4 py-3 text-right">Access</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {props.members.map((m) => {
              const self = m.userId === props.currentUserId;
              return (
                <tr key={m.id} className={m.status === 'DISABLED' ? 'opacity-60' : ''}>
                  <td className="px-4 py-3">
                    <div className="font-medium">
                      {m.name} {self && <span className="text-xs text-slate-400">(you)</span>}
                    </div>
                    <div className="text-xs text-slate-500">{m.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      defaultValue={m.role}
                      disabled={self || memberSave.pending}
                      className="input py-1"
                      onChange={(e) => memberSave.run(`/api/team/${m.id}`, 'PATCH', { role: e.target.value })}
                    >
                      {props.roles.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{m.lastSignIn ?? 'Never'}</td>
                  <td className="px-4 py-3 text-right">
                    {!self && (
                      <span className="inline-flex items-center gap-2">
                        {m.status === 'ACTIVE' && (
                          <button className="btn-secondary px-3 py-1 text-xs" disabled={memberSave.pending} onClick={() => resetLink(m)}>
                            Reset link
                          </button>
                        )}
                        <button
                          className="btn-secondary px-3 py-1 text-xs"
                          disabled={memberSave.pending}
                          onClick={() => memberSave.run(`/api/team/${m.id}`, 'PATCH', { status: m.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' })}
                        >
                          {m.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="px-4 py-2">
          <Feedback error={memberSave.error} saved={memberSave.saved} />
          {reset && (
            <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
              <p className="text-emerald-800">Password reset link for {reset.name} (works once, for one hour):</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 truncate rounded bg-white px-2 py-1 text-xs">{reset.url}</code>
                <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => navigator.clipboard.writeText(reset.url)}>
                  Copy
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
