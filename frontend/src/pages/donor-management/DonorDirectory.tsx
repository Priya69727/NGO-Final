import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Download, Edit, Plus, RefreshCw, Search, Sparkles, Trash2 } from 'lucide-react';
import {
  createDonor,
  deleteDonor as deleteDonorApi,
  listContributions,
  listDonorInteractions,
  listDonors,
  updateDonor,
  type ContributionRecord,
  type DonorInteractionRecord,
  type DonorRecord,
  type DonorType,
} from '../../services/donorApi';
import {
  ConfirmDeleteDialog,
  Dialog,
  downloadCsv,
  formatDateShort,
  formatMoney,
  notifyModule,
  StatusBadge,
  statusToneFor,
} from './sharedUi';
import { isValidEmail } from '../../lib/validation';

const DONOR_TYPES: DonorType[] = ['Individual', 'Corporate', 'Foundation', 'Government', 'Other'];
const RELATIONSHIP_STATUSES = ['New', 'Active', 'Engaged', 'Retention', 'Lapsed'];

export function DonorManagementDirectory() {
  const navigate = useNavigate();
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [contributions, setContributions] = useState<ContributionRecord[]>([]);
  const [interactions, setInteractions] = useState<DonorInteractionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [editingDonor, setEditingDonor] = useState<DonorRecord | null>(null);
  const [deletingDonor, setDeletingDonor] = useState<DonorRecord | null>(null);
  const [selectedDonor, setSelectedDonor] = useState<DonorRecord | null>(null);
  const [profileTab, setProfileTab] = useState('Basic Info');
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [donorRes, contribRes, interRes] = await Promise.all([
        listDonors(),
        listContributions(),
        listDonorInteractions(),
      ]);
      setDonors(donorRes.items);
      setContributions(contribRes.items);
      setInteractions(interRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load donor directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const lifetimeByDonor = useMemo(() => {
    const map = new Map<string, { inr: number; count: number; lastDate: string }>();
    for (const c of contributions) {
      if (c.status !== 'Received') continue;
      const cur = map.get(c.donorId) ?? { inr: 0, count: 0, lastDate: c.contributedOn };
      if ((c.currency || 'INR').toUpperCase() === 'INR') {
        cur.inr += Number(c.amount || 0);
      }
      cur.count += 1;
      if (c.contributedOn > cur.lastDate) cur.lastDate = c.contributedOn;
      map.set(c.donorId, cur);
    }
    return map;
  }, [contributions]);

  const filtered = useMemo(() => {
    return donors.filter((d) => {
      const q = query.trim().toLowerCase();
      const matchQuery =
        !q ||
        [d.displayName, d.donorCode ?? '', d.city ?? '', d.email ?? '', ...(d.interests ?? [])]
          .join(' ')
          .toLowerCase()
          .includes(q);
      const matchType = !typeFilter || d.donorType === typeFilter;
      const matchStatus = !statusFilter || d.relationshipStatus === statusFilter;
      return matchQuery && matchType && matchStatus;
    });
  }, [donors, query, typeFilter, statusFilter]);

  const handleExport = () => {
    const headers = ['Code', 'Name', 'Type', 'City', 'State', 'Email', 'Phone', 'Interests', 'Status', 'Lifetime INR'];
    const rows = filtered.map((d) => [
      d.donorCode ?? '',
      d.displayName,
      d.donorType,
      d.city ?? '',
      d.state ?? '',
      d.email ?? '',
      d.phone ?? '',
      (d.interests ?? []).join('; '),
      d.relationshipStatus,
      lifetimeByDonor.get(d.id)?.inr ?? 0,
    ]);
    downloadCsv('donors-directory.csv', [headers, ...rows]);
    notifyModule(`Exported ${filtered.length} donors to CSV`);
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const form = new FormData(e.currentTarget);
    const displayName = String(form.get('displayName') ?? '').trim();
    const donorType = String(form.get('donorType') ?? 'Individual') as DonorType;
    const city = String(form.get('city') ?? '').trim();
    const state = String(form.get('state') ?? '').trim();
    const email = String(form.get('email') ?? '').trim();
    const phone = String(form.get('phone') ?? '').trim();
    const cause = String(form.get('cause') ?? '').trim();
    const relationshipStatus = String(form.get('relationshipStatus') ?? 'New').trim();
    const whatsappOptIn = form.get('whatsappOptIn') === 'on';
    const notes = String(form.get('notes') ?? '').trim();

    if (!displayName) {
      setFormError('Donor name is required.');
      return;
    }
    if (email && !isValidEmail(email)) {
      setFormError('Enter a valid email address.');
      return;
    }

    setSaving(true);
    try {
      const created = await createDonor({
        donorCode: `DON-${Math.floor(1000 + Math.random() * 9000)}`,
        displayName,
        donorType,
        city: city || null,
        state: state || null,
        email: email || null,
        phone: phone || null,
        whatsappOptIn,
        relationshipStatus,
        interests: cause ? cause.split(',').map((s) => s.trim()).filter(Boolean) : [],
        notes,
      });
      setDonors((cur) => [created, ...cur]);
      setShowAdd(false);
      notifyModule(`${displayName} saved to donor database`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save donor.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingDonor) return;
    setFormError(null);
    const form = new FormData(e.currentTarget);
    const displayName = String(form.get('displayName') ?? '').trim();
    const donorType = String(form.get('donorType') ?? editingDonor.donorType) as DonorType;
    const relationshipStatus = String(form.get('relationshipStatus') ?? editingDonor.relationshipStatus);
    const city = String(form.get('city') ?? '').trim();
    const state = String(form.get('state') ?? '').trim();
    const email = String(form.get('email') ?? '').trim();
    const phone = String(form.get('phone') ?? '').trim();
    const cause = String(form.get('cause') ?? '').trim();
    const whatsappOptIn = form.get('whatsappOptIn') === 'on';
    const notes = String(form.get('notes') ?? '').trim();

    if (email && !isValidEmail(email)) {
      setFormError('Enter a valid email address.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateDonor(editingDonor.id, {
        displayName,
        donorType,
        relationshipStatus,
        city: city || null,
        state: state || null,
        email: email || null,
        phone: phone || null,
        whatsappOptIn,
        interests: cause ? cause.split(',').map((s) => s.trim()).filter(Boolean) : [],
        notes,
      });
      setDonors((cur) => cur.map((d) => (d.id === updated.id ? updated : d)));
      setEditingDonor(null);
      notifyModule(`Updated donor ${updated.displayName}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update donor.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingDonor) return;
    setSaving(true);
    try {
      await deleteDonorApi(deletingDonor.id);
      setDonors((cur) => cur.filter((d) => d.id !== deletingDonor.id));
      if (selectedDonor?.id === deletingDonor.id) setSelectedDonor(null);
      notifyModule(`Deleted donor ${deletingDonor.displayName}`);
      setDeletingDonor(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete donor (may have linked contributions).');
      setDeletingDonor(null);
    } finally {
      setSaving(false);
    }
  };

  const selectedContributions = useMemo(
    () => (selectedDonor ? contributions.filter((c) => c.donorId === selectedDonor.id) : []),
    [contributions, selectedDonor],
  );
  const selectedInteractions = useMemo(
    () => (selectedDonor ? interactions.filter((i) => i.donorId === selectedDonor.id) : []),
    [interactions, selectedDonor],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Donor Directory</h1>
          <p className="page-subtitle">Search, filter, create, edit, and view persisted donor profiles &amp; giving history</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className="btn-secondary text-sm" onClick={handleExport}>
            <Download size={15} /> Export CSV
          </button>
          <button
            type="button"
            className="btn-primary text-sm"
            onClick={() => {
              setFormError(null);
              setShowAdd(true);
            }}
          >
            <Plus size={15} /> Add Donor
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span className="flex items-center gap-2">
            <AlertCircle size={16} /> {error}
          </span>
          <button type="button" className="font-semibold underline" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="card">
        <div className="card-body flex flex-wrap items-center gap-3">
          <div className="search-control flex items-center gap-2.5 flex-1 min-w-[260px]">
            <Search size={15} className="shrink-0 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full bg-transparent text-sm outline-none"
              placeholder="Search by name, donor code, email, city, or cause interest"
            />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="form-input !w-auto min-w-[150px]">
            <option value="">All donor types</option>
            {DONOR_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input !w-auto min-w-[140px]">
            <option value="">All statuses</option>
            {RELATIONSHIP_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title">Registered Donors ({filtered.length})</div>
        </div>
        <div className="card-body overflow-x-auto">
          {loading && donors.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading donors…</div>
          ) : (
            <table className="data-table min-w-[900px] w-full">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Donor Name</th>
                  <th>Type</th>
                  <th>Email</th>
                  <th>Location</th>
                  <th>Interests</th>
                  <th>Received (INR)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((donor) => {
                  const stats = lifetimeByDonor.get(donor.id);
                  return (
                    <tr key={donor.id}>
                      <td className="text-xs font-mono text-slate-500">{donor.donorCode ?? '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="font-bold text-teal-700 hover:underline text-left"
                          onClick={() => {
                            setSelectedDonor(donor);
                            setProfileTab('Basic Info');
                          }}
                        >
                          {donor.displayName}
                        </button>
                      </td>
                      <td>{donor.donorType}</td>
                      <td className="text-xs text-slate-600">{donor.email ?? '—'}</td>
                      <td>{[donor.city, donor.state].filter(Boolean).join(', ') || '—'}</td>
                      <td className="text-xs text-slate-600">{(donor.interests ?? []).join(', ') || '—'}</td>
                      <td className="font-semibold text-slate-800">{formatMoney(stats?.inr ?? 0, 'INR')}</td>
                      <td>
                        <StatusBadge label={donor.relationshipStatus} tone={statusToneFor(donor.relationshipStatus)} />
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-teal-600"
                            title="Edit"
                            onClick={() => {
                              setFormError(null);
                              setEditingDonor(donor);
                            }}
                          >
                            <Edit size={14} />
                          </button>
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Delete"
                            onClick={() => setDeletingDonor(donor)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {!loading && filtered.length === 0 && (
            <div className="py-8 text-center text-sm text-slate-500">No donors match your search criteria.</div>
          )}
        </div>
      </div>

      {showAdd && (
        <Dialog title="Add New Donor" onClose={() => setShowAdd(false)}>
          <form className="space-y-3" onSubmit={handleCreate}>
            {formError && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
            <label className="form-label">
              Donor or Organisation Name
              <input required name="displayName" className="form-input mt-1" placeholder="e.g. Dr. Sunita Rao or Zenith Corp" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Type
                <select name="donorType" className="form-input mt-1">
                  {DONOR_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Relationship Status
                <select name="relationshipStatus" className="form-input mt-1" defaultValue="New">
                  {RELATIONSHIP_STATUSES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Email (for thank-you receipts)
                <input type="email" maxLength={254} name="email" className="form-input mt-1" placeholder="donor@domain.org" />
              </label>
              <label className="form-label">
                Phone
                <input name="phone" className="form-input mt-1" placeholder="+91 98000 00000" />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                City
                <input name="city" className="form-input mt-1" placeholder="e.g. Mumbai" />
              </label>
              <label className="form-label">
                State
                <input name="state" className="form-input mt-1" placeholder="e.g. Maharashtra" />
              </label>
            </div>
            <label className="form-label">
              Cause Interests (comma-separated)
              <input name="cause" className="form-input mt-1" placeholder="e.g. Education, Healthcare" />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" name="whatsappOptIn" className="rounded border-slate-300 text-teal-600" />
              <span>Donor opted in to automated WhatsApp thank-you notifications</span>
            </label>
            <label className="form-label">
              Notes
              <textarea name="notes" className="form-input mt-1" rows={2} placeholder="Donor background & preferences" />
            </label>
            <button type="submit" className="btn-primary w-full justify-center mt-3" disabled={saving}>
              <Plus size={15} /> {saving ? 'Saving…' : 'Save Donor'}
            </button>
          </form>
        </Dialog>
      )}

      {editingDonor && (
        <Dialog title={`Edit: ${editingDonor.displayName}`} onClose={() => setEditingDonor(null)}>
          <form className="space-y-3" onSubmit={handleUpdate}>
            {formError && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
            <label className="form-label">
              Name
              <input required name="displayName" className="form-input mt-1" defaultValue={editingDonor.displayName} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Type
                <select name="donorType" className="form-input mt-1" defaultValue={editingDonor.donorType}>
                  {DONOR_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Status
                <select name="relationshipStatus" className="form-input mt-1" defaultValue={editingDonor.relationshipStatus}>
                  {RELATIONSHIP_STATUSES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Email
                <input type="email" maxLength={254} name="email" className="form-input mt-1" defaultValue={editingDonor.email ?? ''} />
              </label>
              <label className="form-label">
                Phone
                <input name="phone" className="form-input mt-1" defaultValue={editingDonor.phone ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                City
                <input name="city" className="form-input mt-1" defaultValue={editingDonor.city ?? ''} />
              </label>
              <label className="form-label">
                State
                <input name="state" className="form-input mt-1" defaultValue={editingDonor.state ?? ''} />
              </label>
            </div>
            <label className="form-label">
              Cause Interests (comma-separated)
              <input name="cause" className="form-input mt-1" defaultValue={(editingDonor.interests ?? []).join(', ')} />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                name="whatsappOptIn"
                defaultChecked={Boolean(editingDonor.whatsappOptIn)}
                className="rounded border-slate-300 text-teal-600"
              />
              <span>Donor opted in to automated WhatsApp thank-you notifications</span>
            </label>
            <label className="form-label">
              Notes
              <textarea name="notes" className="form-input mt-1" rows={2} defaultValue={editingDonor.notes} />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              <Check size={15} /> {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </form>
        </Dialog>
      )}

      {selectedDonor && (
        <Dialog title={`${selectedDonor.displayName} (${selectedDonor.donorCode ?? 'Donor'})`} onClose={() => setSelectedDonor(null)} wide>
          <div className="mb-4 flex flex-wrap gap-1.5 border-b pb-3">
            {['Basic Info', 'Contribution History', 'Communication History'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setProfileTab(tab)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  profileTab === tab ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {profileTab === 'Basic Info' && (
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
              <span className="text-slate-500">Full Name:</span>
              <span className="font-semibold text-slate-800">{selectedDonor.displayName}</span>
              <span className="text-slate-500">Donor Type:</span>
              <span>{selectedDonor.donorType}</span>
              <span className="text-slate-500">Status:</span>
              <span>
                <StatusBadge label={selectedDonor.relationshipStatus} tone={statusToneFor(selectedDonor.relationshipStatus)} />
              </span>
              <span className="text-slate-500">Email:</span>
              <span>{selectedDonor.email ?? '—'}</span>
              <span className="text-slate-500">Phone:</span>
              <span>{selectedDonor.phone ?? '—'}</span>
              <span className="text-slate-500">Location:</span>
              <span>{[selectedDonor.city, selectedDonor.state].filter(Boolean).join(', ') || '—'}</span>
              <span className="text-slate-500">Causes:</span>
              <span>{(selectedDonor.interests ?? []).join(', ') || '—'}</span>
              <span className="text-slate-500">Notes:</span>
              <span>{selectedDonor.notes || '—'}</span>
            </div>
          )}

          {profileTab === 'Contribution History' && (
            <div className="space-y-2">
              {selectedContributions.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-500">No donations logged for this donor yet.</div>
              ) : (
                selectedContributions.map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-sm">
                    <div>
                      <div className="font-semibold text-slate-800">{formatMoney(c.amount, c.currency)}</div>
                      <div className="text-xs text-slate-500">
                        {formatDateShort(c.contributedOn)} · {c.category} {c.transactionReference ? `· Ref: ${c.transactionReference}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge label={c.status} tone={statusToneFor(c.status)} />
                      <StatusBadge label={`Email: ${c.thankYouEmailStatus}`} tone={statusToneFor(c.thankYouEmailStatus)} />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {profileTab === 'Communication History' && (
            <div className="space-y-2">
              {selectedInteractions.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-500">No communication interactions logged yet.</div>
              ) : (
                selectedInteractions.map((i) => (
                  <div key={i.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <StatusBadge label={i.interactionType} tone="blue" />
                      <span className="text-xs text-slate-400">{formatDateShort(i.occurredAt)}</span>
                    </div>
                    <div className="mt-1.5 text-slate-700">{i.summary}</div>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="btn-primary w-full justify-center text-sm"
              onClick={() => {
                localStorage.setItem('birthday-project.active-profile-id', String(selectedDonor.id));
                notifyModule(`Switching to Birthday Project outreach for ${selectedDonor.displayName}`);
                navigate('/birthday-project/action-workspace');
              }}
            >
              <Sparkles size={15} /> Start Outreach in Birthday Project
            </button>
          </div>
        </Dialog>
      )}

      {deletingDonor && (
        <ConfirmDeleteDialog
          title="Delete Donor Profile"
          message={`Delete "${deletingDonor.displayName}" from the database? Donors with existing contributions cannot be deleted until their contributions are removed.`}
          busy={saving}
          onCancel={() => setDeletingDonor(null)}
          onConfirm={() => void handleDelete()}
        />
      )}
    </div>
  );
}
