import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import usePersistentState from '../../hooks/usePersistentState';
import { apiList, apiRequest } from '../../services/apiClient';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import { BAR_RADIUS, ChartGradients, gradientUrl } from '../../lib/chartTheme';
import {
  CalendarDays, Cake, CheckCircle2, CircleDollarSign, FileText,
  Gift, HeartHandshake, MessageSquare, Sparkles, Target, TrendingUp,
  UserRoundCheck, Users, BriefcaseBusiness, ArrowRight, Eye,
  BellRing, Download, Search, ClipboardList, TimerReset, ShieldCheck,
  Wand2, Send, Building2, BarChart3, Plus, X, Mail, Phone, Edit, Trash2, Check,
  Copy, FileEdit,
} from 'lucide-react';
import {
  activityLog,
  birthdayProfiles,
  birthdayTasks,
  campaignData,
  causeData,
  cityDistribution,
  communicationTimeline,
  contributionData,
  departmentMetrics,
  deptWorkspaces,
  donorPipeline,
  donorProfiles,
  donorSegments,
  greetingTemplates,
  initialDepartmentTasks,
  initialOccasionsList,
  monthlyTrend,
  revenueByCategory,
  rolePermissions,
  type BirthdayProfileItem,
  type BirthdayTaskItem,
  type CampaignItem,
  type CommunicationLogItem,
  type ContributionItem,
  type DepartmentWorkspaceTask,
  type DonorProfileItem,
  type GreetingTemplateItem,
  type OccasionItem,
  type OccasionTriggerRecord,
  type PipelineLaneItem,
} from './sharedData';

export function notifyModule(message: string) {
  window.dispatchEvent(new CustomEvent('ngo:notify', { detail: message }));
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function parseCsvRow(line: string) {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && line[index + 1] === '"' && quoted) {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += character;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4" onClick={onClose}>
      <section className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-bold text-slate-800">{title}</h2>
          <button className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close dialog" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function StatCard({ icon, label, value, sub, tone = 'teal' }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  tone?: 'teal' | 'blue' | 'green' | 'amber' | 'purple';
}) {
  const toneMap = {
    teal: { bg: '#E6F7F9', color: '#0F766E' },
    blue: { bg: '#E0F2FE', color: '#0369A1' },
    green: { bg: '#DCFCE7', color: '#15803D' },
    amber: { bg: '#FEF3C7', color: '#B45309' },
    purple: { bg: '#F3E8FF', color: '#7C3AED' },
  };
  const theme = toneMap[tone];

  return (
    <div className="stat-card flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <div className="p-2.5 rounded-xl" style={{ background: theme.bg, color: theme.color }}>
          {icon}
        </div>
        <div className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-1 rounded-full">{sub}</div>
      </div>
      <div>
        <div className="text-2xl font-extrabold text-slate-800" style={{ fontFamily: 'Nunito, sans-serif' }}>{value}</div>
        <div className="text-xs text-slate-500 mt-0.5">{label}</div>
      </div>
    </div>
  );
}

function StatusBadge({ label, tone = 'teal' }: { label: string; tone?: 'teal' | 'blue' | 'amber' | 'green' | 'red' | 'gray' | 'purple' }) {
  const toneMap = {
    teal: 'badge badge-teal',
    blue: 'badge badge-blue',
    amber: 'badge badge-yellow',
    green: 'badge badge-green',
    red: 'badge badge-red',
    gray: 'badge badge-gray',
    purple: 'badge badge-purple',
  };
  return <span className={toneMap[tone] ?? 'badge badge-teal'}>{label}</span>;
}

function SectionHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="card-header">
      <div>
        <div className="card-title">{title}</div>
        {subtitle && <div className="text-[11px] text-slate-400 mt-1">{subtitle}</div>}
      </div>
      {actions}
    </div>
  );
}

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

function parseNextOccasionDate(rawDate: string): { nextDate: Date; daysUntil: number; formattedDate: string } | null {
  const cleaned = (rawDate || '').trim();
  if (!cleaned) return null;

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let month: number | null = null;
  let day: number | null = null;
  let explicitFutureDate: Date | null = null;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(cleaned);
  if (isoMatch) {
    const yr = Number(isoMatch[1]);
    month = Number(isoMatch[2]) - 1;
    day = Number(isoMatch[3]);
    const exact = new Date(yr, month, day);
    if (!Number.isNaN(exact.getTime()) && exact >= todayMidnight) {
      explicitFutureDate = exact;
    }
  } else {
    const textMatch = /^(\d{1,2})\s+([A-Za-z]+)(?:\s+\d{4})?$/.exec(cleaned);
    if (textMatch) {
      day = Number(textMatch[1]);
      month = MONTH_INDEX_MAP[textMatch[2].toLowerCase()] ?? null;
    }
  }

  if (month === null || day === null || month < 0 || month > 11 || day < 1 || day > 31) {
    return null;
  }

  let candidate = explicitFutureDate ?? new Date(todayMidnight.getFullYear(), month, day);
  if (candidate < todayMidnight) {
    candidate = new Date(todayMidnight.getFullYear() + 1, month, day);
  }
  const daysUntil = Math.round((candidate.getTime() - todayMidnight.getTime()) / 86400000);
  const formattedDate = candidate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return { nextDate: candidate, daysUntil, formattedDate };
}

function getTriggerStage(
  occ: OccasionItem,
  daysUntil: number,
  rules: { enable7Day?: boolean; enable3Day?: boolean } = { enable7Day: true, enable3Day: true },
): '7-day' | '3-day' | 'today' | null {
  if (daysUntil === 0) return 'today';
  if (daysUntil >= 1 && daysUntil <= 3 && rules.enable3Day !== false && occ.trigger3Days !== false) return '3-day';
  if (daysUntil >= 4 && daysUntil <= 7 && rules.enable7Day !== false && occ.trigger7Days !== false) return '7-day';
  return null;
}

function renderDraftWishText(
  templateText: string,
  personName: string,
  occasionType: string,
  occasionDate: string,
  city = 'our community',
): string {
  return (templateText || '')
    .replace(/\{name\}/g, personName || 'Valued Supporter')
    .replace(/\{occasion\}/g, occasionType || 'Special Occasion')
    .replace(/\{date\}/g, occasionDate || '')
    .replace(/\{city\}/g, city || 'our community');
}

function normalizeTemplates(items: Partial<GreetingTemplateItem>[]): GreetingTemplateItem[] {
  return (items.length ? items : greetingTemplates).map((t, idx) => ({
    id: t.id || `tpl-${idx}`,
    name: t.name || 'Draft Greeting Template',
    category: t.category || 'Birthday',
    status: t.status === 'Ready' ? 'Ready' : 'Draft',
    subject: t.subject || `[Draft] Warm ${t.category || 'Occasion'} Wishes from Hope Foundation`,
    template: t.template || greetingTemplates[0].template,
  }));
}

function useSyncedOccasionTriggers(
  occasions: OccasionItem[],
  templates: GreetingTemplateItem[],
  profiles: BirthdayProfileItem[],
  rules: { enable7Day?: boolean; enable3Day?: boolean } = { enable7Day: true, enable3Day: true },
) {
  const [triggers, setTriggers] = usePersistentState<OccasionTriggerRecord[]>('birthday-project.triggers.v1', []);

  useEffect(() => {
    const normalizedTpls = normalizeTemplates(templates);
    const defaultTpl = normalizedTpls[0] ?? greetingTemplates[0];
    setTriggers((current) => {
      let changed = false;
      const next = [...current];
      const newlyTriggeredMessages: string[] = [];

      for (const occ of occasions) {
        const parsed = parseNextOccasionDate(occ.date);
        if (!parsed) continue;
        const stage = getTriggerStage(occ, parsed.daysUntil, rules);
        if (!stage) continue;

        const yearKey = parsed.nextDate.getFullYear();
        const trigId = `${occ.id}-${yearKey}-${stage}`;
        const existingIdx = next.findIndex((t) => t.id === trigId);
        const personName = occ.donorName || occ.title;
        const matchedProfile = profiles.find((p) => p.name.toLowerCase() === personName.toLowerCase());
        const occType = occ.occasionType || 'Birthday';
        const matchedTpl =
          normalizedTpls.find((t) => t.category.toLowerCase() === occType.toLowerCase()) ?? defaultTpl;
        const message =
          stage === 'today'
            ? `Today is ${personName}'s ${occType} (${parsed.formattedDate}) — you have to wish them today!`
            : stage === '3-day'
              ? `3-Day Reminder Trigger: Only ${parsed.daysUntil} day(s) left — you have to wish ${personName} on ${parsed.formattedDate}.`
              : `7-Day Reminder Trigger: ${parsed.daysUntil} days left — prepare and review draft wish for ${personName} (${parsed.formattedDate}).`;

        if (existingIdx === -1) {
          changed = true;
          const draftWish = renderDraftWishText(
            matchedTpl.template,
            personName,
            occType,
            parsed.formattedDate,
            matchedProfile?.city || 'our community',
          );
          next.unshift({
            id: trigId,
            occasionId: occ.id,
            personName,
            occasionTitle: occ.title,
            occasionType: occType,
            occasionDate: parsed.formattedDate,
            daysLeft: parsed.daysUntil,
            stage,
            message,
            draftWish,
            draftStatus: 'Draft',
            triggeredAt: new Date().toISOString(),
          });
          newlyTriggeredMessages.push(message);
        } else if (next[existingIdx].daysLeft !== parsed.daysUntil || next[existingIdx].message !== message) {
          changed = true;
          next[existingIdx] = {
            ...next[existingIdx],
            daysLeft: parsed.daysUntil,
            occasionDate: parsed.formattedDate,
            message,
          };
        }
      }

      if (newlyTriggeredMessages.length > 0) {
        setTimeout(() => {
          notifyModule(newlyTriggeredMessages[0]);
        }, 150);
      }
      return changed ? next : current;
    });
  }, [occasions, templates, profiles, rules.enable7Day, rules.enable3Day, setTriggers]);

  return [triggers, setTriggers] as const;
}

interface DonorDirectoryLite {
  id: string;
  displayName: string;
  email?: string;
  phone?: string;
  whatsappOptIn?: boolean;
  city?: string;
}

interface BirthdayWishLogItem {
  id: string;
  donorId?: string | null;
  occasionId?: string;
  triggerId?: string;
  recipientName: string;
  recipientEmail?: string;
  recipientPhone?: string;
  occasionType: string;
  occasionDate: string;
  channel: 'Email' | 'WhatsApp';
  subject?: string;
  messageBody: string;
  providerMessageId?: string;
  status: 'Sent' | 'Failed' | 'Skipped';
  errorMessage?: string;
  sentAt?: string | null;
  createdAt?: string | null;
}

interface SendWishChannelOutcome {
  status: 'Sent' | 'Failed' | 'Skipped';
  detail: string;
  providerMessageId?: string;
}

interface SendWishApiResponse {
  email?: SendWishChannelOutcome | null;
  whatsapp?: SendWishChannelOutcome | null;
  anySent: boolean;
  logs: BirthdayWishLogItem[];
}

interface SendWishDraftTarget {
  donorId?: string | null;
  occasionId?: string;
  triggerId?: string;
  recipientName: string;
  occasionType: string;
  occasionDate: string;
  subject: string;
  message: string;
  city?: string;
}

function buildCleanWishSubject(
  rawSubject: string,
  personName: string,
  occasionType: string,
  dateStr: string,
  city = 'Bengaluru',
): string {
  const cleaned = (rawSubject || 'Warm {occasion} Wishes from Hope Foundation!')
    .replace(/^\[Draft\]\s*/i, '')
    .trim();
  return renderDraftWishText(cleaned, personName, occasionType, dateStr, city);
}

function useDonorDirectory() {
  const [donors, setDonors] = useState<DonorDirectoryLite[]>([]);
  useEffect(() => {
    let active = true;
    apiList<DonorDirectoryLite>('donors', { limit: 200 })
      .then((res) => {
        if (active && Array.isArray(res?.items)) {
          setDonors(res.items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return donors;
}

function SendBirthdayWishDialog({
  target,
  donors,
  profiles,
  onClose,
  onSuccess,
}: {
  target: SendWishDraftTarget;
  donors: DonorDirectoryLite[];
  profiles: BirthdayProfileItem[];
  onClose: () => void;
  onSuccess: (res: SendWishApiResponse) => void;
}) {
  const matchedDonor = useMemo(() => {
    if (target.donorId) {
      const byId = donors.find((d) => d.id === target.donorId);
      if (byId) return byId;
    }
    const needle = target.recipientName.trim().toLowerCase();
    if (!needle) return undefined;
    return (
      donors.find((d) => d.displayName.trim().toLowerCase() === needle) ??
      donors.find((d) => d.displayName.trim().toLowerCase().includes(needle) || needle.includes(d.displayName.trim().toLowerCase()))
    );
  }, [donors, target.donorId, target.recipientName]);

  const matchedProfile = useMemo(() => {
    const needle = target.recipientName.trim().toLowerCase();
    return profiles.find((p) => p.name.trim().toLowerCase() === needle);
  }, [profiles, target.recipientName]);

  const [selectedDonorId, setSelectedDonorId] = useState<string>(matchedDonor?.id ?? '');
  const [recipientName, setRecipientName] = useState<string>(matchedDonor?.displayName ?? target.recipientName);
  const [recipientEmail, setRecipientEmail] = useState<string>(matchedDonor?.email ?? '');
  const [recipientPhone, setRecipientPhone] = useState<string>(matchedDonor?.phone ?? matchedProfile?.phone ?? '');
  const [whatsappOptIn, setWhatsappOptIn] = useState<boolean>(matchedDonor?.whatsappOptIn ?? true);
  const [sendEmail, setSendEmail] = useState<boolean>(true);
  const [sendWhatsApp, setSendWhatsApp] = useState<boolean>(true);
  const [subject, setSubject] = useState<string>(
    buildCleanWishSubject(target.subject, target.recipientName, target.occasionType, target.occasionDate, target.city || 'Bengaluru'),
  );
  const [message, setMessage] = useState<string>(target.message);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<SendWishApiResponse | null>(null);

  useEffect(() => {
    if (matchedDonor && !selectedDonorId && !recipientEmail && !recipientPhone) {
      setSelectedDonorId(matchedDonor.id);
      setRecipientName(matchedDonor.displayName);
      setRecipientEmail(matchedDonor.email ?? '');
      setRecipientPhone(matchedDonor.phone ?? '');
      setWhatsappOptIn(matchedDonor.whatsappOptIn ?? true);
    }
  }, [matchedDonor, selectedDonorId, recipientEmail, recipientPhone]);

  const handleSelectDonor = (donorId: string) => {
    setSelectedDonorId(donorId);
    const chosen = donors.find((d) => d.id === donorId);
    if (chosen) {
      setRecipientName(chosen.displayName);
      setRecipientEmail(chosen.email ?? '');
      setRecipientPhone(chosen.phone ?? '');
      setWhatsappOptIn(chosen.whatsappOptIn ?? true);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const channels: ('email' | 'whatsapp')[] = [];
    if (sendEmail) channels.push('email');
    if (sendWhatsApp) channels.push('whatsapp');
    if (channels.length === 0) {
      setSubmitError('Select at least one delivery channel (Email or WhatsApp).');
      return;
    }
    if (sendEmail && !recipientEmail.trim() && !selectedDonorId) {
      setSubmitError('Enter a recipient email address or link a donor record with an email.');
      return;
    }
    if (sendWhatsApp && !recipientPhone.trim() && !selectedDonorId) {
      setSubmitError('Enter a recipient WhatsApp/phone number or link a donor record.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<SendWishApiResponse>('/birthday-project/send-wish', {
        method: 'POST',
        body: JSON.stringify({
          donorId: selectedDonorId || null,
          occasionId: target.occasionId ?? '',
          triggerId: target.triggerId ?? '',
          recipientName: recipientName.trim() || target.recipientName,
          recipientEmail: recipientEmail.trim(),
          recipientPhone: recipientPhone.trim(),
          occasionType: target.occasionType,
          occasionDate: target.occasionDate,
          subject: subject.trim() || `Warm ${target.occasionType} Wishes from Hope Foundation!`,
          message: message.trim(),
          channels,
          whatsappOptIn,
        }),
      });
      setResult(res);
      onSuccess(res);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to send occasion wish.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog title={`Send ${target.occasionType} Wish — ${target.recipientName}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={handleSend}>
        <div className="rounded-lg bg-teal-50/70 border border-teal-200 px-3 py-2 text-xs text-teal-900">
          Occasion: <strong>{target.occasionType}</strong> · Date: <strong>{target.occasionDate}</strong>
        </div>

        <label className="form-label">
          Link Registered Donor (Optional — auto-fills Email &amp; WhatsApp)
          <select
            className="form-input mt-1 text-sm"
            value={selectedDonorId}
            onChange={(e) => handleSelectDonor(e.target.value)}
          >
            <option value="">-- Enter manually or match by name --</option>
            {donors.map((donor) => (
              <option key={donor.id} value={donor.id}>
                {donor.displayName} {donor.email ? `· ${donor.email}` : ''} {donor.phone ? `· ${donor.phone}` : ''}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="form-label">
            Recipient Name
            <input
              required
              className="form-input mt-1 text-sm"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
            />
          </label>
          <label className="form-label">
            Recipient Email
            <input
              type="email"
              className="form-input mt-1 text-sm"
              placeholder="donor@example.com"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <label className="form-label">
            WhatsApp / Phone Number
            <input
              className="form-input mt-1 text-sm"
              placeholder="e.g. +919876543210"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="rounded text-teal-600"
            />
            <span>WhatsApp Opt-In Consent Verified</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-4 rounded-lg bg-slate-50 p-2.5 text-xs font-medium text-slate-700">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="rounded text-teal-600"
            />
            <Mail size={13} className="text-blue-600" /> Send via Email
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={sendWhatsApp}
              onChange={(e) => setSendWhatsApp(e.target.checked)}
              className="rounded text-teal-600"
            />
            <MessageSquare size={13} className="text-emerald-600" /> Send via WhatsApp
          </label>
        </div>

        {sendEmail && (
          <label className="form-label">
            Email Subject
            <input
              className="form-input mt-1 text-sm"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </label>
        )}

        <label className="form-label">
          Personalised Wish Message
          <textarea
            required
            className="form-input mt-1 min-h-[120px] text-sm"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>

        {submitError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {submitError}
          </div>
        )}

        {result && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="font-bold text-slate-700">Delivery Outcome</div>
            {result.email && (
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-slate-700">Email:</span>
                <div className="text-right">
                  <StatusBadge
                    label={result.email.status}
                    tone={result.email.status === 'Sent' ? 'green' : result.email.status === 'Skipped' ? 'amber' : 'red'}
                  />
                  {result.email.detail && <div className="text-[11px] text-slate-500 mt-0.5">{result.email.detail}</div>}
                </div>
              </div>
            )}
            {result.whatsapp && (
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-slate-700">WhatsApp:</span>
                <div className="text-right">
                  <StatusBadge
                    label={result.whatsapp.status}
                    tone={result.whatsapp.status === 'Sent' ? 'green' : result.whatsapp.status === 'Skipped' ? 'amber' : 'red'}
                  />
                  {result.whatsapp.detail && <div className="text-[11px] text-slate-500 mt-0.5">{result.whatsapp.detail}</div>}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Close
          </button>
          <button type="submit" disabled={submitting} className="btn-primary text-xs">
            <Send size={13} /> {submitting ? 'Sending Wish...' : 'Send Wish Now'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   1. BIRTHDAY PROJECT DASHBOARD
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectDashboard() {
  const navigate = useNavigate();
  const [profiles] = usePersistentState<BirthdayProfileItem[]>('birthday-project.profiles', birthdayProfiles);
  const [occasions] = usePersistentState<OccasionItem[]>('birthday-project.occasions.v2', initialOccasionsList);
  const [rawTemplates] = usePersistentState<GreetingTemplateItem[]>('birthday-project.templates', greetingTemplates);
  const templates = useMemo(() => normalizeTemplates(rawTemplates), [rawTemplates]);
  const [triggers, setTriggers] = useSyncedOccasionTriggers(occasions, templates, profiles);
  const donors = useDonorDirectory();
  const [sendWishTarget, setSendWishTarget] = useState<SendWishDraftTarget | null>(null);
  const [tasks] = usePersistentState<BirthdayTaskItem[]>('birthday-project.tasks', birthdayTasks);
  const [contributions] = usePersistentState<ContributionItem[]>('donor-management.contributions', [
    { donor: 'Asha Nair', category: 'Online Donations', amount: 25000, date: '09 Oct 2026', group: 'Public & Small' },
    { donor: 'Sparsh Foods Pvt Ltd', category: 'CSR Funds', amount: 450000, date: '04 Oct 2026', group: 'Corporate & Large' },
    { donor: 'Nitin Mehta', category: 'Crowdfunding', amount: 12500, date: '01 Oct 2026', group: 'Public & Small' },
  ]);

  const totalRaised = useMemo(() => contributions.reduce((sum, item) => sum + item.amount, 0), [contributions]);
  const pendingTasks = useMemo(() => tasks.filter((t) => t.status !== 'Completed').length, [tasks]);
  const activeTriggers = useMemo(() => triggers.filter((t) => t.draftStatus === 'Draft'), [triggers]);

  const quickActions = [
    { label: 'Edit draft greeting templates', path: '/birthday-project/occasions' },
    { label: 'View 7-day & 3-day wish triggers', path: '/birthday-project/occasions' },
    { label: 'Start guided donor outreach', path: '/birthday-project/action-workspace' },
    { label: 'Review engagement task board', path: '/birthday-project/engagement' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="page-title">Birthday Project Dashboard</h1>
          <p className="page-subtitle">Personalised donor outreach, occasion tracking, celebration milestones, and team performance</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary text-sm" onClick={() => navigate('/birthday-project/occasions')}><CalendarDays size={15} /> Occasions &amp; Drafts</button>
          <button className="btn-primary text-sm" onClick={() => navigate('/birthday-project/action-workspace')}><Sparkles size={15} /> Start Action</button>
        </div>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard icon={<HeartHandshake size={18} />} label="Celebration contacts" value={String(profiles.length)} sub="Active in outreach" tone="teal" />
        <StatCard icon={<BellRing size={18} />} label="Active wish triggers" value={String(activeTriggers.length)} sub="7-day &amp; 3-day alerts" tone="amber" />
        <StatCard icon={<ClipboardList size={18} />} label="Active tasks" value={String(tasks.length)} sub={`${pendingTasks} pending`} tone="blue" />
        <StatCard icon={<CircleDollarSign size={18} />} label="Celebration gifts & pledges" value={`₹${(totalRaised / 100000).toFixed(1)}L`} sub="Recorded to date" tone="green" />
      </div>

      {activeTriggers.length > 0 && (
        <div className="card border-amber-200/80">
          <SectionHeader
            title={`Upcoming Wish Triggers (${activeTriggers.length})`}
            subtitle="Automatic reminders generated 7 days and 3 days before each occasion with ready Draft wishes"
            actions={<button className="btn-secondary text-xs" onClick={() => navigate('/birthday-project/occasions')}>Open Drafts &amp; Calendar <ArrowRight size={13} /></button>}
          />
          <div className="card-body grid grid-cols-1 lg:grid-cols-2 gap-3">
            {activeTriggers.slice(0, 4).map((trig) => (
              <div key={trig.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={trig.stage === 'today' ? 'Today' : trig.stage === '3-day' ? '3-Day Trigger' : '7-Day Trigger'}
                      tone={trig.stage === '3-day' || trig.stage === 'today' ? 'red' : 'amber'}
                    />
                    <StatusBadge label="Draft Wish" tone="blue" />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">{trig.occasionDate}</span>
                </div>
                <div className="text-sm font-bold text-slate-800">{trig.message}</div>
                <div className="rounded-lg bg-white border border-slate-200/80 p-2.5 text-xs text-slate-600 whitespace-pre-line line-clamp-3">
                  {trig.draftWish}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="btn-secondary !py-1 text-xs"
                    onClick={() => {
                      void navigator.clipboard?.writeText(trig.draftWish);
                      notifyModule(`Copied draft wish for ${trig.personName}`);
                    }}
                  >
                    <Copy size={12} /> Copy Draft
                  </button>
                  <button
                    type="button"
                    className="btn-primary !py-1 text-xs"
                    onClick={() =>
                      setSendWishTarget({
                        occasionId: trig.occasionId,
                        triggerId: trig.id,
                        recipientName: trig.personName,
                        occasionType: trig.occasionType,
                        occasionDate: trig.occasionDate,
                        subject: `Warm {occasion} Wishes for {name}!`,
                        message: trig.draftWish,
                      })
                    }
                  >
                    <Send size={12} /> Send Email / WA
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !py-1 text-xs"
                    onClick={() => {
                      setTriggers((cur) => cur.map((item) => item.id === trig.id ? { ...item, draftStatus: 'Wished' } : item));
                      notifyModule(`Marked ${trig.personName} as wished`);
                    }}
                  >
                    <Check size={12} /> Mark Wished
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {sendWishTarget && (
        <SendBirthdayWishDialog
          target={sendWishTarget}
          donors={donors}
          profiles={profiles}
          onClose={() => setSendWishTarget(null)}
          onSuccess={(res) => {
            if (res.anySent && sendWishTarget.triggerId) {
              setTriggers((cur) =>
                cur.map((item) => (item.id === sendWishTarget.triggerId ? { ...item, draftStatus: 'Wished' } : item)),
              );
              notifyModule(`Sent occasion wish to ${sendWishTarget.recipientName}`);
            }
          }}
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="card xl:col-span-2">
          <SectionHeader title="Expected vs Actual Celebration Giving" subtitle="Reviewed across key months" actions={<StatusBadge label="Live Synchronised" tone="green" />} />
          <div className="card-body">
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={contributionData}>
                <defs>
                  <linearGradient id="birthdayTrend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1AACB8" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#1AACB8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(value) => `₹${Math.round(value / 1000)}k`} />
                <Tooltip formatter={(value) => [`₹${(Number(value ?? 0) / 1000).toFixed(0)}k`, 'Donation']} contentStyle={{ borderRadius: 12 }} />
                <Area type="monotone" dataKey="amount" stroke="#1AACB8" strokeWidth={3} fill="url(#birthdayTrend)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <SectionHeader title="Outreach staff quality" subtitle="Completion & response index" />
          <div className="card-body space-y-4">
            {[
              { name: 'Priya Sharma', score: 94, role: 'Field Officer' },
              { name: 'Nisha Pillai', score: 88, role: 'Donor Relations' },
              { name: 'Vivek Joshi', score: 84, role: 'CSR Liaison' },
              { name: 'Ritu Sen', score: 79, role: 'Volunteer Coordinator' },
            ].map((staff) => (
              <div key={staff.name}>
                <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">{staff.name} <span className="text-slate-400 font-normal">({staff.role})</span></span>
                  <span className="font-bold text-teal-700">{staff.score}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200">
                  <div className="h-2 rounded-full bg-teal-500" style={{ width: `${staff.score}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="card xl:col-span-2">
          <SectionHeader title="Immediate occasions schedule" subtitle="Upcoming celebrations needing outreach" actions={<button className="btn-secondary text-sm" onClick={() => navigate('/birthday-project/occasions')}><Target size={15} /> View all</button>} />
          <div className="card-body space-y-3">
            {occasions.slice(0, 4).map((occ) => (
              <div key={occ.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 hover:bg-slate-50">
                <div>
                  <div className="font-semibold text-slate-800">{occ.title}</div>
                  <div className="text-xs text-slate-500">{occ.donorName} • Due: {occ.date} • {occ.notes}</div>
                </div>
                <div className="text-right flex items-center gap-3">
                  <StatusBadge label={occ.tag} tone={occ.tag === 'Priority' ? 'amber' : occ.tag === 'Corporate' ? 'blue' : 'teal'} />
                  <button className="btn-secondary text-xs !py-1" onClick={() => {
                    notifyModule(`Opening action for ${occ.donorName}`);
                    navigate('/birthday-project/action-workspace');
                  }}>Engage <ArrowRight size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <SectionHeader title="Quick actions" subtitle="Jump straight into operations" />
          <div className="card-body space-y-2">
            {quickActions.map((action) => (
              <button key={action.label} onClick={() => navigate(action.path)} className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-700 hover:border-teal-300 hover:bg-teal-50">
                {action.label}
                <ArrowRight size={14} className="text-teal-600" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   2. BIRTHDAY PROJECT PROFILES
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectProfiles() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [relationship, setRelationship] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [profiles, setProfiles] = usePersistentState<BirthdayProfileItem[]>('birthday-project.profiles', birthdayProfiles);
  const [showAdd, setShowAdd] = useState(false);
  const [editingProfile, setEditingProfile] = useState<BirthdayProfileItem | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<BirthdayProfileItem | null>(null);

  const filtered = useMemo(() => {
    return profiles.filter((person) => {
      const matchQuery = `${person.name} ${person.city} ${person.interest}`.toLowerCase().includes(query.toLowerCase());
      const matchRelation = !relationship || person.relation === relationship;
      const matchStatus = !statusFilter || person.status === statusFilter;
      return matchQuery && matchRelation && matchStatus;
    });
  }, [profiles, query, relationship, statusFilter]);

  const handleExport = () => {
    const headers = ['Name', 'Relation', 'Interest', 'City', 'Status', 'Next Action', 'Birth Date', 'Email', 'Phone', 'Notes'];
    const rows = filtered.map((p) => [p.name, p.relation, p.interest, p.city, p.status, p.nextAction, p.birthDate ?? '', p.email ?? '', p.phone ?? '', p.notes ?? '']);
    downloadCsv('birthday-project-profiles.csv', [headers, ...rows]);
    notifyModule(`Exported ${filtered.length} profiles to CSV`);
  };

  const handleImport = async (file?: File) => {
    if (!file) return;
    const csv = await file.text();
    const [headerLine, ...lines] = csv.split(/\r?\n/).filter(Boolean);
    if (!headerLine) {
      notifyModule('CSV file is empty');
      return;
    }
    const headers = parseCsvRow(headerLine).map((h) => h.toLowerCase());
    const nameIdx = headers.findIndex((h) => ['name', 'full name', 'profile name'].includes(h));
    const cityIdx = headers.findIndex((h) => h === 'city');
    if (nameIdx < 0 || cityIdx < 0) {
      notifyModule('CSV needs at least "name" and "city" headers');
      return;
    }
    const imported: BirthdayProfileItem[] = lines.map(parseCsvRow).filter((r) => r[nameIdx]?.trim() && r[cityIdx]?.trim()).map((r) => {
      const relIdx = headers.findIndex((h) => ['relation', 'relationship', 'relationship type'].includes(h));
      const intIdx = headers.findIndex((h) => ['interest', 'cause', 'cause interest'].includes(h));
      return {
        id: Date.now() + Math.random(),
        name: r[nameIdx].trim(),
        city: r[cityIdx].trim(),
        relation: relIdx >= 0 && r[relIdx] ? (r[relIdx] as any) : 'Individual',
        interest: intIdx >= 0 && r[intIdx] ? r[intIdx] : 'Education and community support',
        status: 'Warm',
        nextAction: 'Initial welcome greeting',
        birthDate: '1990-10-15',
      };
    });
    setProfiles((prev) => [...prev, ...imported]);
    notifyModule(`Imported ${imported.length} new celebration profiles`);
  };

  const deleteProfile = (id: string | number) => {
    setProfiles((prev) => prev.filter((p) => p.id !== id));
    notifyModule('Profile deleted');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Profile Database</h1>
          <p className="page-subtitle">Search, maintain, and segment contacts for birthdays and special occasion greetings</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-download text-sm" onClick={handleExport}><Download size={15} /> Export CSV</button>
          <label className="btn-secondary text-sm cursor-pointer">
            <Download size={15} /> Bulk import
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void handleImport(e.target.files?.[0])} />
          </label>
          <button className="btn-primary text-sm" onClick={() => setShowAdd(true)}><UserRoundCheck size={15} /> Add profile</button>
        </div>
      </div>

      <div className="card">
        <div className="card-body">
          <div className="flex flex-col xl:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} className="form-input pl-9" placeholder="Search by name, city, or cause interest" />
            </div>
            <select value={relationship} onChange={(e) => setRelationship(e.target.value)} className="form-input !w-auto min-w-[150px]">
              <option value="">All relationships</option>
              {['Individual', 'Corporate', 'Volunteer', 'Partner', 'Advisor'].map((type) => <option key={type}>{type}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input !w-auto min-w-[140px]">
              <option value="">All statuses</option>
              {['Warm', 'Engaged', 'Conversion', 'Active', 'Retention'].map((status) => <option key={status}>{status}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title">Celebration Profiles ({filtered.length})</div>
        </div>
        <div className="card-body overflow-x-auto">
          <table className="data-table min-w-[850px] w-full">
            <thead>
              <tr>
                <th>Name</th>
                <th>Relation</th>
                <th>Cause Interests</th>
                <th>City</th>
                <th>Birth / Milestone</th>
                <th>Status</th>
                <th>Next Action</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((profile) => (
                <tr key={profile.id}>
                  <td className="font-semibold text-slate-800">
                    <button className="text-teal-700 hover:underline text-left font-bold" onClick={() => setSelectedProfile(profile)}>
                      {profile.name}
                    </button>
                  </td>
                  <td>{profile.relation}</td>
                  <td>{profile.interest}</td>
                  <td>{profile.city}</td>
                  <td>{profile.birthDate ?? '12 Oct'}</td>
                  <td><StatusBadge label={profile.status} tone={profile.status === 'Warm' ? 'green' : profile.status === 'Conversion' ? 'purple' : 'teal'} /></td>
                  <td>{profile.nextAction}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <button className="btn-secondary !py-1 text-xs" title="Action Workspace" onClick={() => {
                        localStorage.setItem('birthday-project.active-profile-id', String(profile.id));
                        navigate('/birthday-project/action-workspace');
                      }}><Sparkles size={12} /> Engage</button>
                      <button className="p-1 text-slate-400 hover:text-teal-600" title="Edit" onClick={() => setEditingProfile(profile)}><Edit size={14} /></button>
                      <button className="p-1 text-slate-400 hover:text-rose-600" title="Delete" onClick={() => deleteProfile(profile.id)}><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <div className="py-8 text-center text-sm text-slate-500">No celebration profiles found.</div>}
        </div>
      </div>

      {/* Add Profile Dialog */}
      {showAdd && (
        <Dialog title="Add Celebration Profile" onClose={() => setShowAdd(false)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const name = String(form.get('name') ?? '').trim();
            const city = String(form.get('city') ?? '').trim();
            const relation = String(form.get('relation') ?? 'Individual') as any;
            const interest = String(form.get('interest') ?? '').trim();
            const birthDate = String(form.get('birthDate') ?? '');
            const email = String(form.get('email') ?? '');
            const phone = String(form.get('phone') ?? '');
            if (!name || !city || !interest) return;
            const newP: BirthdayProfileItem = {
              id: Date.now(),
              name,
              city,
              relation,
              interest,
              birthDate: birthDate || '1990-10-15',
              email,
              phone,
              status: 'Warm',
              nextAction: 'Schedule birthday greeting',
            };
            setProfiles((cur) => [newP, ...cur]);
            setShowAdd(false);
            notifyModule(`${name} added to celebration profiles`);
          }}>
            <label className="form-label">Full Name or Organisation<input required name="name" className="form-input mt-1" placeholder="e.g. Ramesh Chandra" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Relationship<select name="relation" className="form-input mt-1">{['Individual', 'Corporate', 'Volunteer', 'Partner', 'Advisor'].map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className="form-label">City<input required name="city" className="form-input mt-1" placeholder="City" /></label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Birthday / Occasion Date<input type="date" name="birthDate" className="form-input mt-1" defaultValue="1990-10-15" /></label>
              <label className="form-label">Phone<input name="phone" className="form-input mt-1" placeholder="+91 98765 00000" /></label>
            </div>
            <label className="form-label">Email<input type="email" maxLength={254} name="email" className="form-input mt-1" placeholder="supporter@example.com" /></label>
            <label className="form-label">Cause Interests<input required name="interest" className="form-input mt-1" placeholder="e.g. Education, Child nutrition, Health" /></label>
            <button type="submit" className="btn-primary w-full justify-center mt-3"><Plus size={15} /> Save Profile</button>
          </form>
        </Dialog>
      )}

      {/* Edit Profile Dialog */}
      {editingProfile && (
        <Dialog title={`Edit: ${editingProfile.name}`} onClose={() => setEditingProfile(null)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setProfiles((cur) => cur.map((p) => p.id === editingProfile.id ? {
              ...p,
              name: String(form.get('name') ?? p.name),
              relation: String(form.get('relation') ?? p.relation) as any,
              city: String(form.get('city') ?? p.city),
              interest: String(form.get('interest') ?? p.interest),
              status: String(form.get('status') ?? p.status) as any,
              nextAction: String(form.get('nextAction') ?? p.nextAction),
            } : p));
            setEditingProfile(null);
            notifyModule('Profile updated successfully');
          }}>
            <label className="form-label">Name<input required name="name" className="form-input mt-1" defaultValue={editingProfile.name} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Relationship<select name="relation" className="form-input mt-1" defaultValue={editingProfile.relation}>{['Individual', 'Corporate', 'Volunteer', 'Partner', 'Advisor'].map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className="form-label">Status<select name="status" className="form-input mt-1" defaultValue={editingProfile.status}>{['Warm', 'Engaged', 'Conversion', 'Active', 'Retention'].map((t) => <option key={t}>{t}</option>)}</select></label>
            </div>
            <label className="form-label">City<input required name="city" className="form-input mt-1" defaultValue={editingProfile.city} /></label>
            <label className="form-label">Cause Interests<input required name="interest" className="form-input mt-1" defaultValue={editingProfile.interest} /></label>
            <label className="form-label">Next Action<input name="nextAction" className="form-input mt-1" defaultValue={editingProfile.nextAction} /></label>
            <button type="submit" className="btn-primary w-full justify-center"><Check size={15} /> Update Profile</button>
          </form>
        </Dialog>
      )}

      {/* View Detail Dialog */}
      {selectedProfile && (
        <Dialog title={selectedProfile.name} onClose={() => setSelectedProfile(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
              <span className="text-slate-500">Relationship:</span><span className="font-semibold text-slate-800">{selectedProfile.relation}</span>
              <span className="text-slate-500">City / Location:</span><span>{selectedProfile.city}</span>
              <span className="text-slate-500">Birthday / Milestone:</span><span>{selectedProfile.birthDate ?? '12 Oct'}</span>
              <span className="text-slate-500">Engagement Status:</span><StatusBadge label={selectedProfile.status} tone="green" />
              <span className="text-slate-500">Cause Interests:</span><span>{selectedProfile.interest}</span>
              <span className="text-slate-500">Next Scheduled Action:</span><span>{selectedProfile.nextAction}</span>
              <span className="text-slate-500">Phone:</span><span>{selectedProfile.phone ?? '+91 98765 00000'}</span>
              <span className="text-slate-500">Email:</span><span>{selectedProfile.email ?? 'contact@supporter.org'}</span>
            </div>
            <button className="btn-primary w-full justify-center" onClick={() => {
              localStorage.setItem('birthday-project.active-profile-id', String(selectedProfile.id));
              setSelectedProfile(null);
              navigate('/birthday-project/action-workspace');
            }}><Sparkles size={15} /> Launch Action Workspace for this profile</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   3. BIRTHDAY PROJECT OCCASIONS & CALENDAR
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectOccasions() {
  const [view, setView] = useState<'Month' | 'Week' | 'List'>('Week');
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [enable7DayRule, setEnable7DayRule] = usePersistentState<boolean>('birthday-project.rule-7d', true);
  const [enable3DayRule, setEnable3DayRule] = usePersistentState<boolean>('birthday-project.rule-3d', true);
  const [profiles] = usePersistentState<BirthdayProfileItem[]>('birthday-project.profiles', birthdayProfiles);
  const [occasions, setOccasions] = usePersistentState<OccasionItem[]>('birthday-project.occasions.v2', initialOccasionsList);
  const [rawTemplates, setRawTemplates] = usePersistentState<GreetingTemplateItem[]>('birthday-project.templates', greetingTemplates);
  const templates = useMemo(() => normalizeTemplates(rawTemplates), [rawTemplates]);
  const [triggers, setTriggers] = useSyncedOccasionTriggers(occasions, templates, profiles, {
    enable7Day: enable7DayRule,
    enable3Day: enable3DayRule,
  });

  const [selectedTemplateId, setSelectedTemplateId] = useState(templates[0]?.id ?? 'tpl-bday-ind');
  const [showAddOccasion, setShowAddOccasion] = useState(false);
  const [showNewTemplate, setShowNewTemplate] = useState(false);
  const [editingTrigger, setEditingTrigger] = useState<OccasionTriggerRecord | null>(null);
  const [editingDraftText, setEditingDraftText] = useState('');
  const donors = useDonorDirectory();
  const [sendWishTarget, setSendWishTarget] = useState<SendWishDraftTarget | null>(null);
  const [wishLogs, setWishLogs] = useState<BirthdayWishLogItem[]>([]);
  const [newOccasionDonorName, setNewOccasionDonorName] = useState('');
  const [newOccasionDonorId, setNewOccasionDonorId] = useState('');

  const loadWishLogs = () => {
    apiRequest<{ items: BirthdayWishLogItem[] }>('/birthday-project/wish-logs?limit=25')
      .then((res) => {
        if (Array.isArray(res?.items)) setWishLogs(res.items);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadWishLogs();
  }, []);

  const activeTemplate = templates.find((t) => t.id === selectedTemplateId) ?? templates[0];
  const [templateSubject, setTemplateSubject] = useState(activeTemplate?.subject ?? '');
  const [templateText, setTemplateText] = useState(activeTemplate?.template ?? '');
  const [previewOccasionId, setPreviewOccasionId] = useState(occasions[0]?.id ?? '');

  useEffect(() => {
    if (activeTemplate) {
      setTemplateSubject(activeTemplate.subject);
      setTemplateText(activeTemplate.template);
    }
  }, [selectedTemplateId, activeTemplate]);

  const enrichedOccasions = useMemo(() => {
    return occasions
      .map((item) => {
        const parsed = parseNextOccasionDate(item.date);
        const daysUntil = parsed?.daysUntil ?? null;
        const stage = parsed ? getTriggerStage(item, parsed.daysUntil, { enable7Day: enable7DayRule, enable3Day: enable3DayRule }) : null;
        return {
          ...item,
          parsedDate: parsed,
          daysUntil,
          activeStage: stage,
        };
      })
      .filter((item) => !priorityOnly || item.tag === 'Priority')
      .sort((a, b) => (a.daysUntil ?? 999) - (b.daysUntil ?? 999));
  }, [occasions, priorityOnly]);

  const previewOccasion = enrichedOccasions.find((o) => o.id === previewOccasionId) ?? enrichedOccasions[0];
  const previewPerson = previewOccasion?.donorName || previewOccasion?.title || 'Asha Nair';
  const previewProfile = profiles.find((p) => p.name.toLowerCase() === previewPerson.toLowerCase());
  const mergedDraftPreview = renderDraftWishText(
    templateText,
    previewPerson,
    previewOccasion?.occasionType || 'Birthday',
    previewOccasion?.parsedDate?.formattedDate || previewOccasion?.date || 'Upcoming Date',
    previewProfile?.city || 'Bengaluru',
  );

  const now = new Date();
  const currentMonthIndex = now.getMonth();
  const currentYear = now.getFullYear();
  const daysInMonth = new Date(currentYear, currentMonthIndex + 1, 0).getDate();
  const currentMonthLabel = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const occasionDaysThisMonth = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const occ of enrichedOccasions) {
      if (occ.parsedDate && occ.parsedDate.nextDate.getMonth() === currentMonthIndex && occ.parsedDate.nextDate.getFullYear() === currentYear) {
        const d = occ.parsedDate.nextDate.getDate();
        map.set(d, [...(map.get(d) ?? []), occ.donorName || occ.title]);
      }
    }
    return map;
  }, [enrichedOccasions, currentMonthIndex, currentYear]);

  const saveTemplateWithStatus = (status: 'Draft' | 'Ready') => {
    setRawTemplates(
      templates.map((t) =>
        t.id === activeTemplate.id
          ? { ...t, status, subject: templateSubject, template: templateText }
          : t,
      ),
    );
    notifyModule(
      status === 'Draft'
        ? `Template "${activeTemplate?.name}" saved as Draft`
        : `Template "${activeTemplate?.name}" marked Ready`,
    );
  };

  const deleteOccasion = (id: string) => {
    setOccasions((prev) => prev.filter((o) => o.id !== id));
    setTriggers((prev) => prev.filter((t) => t.occasionId !== id));
    notifyModule('Occasion reminder removed');
  };

  const activeTriggers = triggers.filter((t) => t.draftStatus === 'Draft');

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Birthday Occasions, Draft Templates &amp; Triggers</h1>
          <p className="page-subtitle">Draft greeting templates with automatic 7-day &amp; 3-day reminder triggers before every occasion</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary text-sm"
            onClick={() => {
              setOccasions(initialOccasionsList);
              setTriggers([]);
              notifyModule('Loaded upcoming sample occasions (7-day & 3-day triggers active)');
            }}
          >
            <TimerReset size={14} /> Refresh Triggers
          </button>
          <button type="button" className="btn-primary text-sm" onClick={() => setShowAddOccasion(true)}>
            <Plus size={15} /> Add Occasion
          </button>
        </div>
      </div>

      {/* Automatic Trigger Queue (7 Days Before & 3 Days Before) */}
      <div className="card border-amber-200/80">
        <SectionHeader
          title={`Wish Reminder Triggers (${activeTriggers.length} pending)`}
          subtitle="Automatically generated 7 days before and 3 days before an occasion so you remember to wish the person"
          actions={
            <div className="flex items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={enable7DayRule} onChange={(e) => setEnable7DayRule(e.target.checked)} className="rounded text-teal-600" />
                <span>7-day alert</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={enable3DayRule} onChange={(e) => setEnable3DayRule(e.target.checked)} className="rounded text-teal-600" />
                <span>3-day alert</span>
              </label>
            </div>
          }
        />
        <div className="card-body">
          {triggers.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500">
              No triggers active yet. Add an occasion within the next 7 days to generate a 7-day or 3-day reminder trigger.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {triggers.map((trig) => (
                <div
                  key={trig.id}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    trig.draftStatus === 'Wished'
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : trig.draftStatus === 'Dismissed'
                        ? 'border-slate-200 bg-slate-50 opacity-70'
                        : trig.stage === '3-day' || trig.stage === 'today'
                          ? 'border-rose-200 bg-rose-50/40'
                          : 'border-amber-200 bg-amber-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <StatusBadge
                        label={trig.stage === 'today' ? 'Today' : trig.stage === '3-day' ? '3 Days Before Trigger' : '7 Days Before Trigger'}
                        tone={trig.stage === '3-day' || trig.stage === 'today' ? 'red' : 'amber'}
                      />
                      <StatusBadge
                        label={trig.draftStatus}
                        tone={trig.draftStatus === 'Wished' ? 'green' : trig.draftStatus === 'Dismissed' ? 'gray' : 'blue'}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">{trig.occasionDate}</span>
                  </div>

                  <div className="text-sm font-bold text-slate-800">{trig.message}</div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-xs text-slate-600 whitespace-pre-line">
                    {trig.draftWish}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      className="btn-secondary !py-1 text-xs"
                      onClick={() => {
                        setEditingTrigger(trig);
                        setEditingDraftText(trig.draftWish);
                      }}
                    >
                      <FileEdit size={12} /> Edit Draft
                    </button>
                    <button
                      type="button"
                      className="btn-secondary !py-1 text-xs"
                      onClick={() => {
                        void navigator.clipboard?.writeText(trig.draftWish);
                        notifyModule(`Copied draft wish for ${trig.personName}`);
                      }}
                    >
                      <Copy size={12} /> Copy
                    </button>
                    <button
                      type="button"
                      className="btn-primary !py-1 text-xs"
                      onClick={() =>
                        setSendWishTarget({
                          occasionId: trig.occasionId,
                          triggerId: trig.id,
                          recipientName: trig.personName,
                          occasionType: trig.occasionType,
                          occasionDate: trig.occasionDate,
                          subject: activeTemplate?.subject ?? 'Warm {occasion} Wishes for {name}!',
                          message: trig.draftWish,
                        })
                      }
                    >
                      <Send size={12} /> Send Email / WA
                    </button>
                    {trig.draftStatus !== 'Wished' && (
                      <button
                        type="button"
                        className="btn-secondary !py-1 text-xs"
                        onClick={() => {
                          setTriggers((cur) => cur.map((x) => x.id === trig.id ? { ...x, draftStatus: 'Wished' } : x));
                          notifyModule(`Wished ${trig.personName} for ${trig.occasionType}!`);
                        }}
                      >
                        <Check size={12} /> Mark Wished
                      </button>
                    )}
                    {trig.draftStatus === 'Draft' && (
                      <button
                        type="button"
                        className="text-xs text-slate-500 hover:text-slate-700 px-2"
                        onClick={() =>
                          setTriggers((cur) => cur.map((x) => x.id === trig.id ? { ...x, draftStatus: 'Dismissed' } : x))
                        }
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="card">
          <SectionHeader title={`Upcoming Occasions (${enrichedOccasions.length})`} subtitle={`${view} view · sorted by closest occasion`} actions={
            <div className="flex gap-1">
              {(['Month', 'Week', 'List'] as const).map((mode) => (
                <button key={mode} onClick={() => setView(mode)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${view === mode ? 'bg-teal-100 text-teal-800' : 'text-slate-500 hover:bg-slate-100'}`}>{mode}</button>
              ))}
            </div>
          } />
          <div className="card-body">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={priorityOnly} onChange={(e) => setPriorityOnly(e.target.checked)} className="rounded text-teal-600" />
                Show Priority only
              </label>
              <span className="text-xs font-semibold text-teal-700">Auto-Triggers: 7 days &amp; 3 days before</span>
            </div>

            {view === 'Month' && (
              <div className="mb-4">
                <div className="text-xs font-bold text-slate-600 mb-2">{currentMonthLabel}</div>
                <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-500 mb-1">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="p-1">{d}</div>)}
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs">
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                    const names = occasionDaysThisMonth.get(day);
                    const isOcc = Boolean(names && names.length > 0);
                    return (
                      <div
                        key={day}
                        title={names ? names.join(', ') : ''}
                        className={`rounded-lg p-2 ${isOcc ? 'bg-teal-500 text-white font-bold shadow-sm' : 'bg-slate-50 text-slate-700'}`}
                      >
                        {day}
                        {isOcc && <div className="text-[9px] font-normal truncate">{names?.[0]}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3">
              {enrichedOccasions.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:bg-slate-50">
                  <div>
                    <div className="font-semibold text-slate-800">{item.title}</div>
                    <div className="text-xs text-slate-500">
                      {item.donorName ? `${item.donorName} · ` : ''}
                      Date: {item.parsedDate?.formattedDate ?? item.date}
                      {item.daysUntil !== null ? ` (${item.daysUntil === 0 ? 'Today!' : `in ${item.daysUntil} day${item.daysUntil === 1 ? '' : 's'}`})` : ''}
                    </div>
                    {item.notes && <div className="text-[11px] text-slate-400 mt-0.5">{item.notes}</div>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.activeStage && (
                      <StatusBadge
                        label={item.activeStage === 'today' ? 'Today' : item.activeStage === '3-day' ? '3d Trigger' : '7d Trigger'}
                        tone={item.activeStage === '3-day' || item.activeStage === 'today' ? 'red' : 'amber'}
                      />
                    )}
                    <button
                      type="button"
                      className="btn-secondary !py-1 text-[11px]"
                      onClick={() => {
                        setPreviewOccasionId(item.id);
                        notifyModule(`Loaded Draft preview for ${item.donorName || item.title}`);
                      }}
                    >
                      Draft Wish
                    </button>
                    <button
                      type="button"
                      className="btn-primary !py-1 text-[11px]"
                      onClick={() => {
                        const person = item.donorName || item.title;
                        const occasionDate = item.parsedDate?.formattedDate ?? item.date;
                        const prof = profiles.find((p) => p.name.toLowerCase() === person.toLowerCase());
                        const tpl = templates.find((t) => t.category.toLowerCase() === (item.occasionType || 'Birthday').toLowerCase()) ?? activeTemplate ?? templates[0];
                        setSendWishTarget({
                          occasionId: item.id,
                          recipientName: person,
                          occasionType: item.occasionType || 'Birthday',
                          occasionDate,
                          subject: tpl?.subject ?? 'Warm {occasion} Wishes for {name}!',
                          message: renderDraftWishText(
                            tpl?.template ?? templateText,
                            person,
                            item.occasionType || 'Birthday',
                            occasionDate,
                            prof?.city ?? 'Bengaluru',
                          ),
                          city: prof?.city ?? 'Bengaluru',
                        });
                      }}
                    >
                      <Send size={11} /> Send Wish
                    </button>
                    <button className="text-slate-400 hover:text-rose-600 p-1" onClick={() => deleteOccasion(item.id)}><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Draft Greeting Template Editor */}
        <div className="card">
          <SectionHeader
            title="Greeting Template Editor (Draft Form)"
            subtitle="All greeting templates start in Draft form — edit, preview for any person, and save Draft"
            actions={
              <div className="flex items-center gap-2">
                <StatusBadge label={activeTemplate?.status ?? 'Draft'} tone={activeTemplate?.status === 'Ready' ? 'green' : 'amber'} />
                <button type="button" className="btn-secondary !py-1 text-xs" onClick={() => setShowNewTemplate(true)}>
                  <Plus size={12} /> New Draft
                </button>
              </div>
            }
          />
          <div className="card-body space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Select Draft Template</label>
                <select className="form-input mt-1 text-sm" value={selectedTemplateId} onChange={(e) => setSelectedTemplateId(e.target.value)}>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      [{tpl.status}] {tpl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Preview For Person / Occasion</label>
                <select className="form-input mt-1 text-sm" value={previewOccasion?.id ?? ''} onChange={(e) => setPreviewOccasionId(e.target.value)}>
                  {enrichedOccasions.map((occ) => (
                    <option key={occ.id} value={occ.id}>
                      {occ.donorName || occ.title} ({occ.parsedDate?.formattedDate ?? occ.date})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600">Draft Subject</label>
              <input className="form-input mt-1 text-sm" value={templateSubject} onChange={(e) => setTemplateSubject(e.target.value)} />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-slate-600">Draft Message Content</span>
                <span className="text-[11px] text-teal-600 font-medium">Variables: &#123;name&#125;, &#123;occasion&#125;, &#123;date&#125;, &#123;city&#125;</span>
              </div>
              <textarea className="form-input min-h-[150px] text-sm leading-relaxed" value={templateText} onChange={(e) => setTemplateText(e.target.value)} />
            </div>

            <div className="rounded-xl bg-teal-50/60 border border-teal-200/60 p-3 text-xs text-teal-900 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold">Personalised Draft Preview ({previewPerson}):</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                  onClick={() => {
                    void navigator.clipboard?.writeText(mergedDraftPreview);
                    notifyModule(`Copied Draft wish for ${previewPerson}`);
                  }}
                >
                  <Copy size={11} /> Copy Draft
                </button>
              </div>
              <div className="whitespace-pre-line">{mergedDraftPreview}</div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-xs text-slate-500">Triggers: 7 days &amp; 3 days before occasion</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary text-sm" onClick={() => saveTemplateWithStatus('Draft')}>
                  <FileEdit size={14} /> Save as Draft
                </button>
                <button type="button" className="btn-secondary text-sm" onClick={() => saveTemplateWithStatus('Ready')}>
                  <Wand2 size={14} /> Mark Ready
                </button>
                <button
                  type="button"
                  className="btn-primary text-sm"
                  onClick={() =>
                    setSendWishTarget({
                      occasionId: previewOccasion?.id,
                      recipientName: previewPerson,
                      occasionType: previewOccasion?.occasionType || 'Birthday',
                      occasionDate: previewOccasion?.parsedDate?.formattedDate || previewOccasion?.date || 'Upcoming Date',
                      subject: templateSubject,
                      message: mergedDraftPreview,
                      city: previewProfile?.city || 'Bengaluru',
                    })
                  }
                >
                  <Send size={14} /> Send Email / WA
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sent Wishes Log (Email & WhatsApp) */}
      <div className="card">
        <SectionHeader
          title={`Sent Donor Occasion Wishes (${wishLogs.length})`}
          subtitle="Email & WhatsApp delivery history stored in PostgreSQL"
          actions={
            <button type="button" className="btn-secondary !py-1 text-xs" onClick={loadWishLogs}>
              Refresh Log
            </button>
          }
        />
        <div className="card-body">
          {wishLogs.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4 text-center text-xs text-slate-500">
              No occasion wishes have been sent via Email or WhatsApp yet. Click <strong>Send Email / WA</strong> on any trigger or occasion above.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Recipient</th>
                    <th className="py-2 pr-3">Occasion</th>
                    <th className="py-2 pr-3">Channel</th>
                    <th className="py-2 pr-3">Contact</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Notes / Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {wishLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2 pr-3 font-semibold text-slate-800">{log.recipientName}</td>
                      <td className="py-2 pr-3 text-slate-600">
                        {log.occasionType} · <span className="text-slate-400">{log.occasionDate}</span>
                      </td>
                      <td className="py-2 pr-3">
                        <StatusBadge label={log.channel} tone={log.channel === 'Email' ? 'blue' : 'green'} />
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {log.channel === 'Email' ? log.recipientEmail || '—' : log.recipientPhone || '—'}
                      </td>
                      <td className="py-2 pr-3">
                        <StatusBadge
                          label={log.status}
                          tone={log.status === 'Sent' ? 'green' : log.status === 'Skipped' ? 'amber' : 'red'}
                        />
                      </td>
                      <td className="py-2 text-slate-500 max-w-xs truncate" title={log.errorMessage || log.sentAt || ''}>
                        {log.errorMessage ? log.errorMessage : log.sentAt ? new Date(log.sentAt).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {sendWishTarget && (
        <SendBirthdayWishDialog
          target={sendWishTarget}
          donors={donors}
          profiles={profiles}
          onClose={() => setSendWishTarget(null)}
          onSuccess={(res) => {
            if (Array.isArray(res.logs) && res.logs.length > 0) {
              setWishLogs((cur) => [...res.logs, ...cur].slice(0, 25));
            } else {
              loadWishLogs();
            }
            if (res.anySent && sendWishTarget.triggerId) {
              setTriggers((cur) =>
                cur.map((x) => (x.id === sendWishTarget.triggerId ? { ...x, draftStatus: 'Wished' } : x)),
              );
              notifyModule(`Sent occasion wish to ${sendWishTarget.recipientName}`);
            }
          }}
        />
      )}

      {editingTrigger && (
        <Dialog title={`Edit Draft Wish for ${editingTrigger.personName}`} onClose={() => setEditingTrigger(null)}>
          <div className="space-y-3">
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
              {editingTrigger.message}
            </div>
            <label className="form-label">
              Personalised Draft Message
              <textarea
                className="form-input mt-1 min-h-[160px] text-sm"
                value={editingDraftText}
                onChange={(e) => setEditingDraftText(e.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-secondary text-sm"
                onClick={() => {
                  setTriggers((cur) =>
                    cur.map((t) => (t.id === editingTrigger.id ? { ...t, draftWish: editingDraftText, draftStatus: 'Draft' } : t)),
                  );
                  notifyModule(`Saved Draft wish for ${editingTrigger.personName}`);
                  setEditingTrigger(null);
                }}
              >
                Save Draft
              </button>
              <button
                type="button"
                className="btn-primary text-sm"
                onClick={() => {
                  setTriggers((cur) =>
                    cur.map((t) => (t.id === editingTrigger.id ? { ...t, draftWish: editingDraftText, draftStatus: 'Wished' } : t)),
                  );
                  notifyModule(`Wished ${editingTrigger.personName}!`);
                  setEditingTrigger(null);
                }}
              >
                <Check size={14} /> Save &amp; Mark Wished
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {showNewTemplate && (
        <Dialog title="Create New Draft Greeting Template" onClose={() => setShowNewTemplate(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const name = String(form.get('name') ?? '').trim();
              const category = String(form.get('category') ?? 'Birthday');
              const subject = String(form.get('subject') ?? '').trim();
              const template = String(form.get('template') ?? '').trim();
              if (!name || !template) return;
              const newTpl: GreetingTemplateItem = {
                id: `tpl-${Date.now()}`,
                name,
                category,
                status: 'Draft',
                subject: subject || `[Draft] Warm ${category} Wishes!`,
                template,
              };
              setRawTemplates([...templates, newTpl]);
              setSelectedTemplateId(newTpl.id);
              setShowNewTemplate(false);
              notifyModule(`Created new Draft template "${name}"`);
            }}
          >
            <label className="form-label">Template Name<input required name="name" className="form-input mt-1" placeholder="e.g. Donor Birthday Draft" /></label>
            <label className="form-label">Category
              <select name="category" className="form-input mt-1">
                {['Birthday', 'Anniversary', 'Foundation Day', 'Volunteer Day', 'Gratitude'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="form-label">Draft Subject<input name="subject" className="form-input mt-1" defaultValue="[Draft] Happy {occasion} from Hope Foundation!" /></label>
            <label className="form-label">Draft Body<textarea required name="template" className="form-input mt-1 min-h-[120px]" defaultValue="Dear {name},&#10;&#10;Wishing you a very Happy {occasion} on {date}! Thank you for supporting our mission.&#10;&#10;Warm regards,&#10;Hope Foundation Team" /></label>
            <button type="submit" className="btn-primary w-full justify-center"><Plus size={14} /> Save Draft Template</button>
          </form>
        </Dialog>
      )}

      {showAddOccasion && (
        <Dialog title="Add Occasion (Auto 7-Day & 3-Day Triggers)" onClose={() => { setShowAddOccasion(false); setNewOccasionDonorId(''); setNewOccasionDonorName(''); }}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const title = String(form.get('title') ?? '').trim();
            const donorName = String(form.get('donorName') ?? '').trim();
            const date = String(form.get('date') ?? '');
            const tag = String(form.get('tag') ?? 'Priority') as OccasionItem['tag'];
            const occasionType = String(form.get('occasionType') ?? 'Birthday') as OccasionItem['occasionType'];
            const trigger7Days = form.get('trigger7Days') === 'on';
            const trigger3Days = form.get('trigger3Days') === 'on';
            const notes = String(form.get('notes') ?? '');
            if (!title || !date) return;
            const newOcc: OccasionItem = {
              id: `OCC-${Date.now()}`,
              title,
              donorName,
              date,
              tag,
              occasionType,
              reminderDays: trigger3Days ? 3 : 7,
              trigger7Days,
              trigger3Days,
              notes,
            };
            setOccasions((cur) => [newOcc, ...cur]);
            setShowAddOccasion(false);
            setNewOccasionDonorId('');
            setNewOccasionDonorName('');
            notifyModule(`Occasion "${title}" saved with automatic wish triggers`);
          }}>
            {donors.length > 0 && (
              <label className="form-label">Select Registered Donor (Optional)
                <select
                  className="form-input mt-1 text-sm"
                  value={newOccasionDonorId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setNewOccasionDonorId(id);
                    const picked = donors.find((d) => d.id === id);
                    if (picked) setNewOccasionDonorName(picked.displayName);
                  }}
                >
                  <option value="">-- Enter custom person name below --</option>
                  {donors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.displayName} {d.email ? `(${d.email})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="form-label">Occasion Title<input required name="title" className="form-input mt-1" placeholder="e.g. Meera Raman Birthday" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Person / Contact Name<input required name="donorName" className="form-input mt-1" placeholder="e.g. Meera Raman" value={newOccasionDonorName} onChange={(e) => setNewOccasionDonorName(e.target.value)} /></label>
              <label className="form-label">Occasion Date<input required type="date" name="date" className="form-input mt-1" defaultValue={initialOccasionsList[1]?.date ?? ''} /></label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Occasion Type
                <select name="occasionType" className="form-input mt-1">
                  {['Birthday', 'Anniversary', 'Foundation Day', 'Volunteer Day', 'Appreciation'].map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label className="form-label">Priority / Tag
                <select name="tag" className="form-input mt-1">{['Priority', 'Campaign', 'Corporate', 'Individual'].map((t) => <option key={t}>{t}</option>)}</select>
              </label>
            </div>
            <div className="flex flex-wrap gap-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" name="trigger7Days" defaultChecked className="rounded text-teal-600" />
                <span>Trigger reminder <strong>7 days before</strong></span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" name="trigger3Days" defaultChecked className="rounded text-teal-600" />
                <span>Trigger reminder <strong>3 days before</strong></span>
              </label>
            </div>
            <label className="form-label">Notes<input name="notes" className="form-input mt-1" placeholder="e.g. Arrange personalized draft card & call" /></label>
            <button type="submit" className="btn-primary w-full justify-center"><Plus size={15} /> Save Occasion &amp; Triggers</button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   4. BIRTHDAY PROJECT ENGAGEMENT & ACTIONS
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectEngagement() {
  const navigate = useNavigate();
  const [tasks, setTasks] = usePersistentState<BirthdayTaskItem[]>('birthday-project.tasks', birthdayTasks);
  const [queued, setQueued] = useState(0);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [showAddTask, setShowAddTask] = useState(false);
  const [statusFilter, setStatusFilter] = useState('All');

  useEffect(() => {
    const markOnline = () => {
      setIsOnline(true);
      if (queued > 0) notifyModule(`Reconnected: ${queued} actions synchronised successfully`);
      setQueued(0);
    };
    const markOffline = () => setIsOnline(false);
    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    return () => {
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
    };
  }, [queued]);

  const filteredTasks = useMemo(() => {
    return statusFilter === 'All' ? tasks : tasks.filter((t) => t.status === statusFilter);
  }, [tasks, statusFilter]);

  const markTaskCompleted = (idx: number) => {
    setTasks((cur) => cur.map((t, i) => i === idx ? { ...t, status: 'Completed' } : t));
    if (isOnline) {
      notifyModule('Task marked Completed and synced with CRM');
    } else {
      setQueued((c) => c + 1);
      notifyModule('Offline: Task marked Completed and queued for auto-sync');
    }
  };

  const deleteTask = (idx: number) => {
    setTasks((cur) => cur.filter((_, i) => i !== idx));
    notifyModule('Task removed');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Birthday Engagement & Actions</h1>
          <p className="page-subtitle">Volunteer & staff task cards, outreach assignments, action workspaces, and offline field tracking</p>
        </div>
        <button className="btn-primary text-sm" onClick={() => setShowAddTask(true)}><Plus size={15} /> Add Task Card</button>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2">
          {['All', 'Pending', 'Scheduled', 'In progress', 'Completed'].map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${statusFilter === s ? 'bg-teal-600 text-white' : 'bg-white border text-slate-600 hover:bg-slate-50'}`}>{s}</button>
          ))}
        </div>
        <StatusBadge label={isOnline ? 'Online · Live Sync Active' : `Offline · ${queued} queued`} tone={isOnline ? 'green' : 'amber'} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {filteredTasks.map((task, index) => (
          <div key={`${task.title}-${index}`} className="card hover:shadow-md transition">
            <div className="card-body">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800 text-base">{task.title}</div>
                  <div className="mt-1 text-xs text-slate-500">Contact: <span className="font-semibold text-slate-700">{task.donorName ?? 'Asha Nair'}</span> • Due: {task.dueDate ?? 'Today'}</div>
                </div>
                <StatusBadge label={task.status} tone={task.status === 'Completed' ? 'green' : task.status === 'In progress' ? 'blue' : 'amber'} />
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-600 border-t pt-2.5">
                <span>Channel: <span className="font-semibold">{task.type}</span></span>
                <span>Assigned: <span className="font-semibold text-teal-700">{task.assignee}</span></span>
                <span>Priority: <span className="font-semibold">{task.priority ?? 'High'}</span></span>
              </div>
              {task.remarks && <p className="mt-2 text-xs italic text-slate-500 bg-slate-50 p-2 rounded-lg">{task.remarks}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn-primary text-xs" onClick={() => navigate('/birthday-project/action-workspace')}><MessageSquare size={13} /> Start Action</button>
                <button className="btn-secondary text-xs" onClick={() => notifyModule(`Direct composer opened for ${task.donorName ?? task.assignee}`)}><Send size={13} /> Message</button>
                {task.status !== 'Completed' && (
                  <button className="btn-secondary text-xs !border-emerald-300 hover:!bg-emerald-50 text-emerald-800" onClick={() => markTaskCompleted(index)}><CheckCircle2 size={13} /> Mark Done</button>
                )}
                <button className="text-slate-400 hover:text-rose-600 p-1.5 ml-auto" title="Delete" onClick={() => deleteTask(index)}><Trash2 size={14} /></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Field Sync Card */}
      <div className="card">
        <SectionHeader title="Field Teams Offline Queue & Sync" subtitle="Ensures outreach volunteers can log visits in low-connectivity areas" actions={
          <button className="btn-secondary text-xs" onClick={() => {
            if (queued > 0) {
              setQueued(0);
              notifyModule('Queued field actions successfully synced with the server');
            } else {
              notifyModule('All field logs are up-to-date');
            }
          }}>Force Sync Now</button>
        } />
        <div className="card-body grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Connection Mode</div>
            <div className="mt-1 font-bold text-slate-800">{isOnline ? 'Online (Realtime API)' : 'Offline (Local IndexedDB)'}</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Queued Offline Submissions</div>
            <div className="mt-1 font-bold text-teal-700">{queued} actions pending upload</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Auto-Sync Status</div>
            <div className="mt-1 font-bold text-emerald-700">Active & Watching Network</div>
          </div>
        </div>
      </div>

      {showAddTask && (
        <Dialog title="Create Outreach Task Card" onClose={() => setShowAddTask(false)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const title = String(form.get('title') ?? '').trim();
            const donorName = String(form.get('donorName') ?? '').trim();
            const type = String(form.get('type') ?? 'Call') as any;
            const assignee = String(form.get('assignee') ?? 'Priya');
            const priority = String(form.get('priority') ?? 'High') as any;
            const dueDate = String(form.get('dueDate') ?? 'Tomorrow');
            const remarks = String(form.get('remarks') ?? '');
            if (!title) return;
            const newTask: BirthdayTaskItem = {
              id: `BT-${Date.now()}`,
              title,
              donorName,
              type,
              assignee,
              status: 'Pending',
              priority,
              dueDate,
              remarks,
            };
            setTasks((cur) => [newTask, ...cur]);
            setShowAddTask(false);
            notifyModule(`Task card "${title}" created`);
          }}>
            <label className="form-label">Task Title<input required name="title" className="form-input mt-1" placeholder="e.g. Birthday gift package hand delivery" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Donor Name<input required name="donorName" className="form-input mt-1" placeholder="e.g. Rajesh Kumar" /></label>
              <label className="form-label">Channel<select name="type" className="form-input mt-1">{['Call', 'Gift', 'Visit', 'Email', 'WhatsApp'].map((t) => <option key={t}>{t}</option>)}</select></label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Assignee<select name="assignee" className="form-input mt-1">{['Priya', 'Vivek', 'Nisha', 'Ritu', 'Arun', 'Field Team'].map((a) => <option key={a}>{a}</option>)}</select></label>
              <label className="form-label">Priority<select name="priority" className="form-input mt-1"><option>High</option><option>Medium</option><option>Low</option></select></label>
            </div>
            <label className="form-label">Due Date<input name="dueDate" className="form-input mt-1" placeholder="e.g. 24 Oct 2026" /></label>
            <label className="form-label">Instructions / Remarks<textarea name="remarks" className="form-input mt-1" placeholder="Add specific donor preference or gift notes" /></label>
            <button type="submit" className="btn-primary w-full justify-center"><Plus size={15} /> Save Task Card</button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   5. BIRTHDAY PROJECT OUTCOMES & CONVERSION
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectOutcomes() {
  const [pledges, setPledges] = usePersistentState('birthday-project.pledges', [
    { donor: 'Asha Nair', occasion: 'Birthday 2026', pledged: 25000, cause: 'Education Access', status: 'Converted' },
    { donor: 'Lakshmi & Co.', occasion: 'Foundation Day', pledged: 150000, cause: 'Healthcare', status: 'Confirmed' },
    { donor: 'Rajesh Kumar', occasion: 'Birthday 2026', pledged: 10000, cause: 'Nutrition', status: 'Verbal' },
  ]);
  const [showAddPledge, setShowAddPledge] = useState(false);

  const funnel = [
    { name: 'Identified', value: 120 },
    { name: 'Connected', value: 88 },
    { name: 'Interested', value: 58 },
    { name: 'Pledged', value: 36 },
    { name: 'Converted', value: 24 },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Birthday Outcomes & Conversion</h1>
          <p className="page-subtitle">Tracking celebration touchpoint conversions, donor response, pledged funds, and impact reports</p>
        </div>
        <button className="btn-primary text-sm" onClick={() => setShowAddPledge(true)}><Plus size={15} /> Record Pledge</button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="card">
          <SectionHeader title="Celebration Conversion Funnel" subtitle="From identification to active contribution" />
          <div className="card-body">
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={funnel}>
                <ChartGradients keys={['cyan']} />
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="value" fill={gradientUrl('cyan')} radius={BAR_RADIUS} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <SectionHeader title="Celebration Revenue Streams" subtitle="Distribution across funding channels" />
          <div className="card-body">
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie data={revenueByCategory} dataKey="value" innerRadius={48} outerRadius={85} paddingAngle={5} cornerRadius={6}>
                  {revenueByCategory.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="card">
        <SectionHeader title="Active Celebration Pledges & Conversions" subtitle="Log of recent pledges committed during occasion outreach" />
        <div className="card-body overflow-x-auto">
          <table className="data-table min-w-[700px] w-full">
            <thead>
              <tr>
                <th>Donor</th>
                <th>Occasion</th>
                <th>Pledged Amount</th>
                <th>Target Cause</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {pledges.map((p, idx) => (
                <tr key={`${p.donor}-${idx}`}>
                  <td className="font-semibold text-slate-800">{p.donor}</td>
                  <td>{p.occasion}</td>
                  <td className="font-bold text-teal-700">₹{p.pledged.toLocaleString('en-IN')}</td>
                  <td>{p.cause}</td>
                  <td><StatusBadge label={p.status} tone={p.status === 'Converted' ? 'green' : p.status === 'Confirmed' ? 'teal' : 'amber'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showAddPledge && (
        <Dialog title="Record Celebration Pledge" onClose={() => setShowAddPledge(false)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const donor = String(form.get('donor') ?? '').trim();
            const occasion = String(form.get('occasion') ?? 'Birthday 2026');
            const pledged = Number(form.get('pledged'));
            const cause = String(form.get('cause') ?? 'Education Access');
            const status = String(form.get('status') ?? 'Confirmed');
            if (!donor || !pledged) return;
            setPledges((cur) => [{ donor, occasion, pledged, cause, status }, ...cur]);
            setShowAddPledge(false);
            notifyModule(`Pledge of ₹${pledged.toLocaleString('en-IN')} logged for ${donor}`);
          }}>
            <label className="form-label">Donor Name<input required name="donor" className="form-input mt-1" placeholder="e.g. Asha Nair" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Occasion<input required name="occasion" className="form-input mt-1" defaultValue="Birthday Celebration" /></label>
              <label className="form-label">Amount (₹)<input required type="number" min="100" name="pledged" className="form-input mt-1" placeholder="25000" /></label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">Target Cause<select name="cause" className="form-input mt-1">{['Education Access', 'Women Empowerment', 'Healthcare Outreach', 'Nutrition'].map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="form-label">Status<select name="status" className="form-input mt-1"><option>Confirmed</option><option>Verbal</option><option>Converted</option></select></label>
            </div>
            <button type="submit" className="btn-primary w-full justify-center"><Plus size={15} /> Save Pledge</button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   6. BIRTHDAY PROJECT DEPARTMENTS & RBAC
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectDepartments() {
  const [tasks, setTasks] = usePersistentState<DepartmentWorkspaceTask[]>('birthday-project.department-tasks', initialDepartmentTasks);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState('All');

  const openBoard = (dept: string) => {
    setSelectedDept(dept);
  };

  const deptTasks = useMemo(() => {
    if (!selectedDept) return [];
    return tasks.filter((t) => t.dept === selectedDept);
  }, [tasks, selectedDept]);

  const addTaskToDept = (stage: 'To do' | 'Doing' | 'Done') => {
    if (!selectedDept) return;
    const title = window.prompt(`New task title for ${selectedDept} (${stage}):`);
    if (!title?.trim()) return;
    const newTask: DepartmentWorkspaceTask = {
      id: `DT-${Date.now()}`,
      dept: selectedDept,
      title: title.trim(),
      stage,
      priority: 'Medium',
      assignee: 'Staff Officer',
      dueDate: '2026-11-15',
    };
    setTasks((cur) => [...cur, newTask]);
    notifyModule(`Task created for ${selectedDept}`);
  };

  const moveTaskStage = (taskId: string, newStage: 'To do' | 'Doing' | 'Done') => {
    setTasks((cur) => cur.map((t) => t.id === taskId ? { ...t, stage: newStage } : t));
    notifyModule('Task moved');
  };

  const filteredRoles = useMemo(() => {
    return selectedRole === 'All' ? rolePermissions : rolePermissions.filter((r) => r.role === selectedRole);
  }, [selectedRole]);

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header">
        <h1 className="page-title">Department Workflows & RBAC</h1>
        <p className="page-subtitle">Nine departmental operational boards with access-control governance and staff execution lanes</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {deptWorkspaces.map((dept, index) => {
          const metrics = departmentMetrics.find((entry) => entry.dept === dept);
          const deptTaskList = tasks.filter((t) => t.dept === dept);
          const openTasks = deptTaskList.length > 0 ? deptTaskList.length : (metrics?.tasks ?? 8 + index * 2);
          const completion = metrics?.completion ?? `${72 + index * 2}%`;

          return (
            <div key={dept} className="card hover:border-teal-300 transition">
              <div className="card-body">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-slate-800 text-base">{dept}</div>
                  <Building2 size={16} className="text-teal-600" />
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                  <span>{openTasks} active tasks</span>
                  <span className="font-semibold text-teal-700">{completion} complete</span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    { label: 'To do', count: deptTaskList.filter((t) => t.stage === 'To do').length || Math.max(1, Math.round(openTasks * 0.3)), style: 'bg-amber-50 text-amber-800' },
                    { label: 'Doing', count: deptTaskList.filter((t) => t.stage === 'Doing').length || Math.max(1, Math.round(openTasks * 0.3)), style: 'bg-blue-50 text-blue-800' },
                    { label: 'Done', count: deptTaskList.filter((t) => t.stage === 'Done').length || Math.max(2, Math.round(openTasks * 0.4)), style: 'bg-emerald-50 text-emerald-800' },
                  ].map((col) => (
                    <div key={col.label} className={`rounded-lg p-2 text-center ${col.style}`}>
                      <div className="text-sm font-bold">{col.count}</div>
                      <div className="text-[10px]">{col.label}</div>
                    </div>
                  ))}
                </div>
                <button className="btn-secondary mt-3.5 w-full justify-center text-xs" onClick={() => openBoard(dept)}>
                  Open {dept} Task Board <ArrowRight size={13} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* RBAC Matrix Card */}
      <div className="card">
        <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="card-title">Role-Based Access Control (RBAC) Governance Matrix</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Strict multi-tier permissions safeguarding donor contact info and financial records</div>
          </div>
          <div className="flex items-center gap-2">
            <select className="form-input !w-auto text-xs" value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}>
              <option value="All">All Roles</option>
              {rolePermissions.map((r) => <option key={r.role} value={r.role}>{r.role}</option>)}
            </select>
            <ShieldCheck className="text-teal-600" size={18} />
          </div>
        </div>
        <div className="card-body overflow-x-auto">
          <table className="data-table min-w-[700px] w-full">
            <thead>
              <tr>
                <th>Role Identity</th>
                <th>Authorised Routes</th>
                <th>Operational Permissions</th>
                <th>Data Scope</th>
              </tr>
            </thead>
            <tbody>
              {filteredRoles.map((row) => (
                <tr key={row.role}>
                  <td className="font-bold text-slate-800">{row.role}</td>
                  <td>{row.routes}</td>
                  <td>{row.actions}</td>
                  <td>{row.data}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Department Task Board Dialog */}
      {selectedDept && (
        <Dialog title={`${selectedDept} — Live Task Board`} onClose={() => setSelectedDept(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['To do', 'Doing', 'Done'] as const).map((stage) => {
                const stageTasks = deptTasks.filter((t) => t.stage === stage);
                return (
                  <div key={stage} className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col justify-between min-h-[220px]">
                    <div>
                      <div className="flex items-center justify-between pb-2 mb-2 border-b">
                        <span className="font-bold text-xs text-slate-700 uppercase tracking-wider">{stage}</span>
                        <span className="badge badge-gray text-[10px]">{stageTasks.length}</span>
                      </div>
                      <div className="space-y-2">
                        {stageTasks.map((t) => (
                          <div key={t.id} className="rounded-lg bg-white p-2.5 shadow-xs border border-slate-200 text-xs">
                            <div className="font-semibold text-slate-800">{t.title}</div>
                            <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                              <span>{t.assignee}</span>
                              <span className="text-teal-700">{t.priority}</span>
                            </div>
                            <div className="mt-2 flex gap-1 justify-end border-t pt-1.5">
                              {stage !== 'To do' && (
                                <button className="text-[10px] text-slate-500 hover:text-slate-800" onClick={() => moveTaskStage(t.id, stage === 'Done' ? 'Doing' : 'To do')}>← Move</button>
                              )}
                              {stage !== 'Done' && (
                                <button className="text-[10px] font-semibold text-teal-700 hover:text-teal-900 ml-1" onClick={() => moveTaskStage(t.id, stage === 'To do' ? 'Doing' : 'Done')}>Advance →</button>
                              )}
                            </div>
                          </div>
                        ))}
                        {stageTasks.length === 0 && <div className="text-center text-xs text-slate-400 py-6 italic">No tasks in {stage}</div>}
                      </div>
                    </div>
                    <button className="btn-secondary !py-1 text-xs w-full justify-center mt-3" onClick={() => addTaskToDept(stage)}>
                      <Plus size={12} /> Add {stage} Task
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   7. BIRTHDAY PROJECT REPORTS & GOVERNANCE
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectReports() {
  const [period, setPeriod] = useState('Quarterly');
  const [logs, setLogs] = usePersistentState('birthday-project.audit-logs', [
    { event: 'Role access & staff permissions reviewed', detail: 'Admin · Today, 10:42 AM', status: 'Compliant' },
    { event: 'Celebration contribution record reconciled with bank receipt', detail: 'Finance · Today, 09:18 AM', status: 'Reconciled' },
    { event: 'Personal data access export generated for donor consent verification', detail: 'System · Yesterday', status: 'Logged' },
    { event: 'Quarterly statutory compliance checklist finalized', detail: 'Operations · 07 Oct', status: 'Compliant' },
  ]);
  const [showAddLog, setShowAddLog] = useState(false);

  const reportSections = [
    { title: 'Executive Summary', value: '78%', caption: 'Annual celebration goal reached' },
    { title: 'Task Completion', value: '89%', caption: 'Tasks closed on schedule' },
    { title: 'Interactions Logged', value: '1,420', caption: 'Occasion calls & deliveries' },
    { title: 'Contributions Recorded', value: '₹34.6L', caption: 'Celebration-linked giving' },
    { title: 'Campaign Sync', value: '5 / 5', caption: 'All campaigns connected' },
    { title: 'Impact Receipts Sent', value: '98%', caption: '80G & utilization receipts' },
    { title: 'Occasion Budget Utilized', value: '₹7.2L', caption: 'Within ₹10L ceiling' },
    { title: 'Retention Growth', value: '+14.2%', caption: 'Year-on-year donor retention' },
  ];

  const handleExport = () => {
    downloadCsv('birthday-project-report.csv', [
      ['Metric', 'Value', 'Status', 'Period'],
      ...reportSections.map((r) => [r.title, r.value, r.caption, period]),
    ]);
    notifyModule(`${period} report exported to CSV`);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Reports & Governance</h1>
          <p className="page-subtitle">Board executive summaries, campaign metrics, statutory compliance, and audit trails</p>
        </div>
        <div className="flex gap-2">
          <select className="form-input !w-auto text-sm" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {['Monthly', 'Quarterly', 'Annual'].map((p) => <option key={p}>{p}</option>)}
          </select>
          <button className="btn-download text-sm" onClick={handleExport}><Download size={15} /> Export Reports</button>
        </div>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {reportSections.map((item, index) => (
          <StatCard key={item.title} icon={index % 2 ? <TrendingUp size={18} /> : <BarChart3 size={18} />} label={item.title} value={item.value} sub={item.caption} tone={(['teal', 'blue', 'green', 'purple'] as const)[index % 4]} />
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="card">
          <SectionHeader title="Contribution & Engagement Trends" subtitle="Monthly progress across giving and calls" />
          <div className="card-body">
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={monthlyTrend}>
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Area dataKey="donors" name="Engagements" stroke="#1AACB8" fill="#CCFBF1" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <SectionHeader title="Audit & Compliance Logs" subtitle="Continuous statutory audit checkpoints" actions={<button className="btn-secondary text-xs" onClick={() => setShowAddLog(true)}><Plus size={12} /> Add Entry</button>} />
          <div className="card-body space-y-3">
            {logs.map((log, index) => (
              <div key={`${log.event}-${index}`} className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
                <div className="flex items-center gap-3">
                  <ShieldCheck size={16} className="text-teal-600 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-800">{log.event}</div>
                    <div className="text-xs text-slate-500">{log.detail}</div>
                  </div>
                </div>
                <StatusBadge label={log.status} tone="green" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {showAddLog && (
        <Dialog title="Add Governance Audit Entry" onClose={() => setShowAddLog(false)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const event = String(form.get('event') ?? '').trim();
            const department = String(form.get('department') ?? 'Operations');
            if (!event) return;
            const newLog = {
              event,
              detail: `${department} · Just now`,
              status: 'Verified',
            };
            setLogs((cur) => [newLog, ...cur]);
            setShowAddLog(false);
            notifyModule('Audit entry recorded');
          }}>
            <label className="form-label">Audit / Review Description<input required name="event" className="form-input mt-1" placeholder="e.g. 80G tax receipt registry quarterly inspection" /></label>
            <label className="form-label">Department<select name="department" className="form-input mt-1">{deptWorkspaces.map((d) => <option key={d}>{d}</option>)}</select></label>
            <button type="submit" className="btn-primary w-full justify-center"><Check size={15} /> Save Audit Log</button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   8. BIRTHDAY PROJECT ACTION WORKSPACE (GUIDED 6-STEP WORKFLOW)
   ═══════════════════════════════════════════════════════════════════════ */
export function BirthdayProjectActionWorkspace() {
  const [profiles] = usePersistentState<BirthdayProfileItem[]>('birthday-project.profiles', birthdayProfiles);
  const [contributions, setContributions] = usePersistentState<ContributionItem[]>('donor-management.contributions', [
    { donor: 'Asha Nair', category: 'Online Donations', amount: 25000, date: '09 Oct 2026', group: 'Public & Small' },
    { donor: 'Sparsh Foods Pvt Ltd', category: 'CSR Funds', amount: 450000, date: '04 Oct 2026', group: 'Corporate & Large' },
  ]);
  const [, setComms] = usePersistentState<CommunicationLogItem[]>('donor-management.communications', communicationTimeline);

  const initialProfileId = localStorage.getItem('birthday-project.active-profile-id');
  const [selectedDonorId, setSelectedDonorId] = useState<string>(() => {
    return initialProfileId ? String(initialProfileId) : String(profiles[0]?.id ?? '1');
  });

  const selectedProfile = useMemo(() => {
    return profiles.find((p) => String(p.id) === String(selectedDonorId)) ?? profiles[0] ?? {
      id: 1, name: 'Asha Nair', relation: 'Individual', interest: 'Education', status: 'Warm', nextAction: 'Call donor', city: 'Bengaluru',
    };
  }, [profiles, selectedDonorId]);

  const [activeStep, setActiveStep] = useState(1);
  const [checklist, setChecklist] = useState(activityLog);
  const [chosenChannel, setChosenChannel] = useState('Call');
  const [conversationSummary, setConversationSummary] = useState('Called donor for birthday greetings. Expressed interest in supporting classroom smart learning kits.');
  const [sentiment, setSentiment] = useState('Warm & Interested');
  const [proofAttached, setProofAttached] = useState<string | null>(null);
  const [pledgeAmount, setPledgeAmount] = useState('15000');
  const [pledgeCause, setPledgeCause] = useState('Education Access');
  const [pledgeFollowUp, setPledgeFollowUp] = useState('2026-11-15');
  const [completedSuccess, setCompletedSuccess] = useState(false);

  const steps = [
    'Profile Context',
    'Pre-Check (7 Days)',
    'Occasion Action',
    'Log Response',
    'Outcome & Pledge',
    'Impact Feedback',
  ];

  const handleFinishJourney = () => {
    const amt = Number(pledgeAmount) || 0;
    if (amt > 0) {
      const newContrib: ContributionItem = {
        id: `CNTR-${Date.now()}`,
        donor: selectedProfile.name,
        category: 'Online Donations',
        amount: amt,
        date: new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date()),
        group: 'Public & Small',
        paymentMethod: 'UPI / Direct Bank',
        reference: `BPLY-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        notes: `Pledge from Birthday Project outreach. Cause: ${pledgeCause}`,
      };
      setContributions((cur) => [newContrib, ...cur]);
    }

    const newComm: CommunicationLogItem = {
      id: `COM-${Date.now()}`,
      date: new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date()),
      donorName: selectedProfile.name,
      action: `Occasion outreach completed via ${chosenChannel}`,
      type: (['Call', 'Email', 'Meeting', 'Visit', 'Gift', 'WhatsApp'].includes(chosenChannel) ? chosenChannel : 'Call') as any,
      staff: 'Current User',
      summary: conversationSummary,
    };
    setComms((cur) => [newComm, ...cur]);

    setCompletedSuccess(true);
    notifyModule(`Engagement journey completed for ${selectedProfile.name}! Recorded ₹${amt.toLocaleString('en-IN')} pledge.`);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Guided Action Workspace</h1>
          <p className="page-subtitle">End-to-end 6-step donor journey: preparation, outreach, recording pledge, and impact loop</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Active Supporter:</label>
          <select className="form-input !w-auto text-sm font-bold text-teal-800" value={selectedDonorId} onChange={(e) => {
            setSelectedDonorId(e.target.value);
            localStorage.setItem('birthday-project.active-profile-id', e.target.value);
            setCompletedSuccess(false);
          }}>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.city})</option>)}
          </select>
        </div>
      </div>

      <div className="card">
        <div className="card-body">
          {/* Stepper pills */}
          <div className="flex flex-wrap gap-2 mb-6 border-b pb-4">
            {steps.map((step, index) => {
              const isCurrent = activeStep === index + 1;
              const isPast = activeStep > index + 1;
              return (
                <button
                  key={step}
                  onClick={() => setActiveStep(index + 1)}
                  className={`rounded-full px-4 py-2 text-xs font-bold transition flex items-center gap-1.5 ${
                    isCurrent
                      ? 'bg-teal-600 text-white shadow-sm'
                      : isPast
                      ? 'bg-teal-100 text-teal-800'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {isPast ? <Check size={13} /> : <span>{index + 1}.</span>}
                  {step}
                </button>
              );
            })}
          </div>

          {/* STEP 1: Profile Context */}
          {activeStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border bg-slate-50 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-base">{selectedProfile.name}</span>
                    <StatusBadge label={selectedProfile.status} tone="green" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-2 border-t">
                    <span className="text-slate-400">Relationship:</span><span className="font-semibold text-slate-800">{selectedProfile.relation}</span>
                    <span className="text-slate-400">City:</span><span>{selectedProfile.city}</span>
                    <span className="text-slate-400">Cause Interests:</span><span className="font-semibold text-teal-700">{selectedProfile.interest}</span>
                    <span className="text-slate-400">Phone:</span><span>{selectedProfile.phone ?? '+91 98765 43210'}</span>
                    <span className="text-slate-400">Email:</span><span>{selectedProfile.email ?? 'supporter@example.com'}</span>
                  </div>
                </div>

                <div className="rounded-2xl border bg-slate-50 p-5 space-y-3">
                  <div className="font-bold text-slate-800 text-base">Interaction & Contribution History</div>
                  <div className="space-y-2 text-xs text-slate-600 pt-2 border-t">
                    <div className="flex justify-between"><span>Historical Contributions:</span><span className="font-bold text-slate-800">₹2,40,000</span></div>
                    <div className="flex justify-between"><span>Last Direct Contact:</span><span>10 days ago (Appreciation note)</span></div>
                    <div className="flex justify-between"><span>Response Quality:</span><span className="font-semibold text-teal-700">Warm and Supportive</span></div>
                    <div className="flex justify-between"><span>Preferred Channel:</span><span>Phone Call & WhatsApp</span></div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Pre-Check */}
          {activeStep === 2 && (
            <div className="space-y-4">
              <div className="text-sm text-slate-600">Review mandatory pre-engagement checklist before initiating contact:</div>
              <div className="space-y-2.5">
                {checklist.map((item, index) => (
                  <button
                    key={item.label}
                    onClick={() => setChecklist((cur) => cur.map((c, i) => i === index ? { ...c, done: !c.done } : c))}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3.5 text-left hover:bg-slate-50 transition"
                  >
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${item.done ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-500'}`}>
                      {item.done ? <Check size={14} /> : <TimerReset size={14} />}
                    </div>
                    <span className={`text-sm ${item.done ? 'font-medium text-slate-800 line-through opacity-80' : 'font-medium text-slate-700'}`}>{item.label}</span>
                  </button>
                ))}
              </div>
              <div className="flex justify-end">
                <button className="btn-secondary text-xs" onClick={() => setChecklist((cur) => cur.map((c) => ({ ...c, done: true })))}>Mark All Checked</button>
              </div>
            </div>
          )}

          {/* STEP 3: Occasion Action Channel */}
          {activeStep === 3 && (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-slate-700">Select Outreach Mode for {selectedProfile.name}:</div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {[
                  { channel: 'Call', desc: 'Direct personalized phone call' },
                  { channel: 'WhatsApp', desc: 'Greeting card + photo message' },
                  { channel: 'Visit', desc: 'In-person meeting & token delivery' },
                  { channel: 'Gift delivery', desc: 'Handcrafted NGO gift bouquet' },
                  { channel: 'Letter or email', desc: 'Formal thank-you letter' },
                  { channel: 'Use template', desc: 'Automated merge greeting' },
                ].map((item) => (
                  <button
                    key={item.channel}
                    onClick={() => {
                      setChosenChannel(item.channel);
                      notifyModule(`${item.channel} channel selected`);
                    }}
                    className={`rounded-xl border p-4 text-left transition ${
                      chosenChannel === item.channel
                        ? 'border-teal-500 bg-teal-50/70 shadow-sm'
                        : 'border-slate-200 hover:border-teal-200 bg-white'
                    }`}
                  >
                    <div className="font-bold text-slate-800">{item.channel}</div>
                    <div className="mt-1 text-xs text-slate-500">{item.desc}</div>
                  </button>
                ))}
              </div>
              <div className="rounded-xl bg-slate-50 p-4 border text-xs text-slate-600">
                <span className="font-bold">Active Channel: </span>{chosenChannel} selected. You can now execute the outreach and proceed to log the conversation details.
              </div>
            </div>
          )}

          {/* STEP 4: Log Response */}
          {activeStep === 4 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Conversation Summary & Donor Feedback</label>
                <textarea
                  className="form-input min-h-[110px] text-sm"
                  value={conversationSummary}
                  onChange={(e) => setConversationSummary(e.target.value)}
                  placeholder="Record summary of call, points discussed, and donor interest..."
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Donor Sentiment Rating</label>
                  <select className="form-input mt-1" value={sentiment} onChange={(e) => setSentiment(e.target.value)}>
                    <option>Warm & Interested</option>
                    <option>Delighted & Committed</option>
                    <option>Neutral / Follow-up later</option>
                    <option>Needs detailed project proposal</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Attach Visit / Outreach Proof (Photo/Letter)</label>
                  <div className="mt-1 flex items-center gap-2">
                    <label className="btn-secondary text-sm cursor-pointer">
                      <FileText size={15} /> {proofAttached ? 'Change file' : 'Upload proof file'}
                      <input type="file" className="hidden" onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setProofAttached(file.name);
                          notifyModule(`${file.name} uploaded`);
                        }
                      }} />
                    </label>
                    {proofAttached && <span className="text-xs text-teal-700 font-semibold">{proofAttached}</span>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Outcome & Pledge */}
          {activeStep === 5 && (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-slate-800">Record Contribution or Future Commitment:</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="form-label">Pledge / Donation Amount (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    className="form-input mt-1 font-bold text-teal-800"
                    value={pledgeAmount}
                    onChange={(e) => setPledgeAmount(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Target Cause</label>
                  <select className="form-input mt-1" value={pledgeCause} onChange={(e) => setPledgeCause(e.target.value)}>
                    <option>Education Access</option>
                    <option>Women Empowerment</option>
                    <option>Healthcare Outreach</option>
                    <option>Child Nutrition</option>
                    <option>General Corpus</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Follow-Up Date</label>
                  <input
                    type="date"
                    className="form-input mt-1"
                    value={pledgeFollowUp}
                    onChange={(e) => setPledgeFollowUp(e.target.value)}
                  />
                </div>
              </div>
              <div className="rounded-xl bg-teal-50/70 p-4 border border-teal-200 text-xs text-teal-900">
                Pledging ₹{Number(pledgeAmount).toLocaleString('en-IN')} towards <span className="font-bold">{pledgeCause}</span>. Next reminder set for {pledgeFollowUp}.
              </div>
            </div>
          )}

          {/* STEP 6: Impact Feedback */}
          {activeStep === 6 && (
            <div className="space-y-4">
              <div className="rounded-2xl border bg-slate-50 p-5 space-y-4">
                <div className="font-bold text-slate-800">Finalise Engagement & Impact Loop</div>
                <div className="space-y-2 text-xs text-slate-600">
                  <div>✓ Outreach channel: <span className="font-semibold">{chosenChannel}</span></div>
                  <div>✓ Donor feedback recorded: <span className="font-semibold">{conversationSummary.substring(0, 60)}...</span></div>
                  <div>✓ Pledged amount: <span className="font-bold text-teal-700">₹{Number(pledgeAmount).toLocaleString('en-IN')}</span></div>
                  <div>✓ Linked cause: <span className="font-semibold">{pledgeCause}</span></div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t">
                  <button className="btn-secondary text-sm" onClick={() => notifyModule('Thank-you note queued for dispatch')}><Gift size={15} /> Send Thank-You Note</button>
                  <button className="btn-secondary text-sm" onClick={() => notifyModule('Impact story packet shared via email')}><Eye size={15} /> Share Impact Report</button>
                </div>
              </div>

              {completedSuccess ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 text-center">
                  <CheckCircle2 size={36} className="text-emerald-600 mx-auto mb-2" />
                  <div className="font-bold text-emerald-900 text-base">Outreach Journey Completed & Reconciled!</div>
                  <p className="text-xs text-emerald-700 mt-1">The pledge, interaction log, and CRM profile have been synchronised with Donor Management.</p>
                </div>
              ) : (
                <button className="btn-primary w-full justify-center text-sm !py-3" onClick={handleFinishJourney}>
                  <CheckCircle2 size={16} /> Complete & Save Engagement to CRM
                </button>
              )}
            </div>
          )}

          {/* Navigation buttons */}
          <div className="mt-8 flex justify-between border-t pt-4">
            <button
              className="btn-secondary text-sm"
              disabled={activeStep === 1}
              onClick={() => setActiveStep((prev) => Math.max(1, prev - 1))}
            >
              Previous
            </button>
            {activeStep < steps.length && (
              <button
                className="btn-primary text-sm"
                onClick={() => setActiveStep((prev) => Math.min(steps.length, prev + 1))}
              >
                Next Step: {steps[activeStep]} <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export { DonorManagementAdminDashboard } from '../donor-management/DonorDashboard';
export { DonorManagementDirectory } from '../donor-management/DonorDirectory';
export { DonorManagementContributions } from '../donor-management/DonorContributions';
export { DonorManagementCampaigns, DonorManagementCommunication, DonorManagementFollowUp, DonorManagementReports } from '../donor-management/DonorOtherPages';
