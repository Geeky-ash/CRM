import { ActionButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { Badge, EmptyState, Section, Stat, StatusBadge, Table, Tabs, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { dateOnly, localDateString, today } from '@/lib/dates';
import { leaveBalances } from '@/lib/hr';
import { moduleMetadata } from '@/lib/module-page';
import { can, enumOptions, formatters, isoDay } from '@/lib/page';
import { ROLE_LABELS } from '@/lib/permissions';

export const generateMetadata = () => moduleMetadata('/hr');

const STATUS_LABEL: Record<string, string> = { ACTIVE: 'Working', LUNCH_BREAK: 'On lunch', AWAY: 'Away', IN_MEETING: 'In a meeting', OFFLINE: 'Offline' };

export default async function HrPage({ searchParams }: { searchParams: Promise<{ tab?: string; date?: string }> }) {
  const auth = await requireModule('/hr');
  const { db, org, user } = auth;
  const f = formatters(org);
  const sp = await searchParams;
  const manager = can(auth, 'hr.manage');
  const tab = manager && ['team', 'directory'].includes(sp.tab ?? '') ? sp.tab! : 'me';
  const todayIso = localDateString(new Date(), org.timezone);
  const hm = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;

  return (
    <>
      <PageHeader title="HR & Attendance" description="Check in, apply for leave, and see your team." />
      {manager && (
        <Tabs
          active={tab}
          tabs={[
            { key: 'me', label: 'My attendance', href: '/hr' },
            { key: 'team', label: 'Team today', href: '/hr?tab=team' },
            { key: 'directory', label: 'Employees', href: '/hr?tab=directory' },
          ]}
        />
      )}
      {tab === 'me' && <Me />}
      {tab === 'team' && <Team />}
      {tab === 'directory' && <Directory />}
    </>
  );

  async function Me() {
    const monthStart = dateOnly(`${todayIso.slice(0, 7)}-01`);
    const [log, status, month, leaves, balances] = await Promise.all([
      db.attendanceLog.findFirst({ where: { userId: user.id, date: today(org.timezone) } }),
      db.breakLog.findFirst({ where: { userId: user.id, endedAt: null }, orderBy: { startedAt: 'desc' } }),
      db.attendanceLog.findMany({ where: { userId: user.id, date: { gte: monthStart } }, orderBy: { date: 'desc' } }),
      db.leaveRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      leaveBalances(db, org, user.id),
    ]);
    const worked = month.reduce((a, l) => a + l.workedMinutes, 0);
    const late = month.filter((l) => l.exception === 'LATE').length;

    return (
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-3">
          <Section title="Today" className="lg:col-span-1">
            {!log ? (
              <>
                <p className="mb-4 text-sm text-slate-600">You have not checked in yet.</p>
                <ActionButton url="/api/hr/attendance" body={{ action: 'in' }} label="Check in" variant="primary" />
              </>
            ) : (
              <>
                <dl className="mb-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-slate-500">In</dt>
                    <dd className="font-medium">{f.time(log.checkIn)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Out</dt>
                    <dd className="font-medium">{log.checkOut ? f.time(log.checkOut) : '—'}</dd>
                  </div>
                </dl>
                <p className="mb-4">
                  <StatusBadge status={log.exception} />
                </p>
                {!log.checkOut && (
                  <>
                    <p className="mb-2 text-sm text-slate-600">
                      Status: <span className="font-medium text-slate-800">{STATUS_LABEL[status?.status ?? 'ACTIVE']}</span>
                    </p>
                    <div className="mb-4 flex flex-wrap gap-2">
                      {(['ACTIVE', 'LUNCH_BREAK', 'IN_MEETING', 'AWAY'] as const)
                        .filter((s) => s !== (status?.status ?? 'ACTIVE'))
                        .map((s) => (
                          <ActionButton key={s} small url="/api/hr/status" body={{ status: s }} label={STATUS_LABEL[s]} />
                        ))}
                    </div>
                    <ActionButton url="/api/hr/attendance" body={{ action: 'out' }} label="Check out" confirm="Check out for today?" />
                  </>
                )}
                {log.checkOut && <p className="text-sm text-slate-600">Worked {hm(log.workedMinutes)}.</p>}
              </>
            )}
          </Section>
          <div className="grid gap-4 sm:grid-cols-3 lg:col-span-2 lg:grid-cols-3">
            <Stat label="Days this month" value={month.length} />
            <Stat label="Hours this month" value={hm(worked)} />
            <Stat label="Late check-ins" value={late} tone={late > 2 ? 'red' : undefined} />
            {balances.rows.map((b) => (
              <Stat key={b.type} label={`${b.type.charAt(0) + b.type.slice(1).toLowerCase()} leave left`} value={b.left} hint={`${b.used} used of ${b.quota} in ${balances.year}`} />
            ))}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Apply for leave or permission">
            <QuickForm
              action="/api/hr/leave"
              submitLabel="Send request"
              savedText="Sent for approval."
              fields={[
                { name: 'type', label: 'Type', type: 'select', required: true, options: enumOptions(['CASUAL', 'SICK', 'EARNED', 'UNPAID', 'PERMISSION']), defaultValue: 'CASUAL' },
                { name: 'hours', label: 'Hours (permission only)', type: 'number', step: '0.5', hint: `Up to ${balances.permissionHoursMonthly}h a month.` },
                { name: 'startDate', label: 'From', type: 'date', required: true, defaultValue: todayIso },
                { name: 'endDate', label: 'To', type: 'date', required: true, defaultValue: todayIso },
                { name: 'reason', label: 'Reason', type: 'textarea', required: true, wide: true },
              ]}
            />
          </Section>
          <Section title="My requests">
            {leaves.length === 0 ? (
              <p className="text-sm text-slate-500">No requests yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {leaves.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">{l.type.toLowerCase()}</span> · {f.day(l.startDate)}
                      {l.type === 'PERMISSION' ? ` · ${Number(l.hours)}h` : l.endDate > l.startDate ? ` to ${f.day(l.endDate)} · ${Number(l.days)} days` : ''}
                      {l.reviewComment && <span className="block text-xs text-slate-500">{l.reviewComment}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusBadge status={l.status} />
                      {l.status === 'PENDING' && <ActionButton small variant="link" url={`/api/hr/leave/${l.id}`} method="PATCH" body={{ status: 'CANCELLED' }} label="Withdraw" />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section title="This month">
          {month.length === 0 ? (
            <p className="text-sm text-slate-500">No attendance yet this month.</p>
          ) : (
            <Table head={['Date', 'In', 'Out', { label: 'Worked', right: true }, 'Status']}>
              {month.map((l) => (
                <tr key={l.id}>
                  <td className={td}>{f.day(l.date)}</td>
                  <td className={td}>{f.time(l.checkIn)}</td>
                  <td className={td}>{l.checkOut ? f.time(l.checkOut) : '—'}</td>
                  <td className={tdNum}>{l.checkOut ? hm(l.workedMinutes) : '—'}</td>
                  <td className={td}>
                    <StatusBadge status={l.exception} />
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Section>
      </div>
    );
  }

  async function Team() {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? '') ? sp.date! : todayIso;
    const [members, logs, statuses, pending, onLeave] = await Promise.all([
      db.membership.findMany({ where: { status: 'ACTIVE', role: { not: 'CLIENT' } }, include: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: 'asc' } } }),
      db.attendanceLog.findMany({ where: { date: dateOnly(date) } }),
      db.breakLog.findMany({ where: { endedAt: null }, orderBy: { startedAt: 'desc' } }),
      db.leaveRequest.findMany({ where: { status: 'PENDING' }, orderBy: { startDate: 'asc' }, include: { user: { select: { name: true } } } }),
      db.leaveRequest.findMany({ where: { status: 'APPROVED', startDate: { lte: dateOnly(date) }, endDate: { gte: dateOnly(date) }, type: { not: 'PERMISSION' } }, select: { userId: true, type: true } }),
    ]);
    const present = logs.length;
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-4">
          <Stat label="Present" value={`${present}/${members.length}`} />
          <Stat label="Late" value={logs.filter((l) => l.exception === 'LATE').length} />
          <Stat label="On leave" value={onLeave.length} />
          <Stat label="Requests waiting" value={pending.length} tone={pending.length ? 'red' : undefined} />
        </div>

        {pending.length > 0 && (
          <Section title="Waiting for approval">
            <ul className="divide-y divide-slate-100 text-sm">
              {pending.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">
                      {l.user.name} · {l.type.toLowerCase()}
                    </p>
                    <p className="text-slate-600">
                      {f.day(l.startDate)}
                      {l.type === 'PERMISSION' ? ` · ${Number(l.hours)}h` : ` to ${f.day(l.endDate)} · ${Number(l.days)} day${Number(l.days) === 1 ? '' : 's'}`} · {l.reason}
                    </p>
                  </div>
                  {l.userId !== user.id && (
                    <span className="flex gap-2">
                      <ActionButton small url={`/api/hr/leave/${l.id}`} method="PATCH" body={{ status: 'APPROVED' }} label="Approve" variant="primary" />
                      <ActionButton small url={`/api/hr/leave/${l.id}`} method="PATCH" body={{ status: 'REJECTED' }} label="Reject" variant="danger" />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section
          title="Attendance"
          actions={
            <form className="flex items-center gap-2">
              <input type="hidden" name="tab" value="team" />
              <input type="date" name="date" defaultValue={date} className="input py-1" aria-label="Date" />
              <button className="btn-secondary px-3 py-1">Show</button>
            </form>
          }
        >
          <Table head={['Name', 'Role', 'In', 'Out', { label: 'Worked', right: true }, 'Status']}>
            {members.map((m) => {
              const l = logs.find((x) => x.userId === m.userId);
              const leave = onLeave.find((x) => x.userId === m.userId);
              const live = date === todayIso ? statuses.find((s) => s.userId === m.userId) : undefined;
              return (
                <tr key={m.id}>
                  <td className={`${td} font-medium`}>
                    {m.user.name}
                    {live && l && !l.checkOut && <span className="block text-xs font-normal text-slate-500">{STATUS_LABEL[live.status]}</span>}
                  </td>
                  <td className={`${td} text-slate-600`}>{m.designation || ROLE_LABELS[m.role]}</td>
                  <td className={td}>{l ? f.time(l.checkIn) : '—'}</td>
                  <td className={td}>{l?.checkOut ? f.time(l.checkOut) : '—'}</td>
                  <td className={tdNum}>{l?.checkOut ? hm(l.workedMinutes) : '—'}</td>
                  <td className={td}>{leave ? <Badge tone="violet">On {leave.type.toLowerCase()} leave</Badge> : l ? <StatusBadge status={l.exception} /> : <Badge>Not in</Badge>}</td>
                </tr>
              );
            })}
          </Table>
        </Section>
      </div>
    );
  }

  async function Directory() {
    const [members, profiles] = await Promise.all([
      db.membership.findMany({ where: { status: 'ACTIVE', role: { not: 'CLIENT' } }, include: { user: { select: { id: true, name: true, email: true, phone: true } }, department: { select: { name: true } } }, orderBy: { user: { name: 'asc' } } }),
      db.employeeProfile.findMany(),
    ]);
    if (members.length === 0) return <EmptyState title="No employees yet." />;
    return (
      <div className="space-y-4">
        {members.map((m) => {
          const p = profiles.find((x) => x.userId === m.userId);
          return (
            <details key={m.id} className="card group">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-4">
                <span>
                  <span className="font-medium">{m.user.name}</span>
                  <span className="text-sm text-slate-500">
                    {' '}
                    · {m.designation || ROLE_LABELS[m.role]}
                    {m.department && ` · ${m.department.name}`}
                  </span>
                </span>
                <span className="text-sm text-slate-500">
                  {p?.employeeCode ?? 'No profile yet'}
                  {p && ` · joined ${f.day(p.joinDate)}`}
                </span>
              </summary>
              <div className="border-t border-slate-100 p-4">
                <p className="mb-4 text-sm text-slate-600">{[m.user.email, m.user.phone].filter(Boolean).join(' · ')}</p>
                <QuickForm
                  action={`/api/hr/employees/${m.userId}`}
                  method="PATCH"
                  columns={3}
                  submitLabel="Save profile"
                  fields={[
                    { name: 'designation', label: 'Designation', defaultValue: m.designation },
                    { name: 'employeeCode', label: 'Employee code', defaultValue: p?.employeeCode },
                    { name: 'joinDate', label: 'Joined', type: 'date', required: true, defaultValue: p ? isoDay(p.joinDate) : todayIso },
                    { name: 'pan', label: 'PAN', defaultValue: p?.pan },
                    { name: 'casualLeaveQuota', label: 'Casual leave / year', type: 'number', defaultValue: p ? Number(p.casualLeaveQuota) : undefined },
                    { name: 'sickLeaveQuota', label: 'Sick leave / year', type: 'number', defaultValue: p ? Number(p.sickLeaveQuota) : undefined },
                    { name: 'earnedLeaveQuota', label: 'Earned leave / year', type: 'number', defaultValue: p ? Number(p.earnedLeaveQuota) : undefined },
                    { name: 'permissionHoursMonthly', label: 'Permission hours / month', type: 'number', defaultValue: p ? Number(p.permissionHoursMonthly) : undefined },
                  ]}
                />
              </div>
            </details>
          );
        })}
      </div>
    );
  }
}
