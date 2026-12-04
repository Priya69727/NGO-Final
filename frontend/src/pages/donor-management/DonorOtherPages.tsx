import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Check,
  CircleDollarSign,
  Download,
  Eye,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  createCampaign,
  createDonorInteraction,
  deleteCampaign,
  deleteDonorInteraction,
  getDonorReports,
  listCampaigns,
  listDonorInteractions,
  listDonors,
  updateDonorInteraction,
  type CampaignRecord,
  type DonorInteractionRecord,
  type DonorRecord,
  type DonorReportsData,
} from '../../services/donorApi';
import {
  ConfirmDeleteDialog,
  Dialog,
  downloadCsv,
  formatDateShort,
  formatMoney,
  notifyModule,
  SectionHeader,
  StatCard,
  StatusBadge,
  statusToneFor,
} from './sharedUi';

export function DonorManagementCampaigns() {
  const [statusFilter, setStatusFilter] = useState('All');
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedCampaign, setSelectedCampaign] = useState<CampaignRecord | null>(null);
  const [showAddCampaign, setShowAddCampaign] = useState(false);
  const [deletingCampaign, setDeletingCampaign] = useState<CampaignRecord | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listCampaigns();
      setCampaigns(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load campaigns.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const visibleCampaigns = useMemo(
    () => (statusFilter === 'All' ? campaigns : campaigns.filter((c) => c.status === statusFilter)),
    [campaigns, statusFilter],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Campaigns &amp; Causes</h1>
          <p className="page-subtitle">Manage fundraising campaigns persisted in the database</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select className="form-input !w-auto text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {['All', 'Active', 'Upcoming', 'Completed', 'Paused'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button type="button" className="btn-secondary text-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className="btn-primary text-sm" onClick={() => setShowAddCampaign(true)}>
            <Plus size={14} /> Add Campaign
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {loading && campaigns.length === 0 ? (
        <div className="card">
          <div className="card-body py-10 text-center text-sm text-slate-500">Loading campaigns…</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {visibleCampaigns.map((camp) => (
            <div key={camp.id} className="card text-left transition hover:shadow-md">
              <div className="card-header">
                <button
                  type="button"
                  className="card-title text-left hover:text-teal-700"
                  onClick={() => setSelectedCampaign(camp)}
                >
                  {camp.name}
                </button>
                <div className="flex items-center gap-2">
                  <StatusBadge label={camp.status} tone={statusToneFor(camp.status)} />
                  <button
                    type="button"
                    className="p-1 text-slate-400 hover:text-rose-600"
                    title="Delete Campaign"
                    onClick={() => setDeletingCampaign(camp)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="card-body">
                <div className="text-xs text-slate-500 mb-2">{camp.description || 'No description provided.'}</div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>
                    Goal: <strong className="text-slate-800">{formatMoney(camp.goalAmount, camp.currency)}</strong>
                  </span>
                  <span>
                    Dates: {formatDateShort(camp.startsOn)} – {formatDateShort(camp.endsOn)}
                  </span>
                </div>
              </div>
            </div>
          ))}
          {visibleCampaigns.length === 0 && (
            <div className="card xl:col-span-2">
              <div className="card-body py-10 text-center text-sm text-slate-500">No campaigns found.</div>
            </div>
          )}
        </div>
      )}

      {selectedCampaign && (
        <Dialog title={selectedCampaign.name} onClose={() => setSelectedCampaign(null)}>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <div>
                Code: <span className="font-mono font-semibold text-slate-800">{selectedCampaign.campaignCode ?? '—'}</span>
              </div>
              <div>
                Status: <span className="font-semibold text-slate-800">{selectedCampaign.status}</span>
              </div>
              <div>
                Goal Amount:{' '}
                <span className="font-bold text-slate-800">
                  {formatMoney(selectedCampaign.goalAmount, selectedCampaign.currency)}
                </span>
              </div>
              <div>
                Period: {formatDateShort(selectedCampaign.startsOn)} – {formatDateShort(selectedCampaign.endsOn)}
              </div>
            </div>
            <p className="text-xs text-slate-600">{selectedCampaign.description || 'No campaign description.'}</p>
            <button
              type="button"
              className="btn-secondary w-full justify-center"
              onClick={() => {
                downloadCsv(`campaign-${selectedCampaign.name.toLowerCase().replace(/\s+/g, '-')}.csv`, [
                  ['Campaign', 'Code', 'Status', 'Goal', 'Currency', 'Starts On', 'Ends On'],
                  [
                    selectedCampaign.name,
                    selectedCampaign.campaignCode ?? '',
                    selectedCampaign.status,
                    selectedCampaign.goalAmount,
                    selectedCampaign.currency,
                    selectedCampaign.startsOn ?? '',
                    selectedCampaign.endsOn ?? '',
                  ],
                ]);
                notifyModule(`Exported summary for ${selectedCampaign.name}`);
              }}
            >
              <Eye size={15} /> Download Campaign Summary
            </button>
          </div>
        </Dialog>
      )}

      {showAddCampaign && (
        <Dialog title="Add Fundraising Campaign" onClose={() => setShowAddCampaign(false)}>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const name = String(form.get('name') ?? '').trim();
              const goalAmount = Number(form.get('goalAmount') ?? 0);
              const status = String(form.get('status') ?? 'Active');
              const description = String(form.get('description') ?? '').trim();
              const startsOn = String(form.get('startsOn') ?? '').trim() || null;
              const endsOn = String(form.get('endsOn') ?? '').trim() || null;
              if (!name) return;
              setSaving(true);
              try {
                const created = await createCampaign({
                  campaignCode: `CMP-${Math.floor(1000 + Math.random() * 9000)}`,
                  name,
                  goalAmount,
                  currency: 'INR',
                  status,
                  description,
                  startsOn,
                  endsOn,
                });
                setCampaigns((cur) => [created, ...cur]);
                setShowAddCampaign(false);
                notifyModule(`Campaign "${name}" saved`);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to create campaign.');
              } finally {
                setSaving(false);
              }
            }}
          >
            <label className="form-label">
              Campaign Name
              <input required name="name" className="form-input mt-1" placeholder="e.g. Winter Warmth Drive 2026" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Goal Amount (INR)
                <input required type="number" min="0" name="goalAmount" className="form-input mt-1" placeholder="1500000" />
              </label>
              <label className="form-label">
                Status
                <select name="status" className="form-input mt-1" defaultValue="Active">
                  {['Active', 'Upcoming', 'Completed', 'Paused'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Start Date
                <input type="date" name="startsOn" className="form-input mt-1" />
              </label>
              <label className="form-label">
                End Date
                <input type="date" name="endsOn" className="form-input mt-1" />
              </label>
            </div>
            <label className="form-label">
              Description
              <textarea name="description" className="form-input mt-1" rows={2} placeholder="Campaign objectives & target impact" />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              <Plus size={15} /> {saving ? 'Saving…' : 'Save Campaign'}
            </button>
          </form>
        </Dialog>
      )}

      {deletingCampaign && (
        <ConfirmDeleteDialog
          title="Delete Campaign"
          message={`Delete campaign "${deletingCampaign.name}"?`}
          busy={saving}
          onCancel={() => setDeletingCampaign(null)}
          onConfirm={async () => {
            setSaving(true);
            try {
              await deleteCampaign(deletingCampaign.id);
              setCampaigns((cur) => cur.filter((c) => c.id !== deletingCampaign.id));
              notifyModule(`Deleted campaign ${deletingCampaign.name}`);
              setDeletingCampaign(null);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to delete campaign.');
              setDeletingCampaign(null);
            } finally {
              setSaving(false);
            }
          }}
        />
      )}
    </div>
  );
}

export function DonorManagementCommunication() {
  const [logs, setLogs] = useState<DonorInteractionRecord[]>([]);
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showLogModal, setShowLogModal] = useState<null | 'Call' | 'Email' | 'Meeting'>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [interRes, donorRes] = await Promise.all([
        listDonorInteractions({ sort: 'occurredAt', order: 'desc' }),
        listDonors(),
      ]);
      setLogs(interRes.items);
      setDonors(donorRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load communication logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const donorMap = useMemo(() => new Map(donors.map((d) => [d.id, d])), [donors]);

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Communication &amp; Relationships</h1>
          <p className="page-subtitle">Persisted touchpoint records, calls, emails, and meeting notes per donor</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={() => setShowLogModal('Call')}>
            <Phone size={14} /> Log Call
          </button>
          <button type="button" className="btn-secondary text-sm" onClick={() => setShowLogModal('Email')}>
            <Mail size={14} /> Log Email
          </button>
          <button type="button" className="btn-primary text-sm" onClick={() => setShowLogModal('Meeting')}>
            <Users size={14} /> Log Meeting
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <div className="card">
        <SectionHeader title="Unified Communication Timeline" subtitle="Database-persisted donor interactions" />
        <div className="card-body space-y-3">
          {loading && logs.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">Loading interactions…</div>
          ) : logs.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">No donor interactions logged yet.</div>
          ) : (
            logs.map((item) => {
              const donor = donorMap.get(item.donorId);
              return (
                <div key={item.id} className="flex gap-3 rounded-xl border border-slate-200 p-4 hover:bg-slate-50 transition">
                  <div
                    className={`w-2 rounded-full shrink-0 ${
                      item.interactionType === 'Call'
                        ? 'bg-amber-400'
                        : item.interactionType === 'Meeting'
                          ? 'bg-blue-500'
                          : 'bg-teal-500'
                    }`}
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-slate-800">
                        {item.interactionType} · {donor?.displayName ?? item.donorId}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={item.followUpStatus} tone={statusToneFor(item.followUpStatus)} />
                        <span className="text-xs text-slate-400">{formatDateShort(item.occurredAt)}</span>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Delete interaction"
                          onClick={async () => {
                            try {
                              await deleteDonorInteraction(item.id);
                              setLogs((cur) => cur.filter((x) => x.id !== item.id));
                              notifyModule('Interaction removed');
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Unable to delete interaction.');
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 text-xs text-slate-600 bg-white border rounded-lg p-2.5">{item.summary}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {showLogModal && (
        <Dialog title={`Log ${showLogModal}`} onClose={() => setShowLogModal(null)}>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const donorId = String(form.get('donorId') ?? '');
              const summary = String(form.get('summary') ?? '').trim();
              const followUpStatus = String(form.get('followUpStatus') ?? 'None');
              if (!donorId || !summary) return;
              setSaving(true);
              try {
                const created = await createDonorInteraction({
                  donorId,
                  interactionType: showLogModal,
                  summary,
                  followUpStatus,
                });
                setLogs((cur) => [created, ...cur]);
                setShowLogModal(null);
                notifyModule(`${showLogModal} logged to database`);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to log interaction.');
              } finally {
                setSaving(false);
              }
            }}
          >
            <label className="form-label">
              Donor
              <select required name="donorId" className="form-input mt-1">
                <option value="">Select donor…</option>
                {donors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.displayName} {d.email ? `(${d.email})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Follow-Up Status
              <select name="followUpStatus" className="form-input mt-1" defaultValue="None">
                {['None', 'Pending', 'Scheduled', 'Completed'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Summary Notes
              <textarea
                required
                name="summary"
                className="form-input mt-1 min-h-[90px]"
                placeholder="Summary of discussion, commitments, and next steps"
              />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              <Check size={15} /> {saving ? 'Saving…' : 'Save Communication Log'}
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

export function DonorManagementFollowUp() {
  const [interactions, setInteractions] = useState<DonorInteractionRecord[]>([]);
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [interRes, donorRes] = await Promise.all([listDonorInteractions(), listDonors()]);
      setInteractions(interRes.items);
      setDonors(donorRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load follow-up pipeline.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const donorMap = useMemo(() => new Map(donors.map((d) => [d.id, d])), [donors]);
  const lanes: DonorInteractionRecord['followUpStatus'][] = ['Pending', 'Scheduled', 'Completed', 'None'];

  const moveItem = async (id: string, nextStatus: DonorInteractionRecord['followUpStatus']) => {
    try {
      const updated = await updateDonorInteraction(id, { followUpStatus: nextStatus });
      setInteractions((cur) => cur.map((x) => (x.id === id ? updated : x)));
      notifyModule(`Follow-up updated to ${nextStatus}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update follow-up status.');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Follow-Up &amp; Action Planning</h1>
          <p className="page-subtitle">Track donor follow-ups directly from persisted interaction records</p>
        </div>
        <button type="button" className="btn-primary text-sm" onClick={() => setShowAdd(true)}>
          <Plus size={15} /> Schedule Follow-Up
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {loading && interactions.length === 0 ? (
        <div className="card">
          <div className="card-body py-10 text-center text-sm text-slate-500">Loading follow-up board…</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {lanes.map((lane) => {
            const items = interactions.filter((i) => i.followUpStatus === lane);
            return (
              <div key={lane} className="card">
                <div className="card-header pb-2 mb-2 border-b">
                  <div className="font-bold text-xs text-slate-700 uppercase tracking-wider">{lane}</div>
                  <span className="badge badge-gray text-[10px]">{items.length}</span>
                </div>
                <div className="card-body min-h-[160px] space-y-2 p-3">
                  {items.map((item) => {
                    const donor = donorMap.get(item.donorId);
                    return (
                      <div key={item.id} className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-xs">
                        <div className="font-bold text-xs text-slate-800">{donor?.displayName ?? 'Donor'}</div>
                        <div className="text-[11px] text-slate-500 mt-1 line-clamp-2">{item.summary}</div>
                        <select
                          value={item.followUpStatus}
                          onChange={(e) => void moveItem(item.id, e.target.value as DonorInteractionRecord['followUpStatus'])}
                          className="form-input !py-1 mt-2 text-[11px] text-teal-800 font-semibold"
                        >
                          {lanes.map((stage) => (
                            <option key={stage} value={stage}>
                              {stage}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                  {items.length === 0 && <div className="text-xs text-slate-400 italic text-center py-6">No items</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          {
            label: 'Pending Follow-Ups',
            count: `${interactions.filter((i) => i.followUpStatus === 'Pending').length} awaiting action`,
            icon: <BellRing size={17} />,
          },
          {
            label: 'Scheduled Check-ins',
            count: `${interactions.filter((i) => i.followUpStatus === 'Scheduled').length} scheduled`,
            icon: <CircleDollarSign size={17} />,
          },
          {
            label: 'Completed Touchpoints',
            count: `${interactions.filter((i) => i.followUpStatus === 'Completed').length} completed`,
            icon: <MessageSquare size={17} />,
          },
        ].map((item) => (
          <div key={item.label} className="card">
            <div className="card-body flex items-center gap-3">
              <div className="rounded-xl bg-teal-50 p-3 text-teal-700">{item.icon}</div>
              <div>
                <div className="font-semibold text-slate-800">{item.label}</div>
                <div className="text-xs text-slate-500">{item.count}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {showAdd && (
        <Dialog title="Schedule Donor Follow-Up" onClose={() => setShowAdd(false)}>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const donorId = String(form.get('donorId') ?? '');
              const summary = String(form.get('summary') ?? '').trim();
              const followUpStatus = String(form.get('followUpStatus') ?? 'Scheduled');
              if (!donorId || !summary) return;
              const created = await createDonorInteraction({
                donorId,
                interactionType: 'Call',
                summary,
                followUpStatus,
              });
              setInteractions((cur) => [created, ...cur]);
              setShowAdd(false);
              notifyModule('Follow-up scheduled');
            }}
          >
            <label className="form-label">
              Donor
              <select required name="donorId" className="form-input mt-1">
                <option value="">Select donor…</option>
                {donors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Initial Stage
              <select name="followUpStatus" className="form-input mt-1" defaultValue="Scheduled">
                {lanes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Action Item
              <textarea required name="summary" className="form-input mt-1" rows={2} placeholder="Follow-up purpose" />
            </label>
            <button type="submit" className="btn-primary w-full justify-center">
              <Plus size={15} /> Save Follow-Up
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

export function DonorManagementReports() {
  const [report, setReport] = useState<DonorReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getDonorReports();
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Donor Management reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleExportAll = () => {
    if (!report) return;
    downloadCsv('donor-management-funding-report.csv', [
      ['Funding Stream', 'Records Count', 'INR / INR-Equivalent Total', 'Currency Breakdown'],
      ...report.streams.map((s) => [
        s.stream,
        s.recordsCount,
        s.inrTotal,
        s.currencyBreakdown.map((b) => `${b.currency} ${b.total}`).join('; '),
      ]),
      ['Combined Total (INR)', '', report.kpis.totalFundingReceivedInr, ''],
    ]);
    notifyModule('Donor Management funding report exported as CSV');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Reports &amp; Export</h1>
          <p className="page-subtitle">Database-verified funding stream audits, grant registries &amp; email delivery metrics</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className="btn-primary text-sm" onClick={handleExportAll} disabled={!report}>
            <Download size={15} /> Export Funding CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {loading && !report ? (
        <div className="card">
          <div className="card-body py-10 text-center text-sm text-slate-500">Generating report from database…</div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              icon={<Users size={18} />}
              label="Registered Donors"
              value={String(report?.kpis.totalDonors ?? 0)}
              sub="Database total"
              tone="teal"
            />
            <StatCard
              icon={<CircleDollarSign size={18} />}
              label="Total Funding (INR)"
              value={formatMoney(report?.kpis.totalFundingReceivedInr ?? 0, 'INR')}
              sub="No double-counting"
              tone="green"
            />
            <StatCard
              icon={<TrendingUp size={18} />}
              label="CSR &amp; Grant Records"
              value={String(report?.kpis.totalGrantsCount ?? 0)}
              sub="4 grant categories"
              tone="blue"
            />
            <StatCard
              icon={<Mail size={18} />}
              label="Email &amp; WhatsApp Delivery"
              value={`${report?.kpis.emailDeliveryRate ?? 0}% / ${report?.kpis.whatsappDeliveryRate ?? 0}%`}
              sub={`Email ${report?.kpis.emailsSent ?? 0} sent · WA ${report?.kpis.whatsappSent ?? 0} sent`}
              tone="purple"
            />
          </div>

          <div className="card">
            <SectionHeader title="Funding Stream Audit Breakdown" subtitle="Actual totals per funding classification" />
            <div className="card-body overflow-x-auto">
              <table className="data-table min-w-[650px] w-full">
                <thead>
                  <tr>
                    <th>Funding Stream</th>
                    <th>Records</th>
                    <th>INR / Equivalent Total</th>
                    <th>Currency Breakdown</th>
                    <th>Export</th>
                  </tr>
                </thead>
                <tbody>
                  {(report?.streams ?? []).map((item) => (
                    <tr key={item.stream}>
                      <td className="font-semibold text-slate-800">{item.stream}</td>
                      <td>{item.recordsCount}</td>
                      <td className="font-bold text-teal-700">{formatMoney(item.inrTotal, 'INR')}</td>
                      <td className="text-xs text-slate-600">
                        {item.currencyBreakdown.length > 0
                          ? item.currencyBreakdown.map((b) => `${b.currency} ${b.total.toLocaleString('en-US')} (${b.count})`).join(' · ')
                          : '—'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary !py-1 text-xs"
                          onClick={() => {
                            downloadCsv(`${item.stream.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, [
                              ['Stream', 'Records', 'INR Total', 'Currencies'],
                              [
                                item.stream,
                                item.recordsCount,
                                item.inrTotal,
                                item.currencyBreakdown.map((b) => `${b.currency} ${b.total}`).join('; '),
                              ],
                            ]);
                            notifyModule(`Downloaded ${item.stream} summary`);
                          }}
                        >
                          <Download size={12} /> Download
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
