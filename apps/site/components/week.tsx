'use client';

import { useState } from 'react';

const money = (amount: number) => `${amount < 0 ? '−' : ''}$${Math.abs(amount).toLocaleString('en-US')}`;

/**
 * What happened in the demo company on 2027-01-02, when Priya approved Anna's week: 23 hours at a cost of $85.
 * Before and after are what the app showed, and are not worked out here.
 */
const before = { cost: 38_875, margin: -2_875, percent: '−8.0%' };
const after = { cost: 40_830, margin: -4_830, percent: '−13.4%' };

export function Week() {
  const [approved, setApproved] = useState(false);
  const now = approved ? after : before;
  return (
    <div className="rounded-xl border p-5 md:p-7">
      <p className="font-semibold">Clinic Operations Rollout</p>
      <p className="text-base text-fd-muted-foreground">Fixed fee, still running</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-tint px-4 py-3">
        <div>
          <p className="font-medium">Anna Lindqvist, 23 hours</p>
          <p className="text-base text-fd-muted-foreground">{approved ? 'Approved by Priya Raman' : 'Waiting for Priya Raman, and not in the cost'}</p>
        </div>
        <button
          type="button"
          onClick={() => setApproved(!approved)}
          className="min-h-11 rounded-md bg-[#0f766e] px-4 font-semibold text-white hover:bg-[#0b5f59]"
        >
          {approved ? 'Send back' : 'Approve'}
        </button>
      </div>
      <dl className="mt-5 tabular-nums" aria-live="polite">
        {[
          ['Contract value', money(36_000), ''],
          ['Cost of approved hours', money(now.cost), ''],
          ['Gross margin', `${money(now.margin)}  (${now.percent})`, 'font-semibold text-loss'],
        ].map(([name, value, look]) => (
          <div key={name} className="flex justify-between gap-4 border-t py-3">
            <dt>{name}</dt>
            <dd className={`whitespace-pre text-right ${look}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
