import clsx from 'clsx';

interface PlanRow {
  id: string;
  label: string;
  price: number | null;
  maxUsers: number;
  blurb: string;
}

export function PlanPanel({ current, trialEndsAt, plans }: { current: string; trialEndsAt: string | null; plans: PlanRow[] }) {
  const daysLeft = trialEndsAt ? Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86_400_000)) : null;
  return (
    <div className="space-y-6">
      {current === 'TRIAL' && daysLeft !== null && (
        <div className="card border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {daysLeft > 0 ? `${daysLeft} days left in your free trial.` : 'Your free trial has ended.'} Online payment is coming soon; contact us to
          upgrade.
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {plans
          .filter((p) => p.id !== 'TRIAL')
          .map((p) => (
            <div key={p.id} className={clsx('card p-6', current === p.id && 'border-brand-500 ring-2 ring-brand-100')}>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{p.label}</h3>
                {current === p.id && <span className="rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-700">Current</span>}
              </div>
              <div className="mt-3 text-2xl font-semibold">
                {p.price === null ? 'Custom' : `₹${p.price.toLocaleString('en-IN')}`}
                {p.price !== null && <span className="text-sm font-normal text-slate-500"> /user/month</span>}
              </div>
              <p className="mt-2 text-sm text-slate-600">{p.blurb}</p>
              <p className="mt-1 text-xs text-slate-500">Up to {p.maxUsers.toLocaleString()} users</p>
            </div>
          ))}
      </div>
    </div>
  );
}
