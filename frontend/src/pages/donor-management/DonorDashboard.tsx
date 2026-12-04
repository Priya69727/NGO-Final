import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import {
  AlertCircle,
  Building2,
  CircleDollarSign,
  Download,
  Globe2,
  Landmark,
  MailCheck,
  MessageSquare,
  Package,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getDonorDashboard, type DonorDashboardData } from '../../services/donorApi';
import {
  downloadCsv,
  formatDateShort,
  formatMoney,
  notifyModule,
  SectionHeader,
  StatCard,
  StatusBadge,
  statusToneFor,
} from './sharedUi';

function formatBreakdownSub(
  breakdown: { currency: string; total: number; count: number }[],
  count: number,
  noun: string,
): string {
  const foreign = breakdown.filter((b) => b.currency !== 'INR');
  if (foreign.length === 0) return `${count} ${noun}`;
  return `${count} ${noun} · ${foreign.map((f) => `${f.currency} ${f.total.toLocaleString('en-US')}`).join(', ')}`;
}

export function DonorManagementAdminDashboard() {
  const [data, setData] = useState<DonorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getDonorDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Donor Management dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const summary = data?.summary;
  const emailStats = data?.emailNotifications;
  const waStats = data?.whatsappNotifications;
  const matStats = data?.materialSummary;

  const handleExport = () => {
    if (!data || !summary) return;
    downloadCsv('donor-management-dashboard-summary.csv', [
      ['Funding Category', 'Records Count', 'INR / INR-Equivalent Total'],
      ['Total Donations Received (Ordinary)', summary.ordinaryDonationsCount, summary.totalDonationsReceivedInr],
      ['International CSR Contributions', summary.internationalCsrCount, summary.internationalCsrTotalInr],
      ['Foreign Grants', summary.foreignGrantsCount, summary.foreignGrantsTotalInr],
      ['NGO Grants', summary.ngoGrantsCount, summary.ngoGrantsTotalInr],
      ['Government Grants', summary.governmentGrantsCount, summary.governmentGrantsTotalInr],
      ['Total Funding Received (Combined INR)', '', summary.totalFundingReceivedInr],
      ['Material Donations', matStats?.totalMaterialDonations ?? 0, 'In-Kind'],
      ['Thank-You Emails Sent', emailStats?.sent ?? 0, ''],
      ['Thank-You Emails Failed', emailStats?.failed ?? 0, ''],
      ['WhatsApp Messages Sent', waStats?.sent ?? 0, ''],
      ['WhatsApp Messages Failed', waStats?.failed ?? 0, ''],
    ]);
    notifyModule('Donor Management dashboard summary exported');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="page-title">Donor Management Dashboard</h1>
          <p className="page-subtitle">
            Live funding overview across ordinary donations, International CSR, Foreign, NGO &amp; Government grants
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <Link to="/donor-management/admin/contributions" className="btn-secondary text-sm">
            Manage Funding &amp; Grants
          </Link>
          <button type="button" className="btn-primary text-sm" onClick={handleExport} disabled={!data}>
            <Download size={15} /> Export
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span className="flex items-center gap-2">
            <AlertCircle size={16} /> {error}
          </span>
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="card">
          <div className="card-body py-12 text-center text-sm text-slate-500">Loading Donor Management metrics…</div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <StatCard
              icon={<CircleDollarSign size={18} />}
              label="Total Donations Received (Ordinary)"
              value={formatMoney(summary?.totalDonationsReceivedInr ?? 0, 'INR')}
              sub={formatBreakdownSub(
                summary?.ordinaryCurrencyBreakdown ?? [],
                summary?.ordinaryDonationsCount ?? 0,
                'received',
              )}
              tone="teal"
            />
            <StatCard
              icon={<Globe2 size={18} />}
              label="International CSR Contributions"
              value={formatMoney(summary?.internationalCsrTotalInr ?? 0, 'INR')}
              sub={formatBreakdownSub(
                summary?.internationalCsrCurrencyBreakdown ?? [],
                summary?.internationalCsrCount ?? 0,
                'records',
              )}
              tone="blue"
            />
            <StatCard
              icon={<ShieldCheck size={18} />}
              label="Foreign Grants"
              value={formatMoney(summary?.foreignGrantsTotalInr ?? 0, 'INR')}
              sub={formatBreakdownSub(
                summary?.foreignGrantsCurrencyBreakdown ?? [],
                summary?.foreignGrantsCount ?? 0,
                'grants',
              )}
              tone="purple"
            />
            <StatCard
              icon={<Building2 size={18} />}
              label="NGO Grants"
              value={formatMoney(summary?.ngoGrantsTotalInr ?? 0, 'INR')}
              sub={`${summary?.ngoGrantsCount ?? 0} grant record(s)`}
              tone="green"
            />
            <StatCard
              icon={<Landmark size={18} />}
              label="Government Grants"
              value={formatMoney(summary?.governmentGrantsTotalInr ?? 0, 'INR')}
              sub={`${summary?.governmentGrantsCount ?? 0} grant record(s)`}
              tone="amber"
            />
            <StatCard
              icon={<Users size={18} />}
              label="Total Funding Received (Combined)"
              value={formatMoney(summary?.totalFundingReceivedInr ?? 0, 'INR')}
              sub={`${data?.donorSummary.total ?? 0} registered donors`}
              tone="teal"
            />
          </div>

          {summary && summary.unconvertedForeignTotals.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              <strong>Additional non-INR funds without INR conversion entered:</strong>{' '}
              {summary.unconvertedForeignTotals.map((u) => `${u.currency} ${u.total.toLocaleString('en-US')}`).join(' · ')}
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="card xl:col-span-2">
              <SectionHeader
                title="Ordinary Donations Trend"
                subtitle="Monthly received INR contributions (last 6 months)"
              />
              <div className="card-body">
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={data?.monthlyTrend ?? []}>
                    <defs>
                      <linearGradient id="donorTrend" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2A8C82" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#2A8C82" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(val) => `₹${Math.round(Number(val) / 1000)}k`} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(value) => [formatMoney(Number(value ?? 0), 'INR'), 'Received']}
                      contentStyle={{ borderRadius: 12 }}
                    />
                    <Area type="monotone" dataKey="donations" stroke="#2A8C82" fill="url(#donorTrend)" strokeWidth={3} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card">
              <SectionHeader
                title="Funding Stream Mix"
                subtitle="INR / INR-equivalent share (no double-counting)"
              />
              <div className="card-body">
                {(data?.fundingBreakdown ?? []).some((b) => b.value > 0) ? (
                  <>
                    <ResponsiveContainer width="100%" height={170}>
                      <PieChart>
                        <Pie
                          data={(data?.fundingBreakdown ?? []).filter((b) => b.value > 0)}
                          dataKey="value"
                          innerRadius={36}
                          outerRadius={72}
                          paddingAngle={3}
                        >
                          {(data?.fundingBreakdown ?? [])
                            .filter((b) => b.value > 0)
                            .map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                        </Pie>
                        <Tooltip formatter={(value) => formatMoney(Number(value ?? 0), 'INR')} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="mt-2 space-y-1 text-xs">
                      {(data?.fundingBreakdown ?? []).map((entry) => (
                        <div key={entry.name} className="flex items-center justify-between text-slate-600">
                          <span className="flex items-center gap-2">
                            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: entry.color }} />
                            {entry.name}
                          </span>
                          <span className="font-semibold text-slate-800">{formatMoney(entry.value, 'INR')}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="py-12 text-center text-sm text-slate-400">No funding recorded yet.</div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="card xl:col-span-2">
              <SectionHeader
                title="Recent Donations &amp; Grant Activities"
                subtitle="Latest persisted transactions across all funding categories"
              />
              <div className="card-body overflow-x-auto">
                <table className="data-table min-w-[640px] w-full">
                  <thead>
                    <tr>
                      <th>Stream</th>
                      <th>Contributor / Authority</th>
                      <th>Amount</th>
                      <th>Date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.recentActivities ?? []).map((act) => (
                      <tr key={`${act.stream}-${act.id}`}>
                        <td>
                          <span className="badge badge-teal">{act.stream}</span>
                        </td>
                        <td>
                          <div className="font-semibold text-slate-800">{act.title}</div>
                          <div className="text-xs text-slate-500">{act.subtitle}</div>
                        </td>
                        <td className="font-bold text-slate-800">{formatMoney(act.amount, act.currency)}</td>
                        <td className="text-xs text-slate-500">{formatDateShort(act.date)}</td>
                        <td>
                          <StatusBadge label={act.status} tone={statusToneFor(act.status)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(data?.recentActivities ?? []).length === 0 && (
                  <div className="py-8 text-center text-sm text-slate-500">
                    No donations or grants recorded yet. Add records under Contributions &amp; Grants.
                  </div>
                )}
              </div>
            </div>

            <div className="card">
              <SectionHeader
                title="Automated Notification Monitor"
                subtitle="Email &amp; WhatsApp acknowledgement delivery"
                actions={
                  <div className="flex items-center gap-1.5 text-teal-600">
                    <MailCheck size={16} />
                    <MessageSquare size={16} />
                  </div>
                }
              />
              <div className="card-body space-y-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">Email Channel</div>
                  <div className="grid grid-cols-4 gap-1.5 text-xs">
                    <div className="rounded-lg bg-emerald-50 p-2 text-center">
                      <div className="text-slate-500">Sent</div>
                      <div className="text-base font-bold text-emerald-700">{emailStats?.sent ?? 0}</div>
                    </div>
                    <div className="rounded-lg bg-rose-50 p-2 text-center">
                      <div className="text-slate-500">Failed</div>
                      <div className="text-base font-bold text-rose-700">{emailStats?.failed ?? 0}</div>
                    </div>
                    <div className="rounded-lg bg-amber-50 p-2 text-center">
                      <div className="text-slate-500">Skip</div>
                      <div className="text-base font-bold text-amber-700">{emailStats?.skipped ?? 0}</div>
                    </div>
                    <div className="rounded-lg bg-slate-100 p-2 text-center">
                      <div className="text-slate-500">Pend</div>
                      <div className="text-base font-bold text-slate-700">
                        {(emailStats?.notSent ?? 0) + (summary?.ordinaryPendingCount ?? 0)}
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">WhatsApp Business Channel</div>
                  <div className="grid grid-cols-4 gap-1.5 text-xs">
                    <div className="rounded-lg bg-emerald-50 p-2 text-center">
                      <div className="text-slate-500">Sent</div>
                      <div className="text-base font-bold text-emerald-700">{waStats?.sent ?? 0}</div>
                    </div>
                    <div className="rounded-lg bg-rose-50 p-2 text-center">
                      <div className="text-slate-500">Failed</div>
                      <div className="text-base font-bold text-rose-700">{waStats?.failed ?? 0}</div>
                    </div>
                    <div className="rounded-lg bg-amber-50 p-2 text-center">
                      <div className="text-slate-500">Skip</div>
                      <div className="text-base font-bold text-amber-700">{waStats?.skipped ?? 0}</div>
                    </div>
                    <div className="rounded-lg bg-slate-100 p-2 text-center">
                      <div className="text-slate-500">Pend</div>
                      <div className="text-base font-bold text-slate-700">
                        {(waStats?.notSent ?? 0) + (summary?.ordinaryPendingCount ?? 0)}
                      </div>
                    </div>
                  </div>
                </div>

                {(data?.failedNotifications ?? []).length > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs space-y-1">
                    <div className="font-bold text-rose-700">
                      Failed Deliveries ({data?.failedNotifications?.length})
                    </div>
                    {(data?.failedNotifications ?? []).slice(0, 3).map((fn) => (
                      <div key={fn.contributionId} className="text-rose-700">
                        <span className="font-semibold">{fn.donorName}</span> ({fn.reference || fn.donationType}):{' '}
                        {fn.emailStatus === 'Failed' ? `Email: ${fn.emailError}` : `WA: ${fn.whatsappError}`}
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t">
                  <div className="text-xs font-semibold text-slate-600">Recent Notification Logs</div>
                  {(emailStats?.recentLogs ?? []).slice(0, 3).map((log) => (
                    <div key={`e-${log.id}`} className="rounded-lg border border-slate-100 p-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 truncate">Email · {log.recipientName}</span>
                        <StatusBadge label={log.status} tone={statusToneFor(log.status)} />
                      </div>
                      <div className="text-slate-500 truncate mt-0.5">{log.recipientEmail || 'No email on file'}</div>
                    </div>
                  ))}
                  {(waStats?.recentLogs ?? []).slice(0, 3).map((log) => (
                    <div key={`w-${log.id}`} className="rounded-lg border border-slate-100 p-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 truncate">WhatsApp · {log.recipientName}</span>
                        <StatusBadge label={log.status} tone={statusToneFor(log.status)} />
                      </div>
                      <div className="text-slate-500 truncate mt-0.5">{log.recipientPhone || 'No phone / opt-in'}</div>
                    </div>
                  ))}
                  {(emailStats?.recentLogs ?? []).length === 0 && (waStats?.recentLogs ?? []).length === 0 && (
                    <div className="py-3 text-center text-xs text-slate-400">No notifications dispatched yet.</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <SectionHeader
              title="Material Donations &amp; Inventory Analytics"
              subtitle={`${matStats?.totalMaterialDonations ?? 0} material donations · ${matStats?.totalItemsCount ?? 0} donated item lines · ${matStats?.pendingPickupsCount ?? 0} pending pickups`}
              actions={
                <Link to="/donor-management/admin/contributions" className="btn-secondary text-xs">
                  <Package size={14} /> Record Material Donation
                </Link>
              }
            />
            <div className="card-body grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                  Category-Wise Material Donations
                </div>
                {(matStats?.byCategory ?? []).length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">No material donations recorded yet.</div>
                ) : (
                  <div className="space-y-2">
                    {(matStats?.byCategory ?? []).map((cat) => (
                      <div key={cat.category} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                        <div>
                          <div className="font-semibold text-slate-800">{cat.category}</div>
                          <div className="text-slate-500">
                            {cat.donationsCount} donation(s) · {cat.itemsCount} item line(s)
                          </div>
                        </div>
                        <span className="badge badge-teal">{cat.totalQuantity} units</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                  Food Item-Wise Quantities
                </div>
                {(matStats?.foodBreakdown ?? []).length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">No food items donated yet.</div>
                ) : (
                  <div className="space-y-2">
                    {(matStats?.foodBreakdown ?? []).map((fd) => (
                      <div key={`${fd.item}-${fd.unit}`} className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2 text-xs">
                        <div>
                          <div className="font-semibold text-slate-800">{fd.item}</div>
                          <div className="text-slate-500">{fd.donationsCount} donation(s)</div>
                        </div>
                        <span className="font-bold text-amber-800">
                          {fd.totalQuantity} {fd.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                  Recent Material Donations
                </div>
                {(matStats?.recentMaterialDonations ?? []).length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">No recent material submissions.</div>
                ) : (
                  <div className="space-y-2">
                    {(matStats?.recentMaterialDonations ?? []).slice(0, 5).map((m) => (
                      <div key={m.id} className="rounded-xl border border-slate-100 p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">{m.donorName}</span>
                          <StatusBadge label={m.deliveryMode} tone="blue" />
                        </div>
                        <div className="text-slate-600 mt-1 line-clamp-2">{m.itemsSummary || `${m.itemsCount} item(s)`}</div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1.5">
                          <span>{formatDateShort(m.date)} · {m.reference}</span>
                          <span>Email: {m.emailStatus} · WA: {m.whatsappStatus}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
