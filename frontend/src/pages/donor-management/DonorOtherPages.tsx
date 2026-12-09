import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Mail,
  MessageSquare,
  Package,
  PauseCircle,
  Pencil,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiList } from '../../services/apiClient';
import {
  completeCampaign,
  createCampaign,
  createDonorInteraction,
  deleteCampaign,
  deleteDonorInteraction,
  getDonorReports,
  listCampaigns,
  listDonorInteractions,
  listDonors,
  updateCampaign,
  updateCampaignProgress,
  updateDonorInteraction,
  uploadCampaignAttachment,
  type CampaignAttachment,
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

const CAMPAIGN_CAUSE_CATEGORIES = [
  'Education',
  'Healthcare',
  'Child Welfare',
  'Women Empowerment',
  'Nutrition & Food Security',
  'Environment & Sustainability',
  'Disaster Relief',
  'Community Development',
  'General Relief',
];

const CAMPAIGN_CHANNEL_OPTIONS = ['Online', 'CSR', 'Material Drive', 'Events', 'Grants', 'Direct Outreach'];

interface ProjectLite {
  id: string;
  name: string;
}

function CampaignMediaPicker({
  attachments,
  coverImageUrl,
  onChangeAttachments,
  onChangeCover,
  onError,
}: {
  attachments: CampaignAttachment[];
  coverImageUrl: string;
  onChangeAttachments: (next: CampaignAttachment[]) => void;
  onChangeCover: (url: string) => void;
  onError: (msg: string) => void;
}) {
  const [uploading, setUploading] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const uploaded: CampaignAttachment[] = [];
      for (const file of Array.from(files)) {
        const item = await uploadCampaignAttachment(file);
        uploaded.push(item);
      }
      const next = [...attachments, ...uploaded];
      onChangeAttachments(next);
      if (!coverImageUrl) {
        const firstImg = uploaded.find((a) => a.kind === 'image') ?? next.find((a) => a.kind === 'image');
        if (firstImg) onChangeCover(firstImg.url);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to upload file.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-slate-700">Campaign Images &amp; Documents</div>
          <div className="text-[11px] text-slate-500">Upload photos (PNG/JPG/WEBP) or documents (PDF/DOCX/XLSX/CSV, max 10MB)</div>
        </div>
        <label className="btn-secondary !py-1.5 !px-3 text-xs cursor-pointer">
          <Upload size={13} /> {uploading ? 'Uploading…' : 'Add Images / Docs'}
          <input
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {attachments.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {attachments.map((att) => {
            const isCover = att.kind === 'image' && coverImageUrl === att.url;
            return (
              <div key={att.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {att.kind === 'image' ? (
                    <img src={att.url} alt={att.name} className="h-10 w-10 rounded object-cover border border-slate-200 shrink-0" />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded bg-slate-100 text-slate-500 shrink-0">
                      <FileText size={16} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <a href={att.url} target="_blank" rel="noreferrer" className="block truncate font-medium text-slate-800 hover:text-teal-700">
                      {att.name}
                    </a>
                    <div className="flex items-center gap-2 text-[10px] text-slate-400">
                      <span>{att.kind === 'image' ? 'Image' : 'Document'}</span>
                      {att.size > 0 && <span>· {Math.max(1, Math.round(att.size / 1024))} KB</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {att.kind === 'image' && (
                    <button
                      type="button"
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        isCover ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-teal-50 hover:text-teal-700'
                      }`}
                      onClick={() => onChangeCover(isCover ? '' : att.url)}
                    >
                      {isCover ? 'Cover' : 'Set Cover'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="p-1 text-slate-400 hover:text-rose-600"
                    title="Remove file"
                    onClick={() => {
                      onChangeAttachments(attachments.filter((item) => item.id !== att.id));
                      if (coverImageUrl === att.url) onChangeCover('');
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DonorManagementCampaigns() {
  const [statusFilter, setStatusFilter] = useState('All');
  const [causeFilter, setCauseFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [projects, setProjects] = useState<ProjectLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedCampaign, setSelectedCampaign] = useState<CampaignRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingCampaign, setDeletingCampaign] = useState<CampaignRecord | null>(null);
  const [completingCampaign, setCompletingCampaign] = useState<CampaignRecord | null>(null);
  const [completeEndDate, setCompleteEndDate] = useState('');
  const [completeNotes, setCompleteNotes] = useState('');
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  // Dedicated Progress & Impact modal
  const [progressCampaign, setProgressCampaign] = useState<CampaignRecord | null>(null);
  const [pManualRaised, setPManualRaised] = useState('0');
  const [pManualGifts, setPManualGifts] = useState('0');
  const [pMaterialsSummary, setPMaterialsSummary] = useState('');
  const [pPeopleReached, setPPeopleReached] = useState('0');
  const [pTargetPeople, setPTargetPeople] = useState('0');
  const [pProgressNotes, setPProgressNotes] = useState('');
  const [pCoverUrl, setPCoverUrl] = useState('');
  const [pAttachments, setPAttachments] = useState<CampaignAttachment[]>([]);
  const [pError, setPError] = useState<string | null>(null);

  // Form fields
  const [fName, setFName] = useState('');
  const [fCode, setFCode] = useState('');
  const [fCause, setFCause] = useState('Education');
  const [fStatus, setFStatus] = useState<CampaignRecord['status']>('Active');
  const [fCurrency, setFCurrency] = useState('INR');
  const [fGoal, setFGoal] = useState('500000');
  const [fTargetDonors, setFTargetDonors] = useState('50');
  const [fTargetPeople, setFTargetPeople] = useState('250');
  const [fStartsOn, setFStartsOn] = useState('');
  const [fEndsOn, setFEndsOn] = useState('');
  const [fProjectId, setFProjectId] = useState('');
  const [fLead, setFLead] = useState('');
  const [fChannels, setFChannels] = useState<string[]>(['Online', 'CSR', 'Direct Outreach']);
  const [fTax80g, setFTax80g] = useState(true);
  const [fDescription, setFDescription] = useState('');
  const [fCoverUrl, setFCoverUrl] = useState('');
  const [fAttachments, setFAttachments] = useState<CampaignAttachment[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [campRes, projRes] = await Promise.all([
        listCampaigns(),
        apiList<ProjectLite>('projects', { limit: 100 }).catch(() => ({ items: [] as ProjectLite[] })),
      ]);
      setCampaigns(campRes.items);
      setProjects(projRes.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load campaigns.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openCreateModal = () => {
    setEditingCampaign(null);
    setFName('');
    setFCode('');
    setFCause('Education');
    setFStatus('Active');
    setFCurrency('INR');
    setFGoal('');
    setFTargetDonors('');
    setFTargetPeople('');
    setFStartsOn('');
    setFEndsOn('');
    setFProjectId('');
    setFLead('');
    setFChannels(['Online', 'CSR', 'Direct Outreach']);
    setFTax80g(true);
    setFDescription('');
    setFCoverUrl('');
    setFAttachments([]);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (camp: CampaignRecord) => {
    setEditingCampaign(camp);
    setFName(camp.name);
    setFCode(camp.campaignCode ?? '');
    setFCause(camp.causeCategory || 'General Relief');
    setFStatus(camp.status);
    setFCurrency(camp.currency || 'INR');
    setFGoal(String(camp.goalAmount ?? 0));
    setFTargetDonors(String(camp.targetDonors ?? 0));
    setFTargetPeople(String(camp.targetPeople ?? 0));
    setFStartsOn(camp.startsOn ? camp.startsOn.slice(0, 10) : '');
    setFEndsOn(camp.endsOn ? camp.endsOn.slice(0, 10) : '');
    setFProjectId(camp.projectId ?? '');
    setFLead(camp.campaignLead ?? '');
    const parsedChannels = (camp.fundraisingChannels || 'Online, CSR, Direct Outreach')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setFChannels(parsedChannels.length > 0 ? parsedChannels : ['Online']);
    setFTax80g(camp.taxBenefit80g ?? true);
    setFDescription(camp.description ?? '');
    setFCoverUrl(camp.coverImageUrl ?? '');
    setFAttachments(Array.isArray(camp.attachments) ? camp.attachments : []);
    setFormError(null);
    setFormOpen(true);
  };

  const openProgressModal = (camp: CampaignRecord) => {
    setProgressCampaign(camp);
    setPManualRaised(String(camp.manualRaisedAmount ?? 0));
    setPManualGifts(String(camp.manualGiftsCount ?? 0));
    setPMaterialsSummary(camp.materialsRaisedSummary ?? '');
    setPPeopleReached(String(camp.peopleReached ?? 0));
    setPTargetPeople(String(camp.targetPeople ?? 0));
    setPProgressNotes(camp.progressNotes ?? '');
    setPCoverUrl(camp.coverImageUrl ?? '');
    setPAttachments(Array.isArray(camp.attachments) ? camp.attachments : []);
    setPError(null);
  };

  const toggleChannel = (ch: string) => {
    setFChannels((prev) => (prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]));
  };

  const openCompleteModal = (camp: CampaignRecord) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const startIso = camp.startsOn ? camp.startsOn.slice(0, 10) : '';
    const existingEndIso = camp.endsOn ? camp.endsOn.slice(0, 10) : '';
    const defaultEnd = existingEndIso || (startIso && todayIso < startIso ? startIso : todayIso);
    setCompletingCampaign(camp);
    setCompleteEndDate(defaultEnd);
    setCompleteNotes('');
    setCompleteError(null);
  };

  const handleQuickStatusChange = async (camp: CampaignRecord, nextStatus: CampaignRecord['status']) => {
    setStatusBusyId(camp.id);
    setError(null);
    try {
      const updated = await updateCampaign(camp.id, { status: nextStatus });
      setCampaigns((cur) => cur.map((c) => (c.id === camp.id ? updated : c)));
      if (selectedCampaign?.id === camp.id) setSelectedCampaign(updated);
      notifyModule(`Campaign "${camp.name}" marked ${nextStatus}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update campaign status.');
    } finally {
      setStatusBusyId(null);
    }
  };

  const visibleCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (causeFilter !== 'All' && (c.causeCategory || 'General Relief') !== causeFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.campaignCode ?? ''} ${c.causeCategory ?? ''} ${c.campaignLead ?? ''} ${c.projectName ?? ''} ${c.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [campaigns, statusFilter, causeFilter, searchQuery]);

  const summaryStats = useMemo(() => {
    const activeCount = campaigns.filter((c) => c.status === 'Active').length;
    const inrGoal = campaigns.filter((c) => (c.currency || 'INR') === 'INR').reduce((s, c) => s + Number(c.goalAmount || 0), 0);
    const totalRaised = campaigns.reduce((s, c) => s + Number(c.raisedAmount || 0), 0);
    return { activeCount, inrGoal, totalRaised };
  }, [campaigns]);

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Campaigns &amp; Causes</h1>
          <p className="page-subtitle">Manage NGO fundraising campaigns, cause goals, 80G eligibility &amp; linked projects</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className="btn-primary text-sm" onClick={openCreateModal}>
            <Plus size={14} /> Add Campaign
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={<Target size={18} />} label="Total Campaigns" value={String(campaigns.length)} sub={`${summaryStats.activeCount} active`} tone="teal" />
        <StatCard icon={<TrendingUp size={18} />} label="Active Drives" value={String(summaryStats.activeCount)} sub="Currently fundraising" tone="green" />
        <StatCard icon={<CircleDollarSign size={18} />} label="Combined INR Goal" value={formatMoney(summaryStats.inrGoal, 'INR')} sub="Target across INR drives" tone="blue" />
        <StatCard icon={<ShieldCheck size={18} />} label="Raised Toward Drives" value={formatMoney(summaryStats.totalRaised, 'INR')} sub="From linked donations" tone="amber" />
      </div>

      <div className="card">
        <div className="card-body flex flex-wrap items-center gap-3">
          <div className="search-control flex-1 min-w-[220px]">
            <Search size={15} className="search-icon" />
            <input
              type="text"
              className="form-input text-sm"
              placeholder="Search campaign name, code, cause, lead or project..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select className="form-input !w-auto text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {['All', 'Active', 'Upcoming', 'Completed', 'Paused'].map((s) => (
              <option key={s} value={s}>{s === 'All' ? 'All Statuses' : s}</option>
            ))}
          </select>
          <select className="form-input !w-auto text-sm" value={causeFilter} onChange={(e) => setCauseFilter(e.target.value)}>
            <option value="All">All Causes</option>
            {CAMPAIGN_CAUSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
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
          {visibleCampaigns.map((camp) => {
            const raised = Number(camp.raisedAmount ?? 0);
            const goal = Number(camp.goalAmount ?? 0);
            const pct = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0;
            const reached = Number(camp.peopleReached ?? 0);
            const targetPeople = Number(camp.targetPeople ?? 0);
            const reachPct = targetPeople > 0 ? Math.min(100, Math.round((reached / targetPeople) * 100)) : 0;
            const atts = Array.isArray(camp.attachments) ? camp.attachments : [];
            const photoCount = atts.filter((a) => a.kind === 'image').length;
            const docCount = atts.filter((a) => a.kind === 'document').length;
            const coverSrc = camp.coverImageUrl || atts.find((a) => a.kind === 'image')?.url || '';
            const materialsCombined = [camp.linkedMaterialSummary, camp.materialsRaisedSummary].filter(Boolean).join(' · ');

            return (
              <div key={camp.id} className="card text-left transition hover:shadow-md overflow-hidden">
                {coverSrc && (
                  <div className="h-36 w-full overflow-hidden bg-slate-100 border-b border-slate-200">
                    <img src={coverSrc} alt={camp.name} className="h-full w-full object-cover" />
                  </div>
                )}
                <div className="card-header">
                  <div>
                    <button
                      type="button"
                      className="card-title text-left hover:text-teal-700"
                      onClick={() => setSelectedCampaign(camp)}
                    >
                      {camp.name}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      {camp.campaignCode && <span className="font-mono rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{camp.campaignCode}</span>}
                      <span className="rounded bg-teal-50 px-1.5 py-0.5 font-medium text-teal-800">{camp.causeCategory || 'General Relief'}</span>
                      {camp.taxBenefit80g !== false && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">80G Eligible</span>
                      )}
                      {atts.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                          <ImageIcon size={11} />
                          {photoCount > 0 ? `${photoCount} photo${photoCount > 1 ? 's' : ''}` : ''}
                          {photoCount > 0 && docCount > 0 ? ' · ' : ''}
                          {docCount > 0 ? `${docCount} doc${docCount > 1 ? 's' : ''}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge label={camp.status} tone={statusToneFor(camp.status)} />
                    <button
                      type="button"
                      className="p-1 text-slate-400 hover:text-teal-700"
                      title="Edit Campaign"
                      onClick={() => openEditModal(camp)}
                    >
                      <Pencil size={14} />
                    </button>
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
                <div className="card-body space-y-2.5">
                  <div className="text-xs text-slate-600 whitespace-pre-line">{camp.description || 'No description provided.'}</div>

                  {goal > 0 && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-medium text-slate-600">
                        <span>Raised: <strong className="text-slate-800">{formatMoney(raised, camp.currency)}</strong> ({camp.donationsCount ?? 0} gifts)</span>
                        <span>{pct}% of {formatMoney(goal, camp.currency)}</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}

                  {(reached > 0 || targetPeople > 0) && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-medium text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Users size={11} className="text-teal-700" />
                          People Reached: <strong className="text-slate-800">{reached.toLocaleString('en-IN')}</strong>
                          {targetPeople > 0 ? ` / ${targetPeople.toLocaleString('en-IN')}` : ''}
                        </span>
                        {targetPeople > 0 && <span>{reachPct}%</span>}
                      </div>
                      {targetPeople > 0 && (
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${reachPct}%` }} />
                        </div>
                      )}
                    </div>
                  )}

                  {materialsCombined && (
                    <div className="rounded-lg bg-amber-50/70 border border-amber-200/70 px-2.5 py-1.5 text-[11px] text-amber-900 flex items-start gap-1.5">
                      <Package size={13} className="shrink-0 mt-0.5 text-amber-700" />
                      <span><strong>Materials Raised:</strong> {materialsCombined}</span>
                    </div>
                  )}

                  {camp.progressNotes && (
                    <div className="rounded-lg bg-slate-50 border border-slate-200/70 px-2.5 py-1.5 text-[11px] text-slate-600">
                      <strong>Latest Progress:</strong> {camp.progressNotes}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600 pt-1">
                    <span>
                      Goal: <strong className="text-slate-800">{formatMoney(camp.goalAmount, camp.currency)}</strong>
                      {camp.targetDonors ? ` · Target: ${camp.targetDonors} donors` : ''}
                    </span>
                    <span>
                      Dates: {formatDateShort(camp.startsOn)} – {formatDateShort(camp.endsOn)}
                    </span>
                  </div>

                  {(camp.projectName || camp.campaignLead || camp.fundraisingChannels) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                      {camp.projectName && <span>Project: <strong className="text-slate-700">{camp.projectName}</strong></span>}
                      {camp.campaignLead && <span>Lead: <strong className="text-slate-700">{camp.campaignLead}</strong></span>}
                      {camp.fundraisingChannels && <span>Channels: {camp.fundraisingChannels}</span>}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className="btn-secondary !py-1 !px-2.5 text-xs"
                        onClick={() => openProgressModal(camp)}
                      >
                        <TrendingUp size={13} /> Update Progress
                      </button>
                      {camp.status !== 'Completed' ? (
                        <>
                          <button
                            type="button"
                            className="btn-primary !py-1 !px-2.5 text-xs"
                            disabled={statusBusyId === camp.id}
                            onClick={() => openCompleteModal(camp)}
                          >
                            <CheckCircle2 size={13} /> End Campaign
                          </button>
                          {camp.status === 'Active' ? (
                            <button
                              type="button"
                              className="btn-secondary !py-1 !px-2.5 text-xs"
                              disabled={statusBusyId === camp.id}
                              onClick={() => void handleQuickStatusChange(camp, 'Paused')}
                            >
                              <PauseCircle size={13} /> Pause
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn-secondary !py-1 !px-2.5 text-xs"
                              disabled={statusBusyId === camp.id}
                              onClick={() => void handleQuickStatusChange(camp, 'Active')}
                            >
                              <PlayCircle size={13} /> {camp.status === 'Upcoming' ? 'Launch' : 'Resume'}
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800">
                            <CheckCircle2 size={12} /> Completed {camp.endsOn ? `on ${formatDateShort(camp.endsOn)}` : ''}
                          </span>
                          <button
                            type="button"
                            className="btn-secondary !py-1 !px-2.5 text-xs"
                            disabled={statusBusyId === camp.id}
                            onClick={() => void handleQuickStatusChange(camp, 'Active')}
                          >
                            <RotateCcw size={12} /> Reopen
                          </button>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      className="text-xs font-medium text-teal-700 hover:underline"
                      onClick={() => setSelectedCampaign(camp)}
                    >
                      View Details
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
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
            {(selectedCampaign.coverImageUrl || selectedCampaign.attachments?.some((a) => a.kind === 'image')) && (
              <div className="h-44 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                <img
                  src={selectedCampaign.coverImageUrl || selectedCampaign.attachments?.find((a) => a.kind === 'image')?.url}
                  alt={selectedCampaign.name}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <div>
                Code: <span className="font-mono font-semibold text-slate-800">{selectedCampaign.campaignCode ?? '—'}</span>
              </div>
              <div>
                Status: <span className="font-semibold text-slate-800">{selectedCampaign.status}</span>
              </div>
              <div>
                Cause Category: <span className="font-semibold text-slate-800">{selectedCampaign.causeCategory || 'General Relief'}</span>
              </div>
              <div>
                80G Tax Benefit: <span className="font-semibold text-slate-800">{selectedCampaign.taxBenefit80g !== false ? 'Eligible' : 'Not Applicable'}</span>
              </div>
              <div>
                Goal Amount:{' '}
                <span className="font-bold text-slate-800">
                  {formatMoney(selectedCampaign.goalAmount, selectedCampaign.currency)}
                </span>
              </div>
              <div>
                Total Raised:{' '}
                <span className="font-bold text-teal-700">
                  {formatMoney(selectedCampaign.raisedAmount ?? 0, selectedCampaign.currency)} ({selectedCampaign.donationsCount ?? 0} gifts)
                </span>
              </div>
              <div>
                People Reached:{' '}
                <span className="font-semibold text-slate-800">
                  {(selectedCampaign.peopleReached ?? 0).toLocaleString('en-IN')}
                  {selectedCampaign.targetPeople ? ` / ${selectedCampaign.targetPeople.toLocaleString('en-IN')}` : ''}
                </span>
              </div>
              <div>
                Period: {formatDateShort(selectedCampaign.startsOn)} – {formatDateShort(selectedCampaign.endsOn)}
              </div>
              {(selectedCampaign.materialsRaisedSummary || selectedCampaign.linkedMaterialSummary) && (
                <div className="col-span-2">
                  Materials Raised:{' '}
                  <span className="font-semibold text-slate-800">
                    {[selectedCampaign.linkedMaterialSummary, selectedCampaign.materialsRaisedSummary].filter(Boolean).join(' · ')}
                  </span>
                </div>
              )}
              {selectedCampaign.projectName && (
                <div className="col-span-2">
                  Linked Project: <span className="font-semibold text-slate-800">{selectedCampaign.projectName}</span>
                </div>
              )}
              {selectedCampaign.campaignLead && (
                <div>
                  Campaign Lead: <span className="font-semibold text-slate-800">{selectedCampaign.campaignLead}</span>
                </div>
              )}
              {selectedCampaign.fundraisingChannels && (
                <div>
                  Channels: <span className="font-semibold text-slate-800">{selectedCampaign.fundraisingChannels}</span>
                </div>
              )}
            </div>
            <p className="text-xs text-slate-600 whitespace-pre-line">{selectedCampaign.description || 'No campaign description.'}</p>
            {selectedCampaign.progressNotes && (
              <div className="rounded-lg bg-teal-50/70 border border-teal-200/70 px-3 py-2 text-xs text-teal-900">
                <strong>Progress Update:</strong> {selectedCampaign.progressNotes}
              </div>
            )}
            {Array.isArray(selectedCampaign.attachments) && selectedCampaign.attachments.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-700">Campaign Photos &amp; Documents ({selectedCampaign.attachments.length})</div>
                <div className="grid grid-cols-2 gap-2">
                  {selectedCampaign.attachments.map((att) => (
                    <a
                      key={att.id}
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-xs hover:border-teal-400"
                    >
                      {att.kind === 'image' ? (
                        <img src={att.url} alt={att.name} className="h-9 w-9 rounded object-cover shrink-0" />
                      ) : (
                        <FileText size={16} className="text-slate-500 shrink-0" />
                      )}
                      <span className="truncate font-medium text-slate-700">{att.name}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary flex-1 justify-center"
                onClick={() => {
                  const target = selectedCampaign;
                  setSelectedCampaign(null);
                  openProgressModal(target);
                }}
              >
                <TrendingUp size={14} /> Update Progress
              </button>
              {selectedCampaign.status !== 'Completed' ? (
                <button
                  type="button"
                  className="btn-primary flex-1 justify-center"
                  onClick={() => {
                    const target = selectedCampaign;
                    setSelectedCampaign(null);
                    openCompleteModal(target);
                  }}
                >
                  <CheckCircle2 size={14} /> End &amp; Complete
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-secondary flex-1 justify-center"
                  disabled={statusBusyId === selectedCampaign.id}
                  onClick={() => void handleQuickStatusChange(selectedCampaign, 'Active')}
                >
                  <RotateCcw size={14} /> Reopen Campaign
                </button>
              )}
              <button
                type="button"
                className="btn-secondary flex-1 justify-center"
                onClick={() => {
                  const target = selectedCampaign;
                  setSelectedCampaign(null);
                  openEditModal(target);
                }}
              >
                <Pencil size={14} /> Edit Campaign
              </button>
              <button
                type="button"
                className="btn-secondary flex-1 justify-center"
                onClick={() => {
                  downloadCsv(`campaign-${selectedCampaign.name.toLowerCase().replace(/\s+/g, '-')}.csv`, [
                    ['Campaign', 'Code', 'Cause', 'Status', 'Goal', 'Raised', 'Currency', 'Target Donors', '80G Eligible', 'Project', 'Lead', 'Channels', 'Starts On', 'Ends On'],
                    [
                      selectedCampaign.name,
                      selectedCampaign.campaignCode ?? '',
                      selectedCampaign.causeCategory ?? 'General Relief',
                      selectedCampaign.status,
                      selectedCampaign.goalAmount,
                      selectedCampaign.raisedAmount ?? 0,
                      selectedCampaign.currency,
                      selectedCampaign.targetDonors ?? 0,
                      selectedCampaign.taxBenefit80g !== false ? 'Yes' : 'No',
                      selectedCampaign.projectName ?? '',
                      selectedCampaign.campaignLead ?? '',
                      selectedCampaign.fundraisingChannels ?? '',
                      selectedCampaign.startsOn ?? '',
                      selectedCampaign.endsOn ?? '',
                    ],
                  ]);
                  notifyModule(`Exported summary for ${selectedCampaign.name}`);
                }}
              >
                <Eye size={15} /> Export Summary
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {formOpen && (
        <Dialog
          title={editingCampaign ? `Edit Campaign — ${editingCampaign.name}` : 'Add Fundraising Campaign'}
          onClose={() => setFormOpen(false)}
        >
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setFormError(null);
              const trimmedName = fName.trim();
              if (!trimmedName) {
                setFormError('Campaign Name is required.');
                return;
              }
              const parsedGoal = fGoal.trim() === '' ? 0 : Number(fGoal);
              if (Number.isNaN(parsedGoal) || parsedGoal < 0) {
                setFormError('Goal Amount must be 0 or greater.');
                return;
              }
              const parsedTargetDonors = fTargetDonors.trim() === '' ? 0 : Number(fTargetDonors);
              if (!Number.isInteger(parsedTargetDonors) || parsedTargetDonors < 0) {
                setFormError('Target Donors must be a whole number (0 or more).');
                return;
              }
              const parsedTargetPeople = fTargetPeople.trim() === '' ? 0 : Number(fTargetPeople);
              if (!Number.isInteger(parsedTargetPeople) || parsedTargetPeople < 0) {
                setFormError('Target People Reached must be a whole number (0 or more).');
                return;
              }
              if (fStartsOn && fEndsOn && fEndsOn < fStartsOn) {
                setFormError('End Date cannot be earlier than Start Date.');
                return;
              }

              const payload: Record<string, unknown> = {
                name: trimmedName,
                campaignCode: fCode.trim() || null,
                causeCategory: fCause,
                status: fStatus,
                currency: fCurrency,
                goalAmount: parsedGoal,
                targetDonors: parsedTargetDonors,
                targetPeople: parsedTargetPeople,
                startsOn: fStartsOn || null,
                endsOn: fEndsOn || null,
                projectId: fProjectId || null,
                campaignLead: fLead.trim(),
                fundraisingChannels: fChannels.join(', '),
                taxBenefit80g: fTax80g,
                description: fDescription.trim(),
                coverImageUrl: fCoverUrl,
                attachments: fAttachments,
              };

              setSaving(true);
              try {
                if (editingCampaign) {
                  const updated = await updateCampaign(editingCampaign.id, payload);
                  setCampaigns((cur) => cur.map((c) => (c.id === editingCampaign.id ? updated : c)));
                  notifyModule(`Campaign "${updated.name}" updated`);
                } else {
                  const created = await createCampaign(payload);
                  setCampaigns((cur) => [created, ...cur]);
                  notifyModule(`Campaign "${created.name}" created`);
                }
                setFormOpen(false);
              } catch (err) {
                setFormError(err instanceof Error ? err.message : 'Unable to save campaign.');
              } finally {
                setSaving(false);
              }
            }}
          >
            {formError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="form-label sm:col-span-2">
                Campaign Name *
                <input
                  required
                  className="form-input mt-1"
                  placeholder="e.g. Winter Warmth Drive 2026"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                />
              </label>
              <label className="form-label">
                Campaign Code (Optional)
                <input
                  className="form-input mt-1 font-mono text-xs"
                  placeholder="Auto-generated if blank"
                  value={fCode}
                  onChange={(e) => setFCode(e.target.value)}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="form-label">
                Cause Category
                <select className="form-input mt-1" value={fCause} onChange={(e) => setFCause(e.target.value)}>
                  {CAMPAIGN_CAUSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Status
                <select
                  className="form-input mt-1"
                  value={fStatus}
                  onChange={(e) => setFStatus(e.target.value as CampaignRecord['status'])}
                >
                  {['Active', 'Upcoming', 'Completed', 'Paused'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="form-label">
                Currency
                <select className="form-input mt-1" value={fCurrency} onChange={(e) => setFCurrency(e.target.value)}>
                  {['INR', 'USD', 'EUR', 'GBP'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Goal Amount *
                <input
                  required
                  type="number"
                  min="0"
                  step="any"
                  className="form-input mt-1"
                  placeholder="1500000"
                  value={fGoal}
                  onChange={(e) => setFGoal(e.target.value)}
                />
              </label>
              <label className="form-label">
                Target Donors
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="form-input mt-1"
                  placeholder="e.g. 100"
                  value={fTargetDonors}
                  onChange={(e) => setFTargetDonors(e.target.value)}
                />
              </label>
              <label className="form-label">
                Target People
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="form-input mt-1"
                  placeholder="e.g. 500"
                  value={fTargetPeople}
                  onChange={(e) => setFTargetPeople(e.target.value)}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Start Date
                <input
                  type="date"
                  className="form-input mt-1"
                  value={fStartsOn}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setFStartsOn(nextStart);
                    if (fEndsOn && nextStart && fEndsOn < nextStart) {
                      setFormError('End Date cannot be earlier than Start Date.');
                    } else if (formError === 'End Date cannot be earlier than Start Date.') {
                      setFormError(null);
                    }
                  }}
                />
              </label>
              <label className="form-label">
                End Date
                <input
                  type="date"
                  min={fStartsOn || undefined}
                  className="form-input mt-1"
                  value={fEndsOn}
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    setFEndsOn(nextEnd);
                    if (fStartsOn && nextEnd && nextEnd < fStartsOn) {
                      setFormError('End Date cannot be earlier than Start Date.');
                    } else if (formError === 'End Date cannot be earlier than Start Date.') {
                      setFormError(null);
                    }
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="form-label">
                Linked NGO Project (Optional)
                <select className="form-input mt-1" value={fProjectId} onChange={(e) => setFProjectId(e.target.value)}>
                  <option value="">-- General NGO Fundraising --</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Campaign Lead / Coordinator
                <input
                  className="form-input mt-1"
                  placeholder="e.g. Priya Sharma"
                  value={fLead}
                  onChange={(e) => setFLead(e.target.value)}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="form-label block">Fundraising Channels</span>
              <div className="flex flex-wrap gap-2">
                {CAMPAIGN_CHANNEL_OPTIONS.map((ch) => {
                  const checked = fChannels.includes(ch);
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => toggleChannel(ch)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                        checked
                          ? 'bg-teal-50 border-teal-400 text-teal-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {checked ? '✓ ' : ''}{ch}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={fTax80g}
                onChange={(e) => setFTax80g(e.target.checked)}
                className="rounded text-teal-600"
              />
              <span>Eligible for <strong>80G Tax Exemption Certificate</strong></span>
            </label>

            <label className="form-label">
              Description &amp; Impact Objectives
              <textarea
                className="form-input mt-1"
                rows={2}
                placeholder="Campaign objectives, target beneficiaries & expected impact"
                value={fDescription}
                onChange={(e) => setFDescription(e.target.value)}
              />
            </label>

            <CampaignMediaPicker
              attachments={fAttachments}
              coverImageUrl={fCoverUrl}
              onChangeAttachments={setFAttachments}
              onChangeCover={setFCoverUrl}
              onError={setFormError}
            />

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary text-sm" onClick={() => setFormOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary text-sm" disabled={saving}>
                <Plus size={15} /> {saving ? 'Saving…' : editingCampaign ? 'Update Campaign' : 'Save Campaign'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {progressCampaign && (
        <Dialog
          title={`Update Progress & Media — ${progressCampaign.name}`}
          onClose={() => setProgressCampaign(null)}
        >
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setPError(null);
              const mRaised = pManualRaised.trim() === '' ? 0 : Number(pManualRaised);
              const mGifts = pManualGifts.trim() === '' ? 0 : Number(pManualGifts);
              const reached = pPeopleReached.trim() === '' ? 0 : Number(pPeopleReached);
              const tPeople = pTargetPeople.trim() === '' ? 0 : Number(pTargetPeople);

              if (Number.isNaN(mRaised) || mRaised < 0) {
                setPError('Offline / Manual Funds Raised must be 0 or greater.');
                return;
              }
              if (!Number.isInteger(mGifts) || mGifts < 0) {
                setPError('Field / Manual Gifts Count must be a whole number (0 or more).');
                return;
              }
              if (!Number.isInteger(reached) || reached < 0 || !Number.isInteger(tPeople) || tPeople < 0) {
                setPError('People Reached and Target People must be whole numbers (0 or more).');
                return;
              }

              setSaving(true);
              try {
                const updated = await updateCampaignProgress(progressCampaign.id, {
                  manualRaisedAmount: mRaised,
                  manualGiftsCount: mGifts,
                  materialsRaisedSummary: pMaterialsSummary.trim(),
                  peopleReached: reached,
                  targetPeople: tPeople,
                  progressNotes: pProgressNotes.trim(),
                  coverImageUrl: pCoverUrl,
                  attachments: pAttachments,
                });
                setCampaigns((cur) => cur.map((c) => (c.id === progressCampaign.id ? updated : c)));
                setProgressCampaign(null);
                notifyModule(`Updated progress for "${updated.name}"`);
              } catch (err) {
                setPError(err instanceof Error ? err.message : 'Unable to update campaign progress.');
              } finally {
                setSaving(false);
              }
            }}
          >
            <div className="rounded-xl bg-teal-50/70 border border-teal-200/70 p-3 text-xs space-y-1 text-slate-700">
              <div className="font-semibold text-teal-900">Automatic Linked Donations + Manual Field Progress</div>
              <div className="flex flex-wrap justify-between gap-2">
                <span>
                  From Linked Contributions: <strong>{formatMoney(progressCampaign.linkedRaisedAmount ?? 0, progressCampaign.currency)}</strong> ({progressCampaign.linkedGiftsCount ?? 0} gifts)
                </span>
                <span>
                  Combined Total:{' '}
                  <strong className="text-teal-800">
                    {formatMoney(
                      (progressCampaign.linkedRaisedAmount ?? 0) + (Number(pManualRaised) || 0),
                      progressCampaign.currency,
                    )}{' '}
                    ({(progressCampaign.linkedGiftsCount ?? 0) + (Number(pManualGifts) || 0)} gifts)
                  </strong>
                </span>
              </div>
              {progressCampaign.linkedMaterialSummary && (
                <div className="text-[11px] text-slate-600">
                  Linked Material Donations: <strong>{progressCampaign.linkedMaterialSummary}</strong>
                </div>
              )}
            </div>

            {pError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{pError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="form-label">
                Offline / Manual Funds Raised ({progressCampaign.currency})
                <input
                  type="number"
                  min="0"
                  step="any"
                  className="form-input mt-1"
                  value={pManualRaised}
                  onChange={(e) => setPManualRaised(e.target.value)}
                />
              </label>
              <label className="form-label">
                Offline / Manual Gifts Count
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="form-input mt-1"
                  value={pManualGifts}
                  onChange={(e) => setPManualGifts(e.target.value)}
                />
              </label>
            </div>

            <label className="form-label">
              Materials / In-Kind Items Raised (Field / Offline)
              <input
                className="form-input mt-1"
                placeholder="e.g. 150 Blankets, 45 Food Kits, 80 Winter Jackets"
                value={pMaterialsSummary}
                onChange={(e) => setPMaterialsSummary(e.target.value)}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="form-label">
                People Reached Till Now *
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  className="form-input mt-1"
                  value={pPeopleReached}
                  onChange={(e) => setPPeopleReached(e.target.value)}
                />
              </label>
              <label className="form-label">
                Target People
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="form-input mt-1"
                  value={pTargetPeople}
                  onChange={(e) => setPTargetPeople(e.target.value)}
                />
              </label>
            </div>

            <label className="form-label">
              Field Progress Update Note
              <textarea
                className="form-input mt-1"
                rows={2}
                placeholder="e.g. Reached 320 residents across 4 shelter camps this week."
                value={pProgressNotes}
                onChange={(e) => setPProgressNotes(e.target.value)}
              />
            </label>

            <CampaignMediaPicker
              attachments={pAttachments}
              coverImageUrl={pCoverUrl}
              onChangeAttachments={setPAttachments}
              onChangeCover={setPCoverUrl}
              onError={setPError}
            />

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary text-sm" onClick={() => setProgressCampaign(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary text-sm" disabled={saving}>
                <TrendingUp size={15} /> {saving ? 'Saving…' : 'Save Progress & Media'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {completingCampaign && (
        <Dialog title={`End & Complete Campaign — ${completingCampaign.name}`} onClose={() => setCompletingCampaign(null)}>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setCompleteError(null);
              const startIso = completingCampaign.startsOn ? completingCampaign.startsOn.slice(0, 10) : '';
              if (startIso && completeEndDate && completeEndDate < startIso) {
                setCompleteError('Completion Date cannot be earlier than the campaign Start Date.');
                return;
              }
              setSaving(true);
              try {
                const updated = await completeCampaign(completingCampaign.id, {
                  endsOn: completeEndDate || null,
                  completionNotes: completeNotes.trim(),
                });
                setCampaigns((cur) => cur.map((c) => (c.id === completingCampaign.id ? updated : c)));
                setCompletingCampaign(null);
                notifyModule(`Campaign "${updated.name}" completed and closed`);
              } catch (err) {
                setCompleteError(err instanceof Error ? err.message : 'Unable to complete campaign.');
              } finally {
                setSaving(false);
              }
            }}
          >
            <div className="rounded-xl bg-teal-50/70 border border-teal-200/70 p-3 text-xs space-y-1 text-slate-700">
              <div className="font-semibold text-teal-900">Final Campaign Outcome</div>
              <div className="flex justify-between">
                <span>Goal: <strong>{formatMoney(completingCampaign.goalAmount, completingCampaign.currency)}</strong></span>
                <span>Raised: <strong className="text-teal-800">{formatMoney(completingCampaign.raisedAmount ?? 0, completingCampaign.currency)} ({completingCampaign.donationsCount ?? 0} gifts)</strong></span>
              </div>
              {completingCampaign.startsOn && (
                <div className="text-[11px] text-slate-500">Started On: {formatDateShort(completingCampaign.startsOn)}</div>
              )}
            </div>

            {completeError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{completeError}</span>
              </div>
            )}

            <label className="form-label">
              Completion / End Date
              <input
                required
                type="date"
                min={completingCampaign.startsOn ? completingCampaign.startsOn.slice(0, 10) : undefined}
                className="form-input mt-1"
                value={completeEndDate}
                onChange={(e) => setCompleteEndDate(e.target.value)}
              />
            </label>

            <label className="form-label">
              Closure &amp; Impact Summary Note (Optional)
              <textarea
                className="form-input mt-1"
                rows={3}
                placeholder="e.g. Target achieved; distributed 500 relief kits and shared impact report with donors."
                value={completeNotes}
                onChange={(e) => setCompleteNotes(e.target.value)}
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary text-sm" onClick={() => setCompletingCampaign(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary text-sm" disabled={saving}>
                <CheckCircle2 size={15} /> {saving ? 'Completing…' : 'Confirm & End Campaign'}
              </button>
            </div>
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
