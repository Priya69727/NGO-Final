import type { EmployeeLeaveBalances } from '../../services/peopleApi';

interface LeaveBalanceSummaryProps {
  balances: EmployeeLeaveBalances | null;
  loading?: boolean;
}

export default function LeaveBalanceSummary({ balances, loading = false }: LeaveBalanceSummaryProps) {
  return (
    <section aria-label="Annual leave balance" className="rounded-xl border border-emerald-900/10 bg-[#fbfaf6] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#173d34]">Annual leave balance</h3>
        {balances && <span className="text-xs font-semibold text-slate-500">{balances.year}</span>}
      </div>
      {loading && !balances ? (
        <p role="status" className="mt-3 text-sm text-slate-500">Loading leave balances...</p>
      ) : balances ? (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {([
              ['Sick', balances.sick],
              ['Casual', balances.casual],
            ] as const).map(([label, balance]) => (
              <div key={label} className="rounded-lg border border-slate-100 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">{label}</p>
                  <p className="text-sm font-bold text-emerald-800">{balance.remaining} remaining</p>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {balance.approvedDays} of {balance.allowance} days approved
                </p>
                {balance.overBy > 0 && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-700">{balance.overBy} day(s) over allowance</p>
                )}
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-5 text-slate-500">
            Medical leave counts as Sick; Annual and other leave types are separate. Approved leave remains subject to the existing payroll deduction policy.
          </p>
        </>
      ) : (
        <p role="alert" className="mt-3 text-sm text-amber-800">Leave balance details are unavailable. Refresh and try again.</p>
      )}
    </section>
  );
}
