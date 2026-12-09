import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  Download,
  Edit,
  Eye,
  Globe2,
  Landmark,
  Mail,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  createContribution,
  createForeignGrant,
  createGovernmentGrant,
  createInternationalCsr,
  createNgoGrant,
  deleteContribution,
  deleteForeignGrant,
  deleteGovernmentGrant,
  deleteInternationalCsr,
  deleteNgoGrant,
  getContribution,
  getMaterialCatalog,
  listCampaigns,
  listContributions,
  listDonorEmails,
  listDonorWhatsappLogs,
  listDonors,
  listForeignGrants,
  listGovernmentGrants,
  listInternationalCsr,
  listNgoGrants,
  retryThankYouEmail,
  retryThankYouWhatsapp,
  updateContribution,
  updateForeignGrant,
  updateGovernmentGrant,
  updateInternationalCsr,
  updateNgoGrant,
  type CampaignRecord,
  type ContributionRecord,
  type ContributionStatus,
  type DeliveryMode,
  type DonationType,
  type DonorEmailLogRecord,
  type DonorRecord,
  type DonorWhatsappLogRecord,
  type ForeignGrantRecord,
  type GovernmentGrantRecord,
  type InternationalCsrRecord,
  type MaterialCatalogResponse,
  type MaterialDonationItem,
  type NgoGrantRecord,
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

type FundingTab = 'ordinary' | 'international-csr' | 'foreign-grants' | 'ngo-grants' | 'government-grants' | 'email-logs';

const ORDINARY_GROUPS: Record<string, string[]> = {
  'Public & Small': ['Online Donations', 'Crowdfunding', 'Donation Boxes', 'Fundraising Events', 'Material Donations', 'Time/Volunteer Donations'],
  'Corporate & Large': ['CSR Funds', 'Employee Giving', 'Matching Funds', 'Brand Sponsorships', 'Auctions', 'Bequests', 'Family Philanthropy'],
  'Self-Funding': ['Social Businesses', 'Mission-Linked Services', 'Session/Training Fees', 'Course Fees', 'Memberships', 'Corpus/Endowment', 'Awards'],
};

const CONTRIBUTION_STATUS_OPTIONS: ContributionStatus[] = ['Received', 'Pending', 'Pledged', 'Failed', 'Cancelled', 'Refunded'];
const CURRENCY_OPTIONS = ['USD', 'EUR', 'GBP', 'INR', 'AUD', 'CAD', 'SGD', 'AED', 'CHF', 'JPY'];
const COMPLIANCE_OPTIONS = ['Pending Compliance Review', 'Under Legal Review', 'FCRA Verified', 'Cleared', 'Non-Compliant', 'Rejected'];
const CSR_APPROVAL_OPTIONS = ['Pending Approval', 'Under Review', 'Approved', 'On Hold', 'Rejected'];
const FOREIGN_STATUS_OPTIONS = ['Pending Approval', 'Eligible', 'Approved', 'Active', 'Disbursed', 'Completed', 'On Hold', 'Ineligible', 'Rejected'];
const NGO_STATUS_OPTIONS = ['Identified', 'Applied', 'Under Review', 'Approved', 'Active', 'Disbursed', 'Completed', 'Rejected', 'Closed'];
const GOV_STATUS_OPTIONS = ['Applied', 'Sanctioned', 'Approved', 'Disbursed', 'Active', 'Utilization Submitted', 'Completed', 'Rejected', 'Closed'];

const FALLBACK_CATALOG: MaterialCatalogResponse = {
  categories: {
    Clothes: {
      label: 'Clothes',
      subcategories: [
        "Men's Clothing",
        "Women's Clothing",
        "Children's Clothing",
        'Winter Wear',
        'Blankets',
        'Footwear',
        'Other Clothing Items',
      ],
      defaultUnit: 'pieces',
      allowCustom: false,
    },
    Food: {
      label: 'Food',
      subcategories: [
        'Rice',
        'Wheat',
        'Wheat Flour (Atta)',
        'Pulses (Dal)',
        'Cooking Oil',
        'Sugar',
        'Salt',
        'Spices',
        'Biscuits',
        'Packaged Food',
        'Other Food Items',
      ],
      subVarieties: {
        'Pulses (Dal)': ['Toor Dal', 'Moong Dal', 'Masoor Dal', 'Chana Dal', 'Urad Dal'],
      },
      defaultUnit: 'kg',
      allowCustom: false,
    },
    'Educational Materials': {
      label: 'Educational Materials',
      subcategories: [
        'Books',
        'Notebooks',
        'School Stationery',
        'School Bags',
        'Pens and Pencils',
        'Other Educational Materials',
      ],
      defaultUnit: 'pieces',
      allowCustom: false,
    },
    'Household Essentials': {
      label: 'Household Essentials',
      subcategories: ['Utensils', 'Cleaning Supplies', 'Bedding', 'Furniture', 'Other Household Items'],
      defaultUnit: 'pieces',
      allowCustom: false,
    },
    'Medical Supplies': {
      label: 'Medical Supplies',
      subcategories: ['First Aid Supplies', 'Hygiene Products', 'Sanitary Products', 'Other Medical Supplies'],
      defaultUnit: 'boxes',
      allowCustom: false,
    },
    'Other Materials': {
      label: 'Other Materials',
      subcategories: ['Custom Material'],
      defaultUnit: 'pieces',
      allowCustom: true,
    },
  },
  units: ['kg', 'grams', 'litres', 'packets', 'pieces', 'boxes', 'sets', 'pairs', 'cartons', 'other'],
  dalVarieties: ['Toor Dal', 'Moong Dal', 'Masoor Dal', 'Chana Dal', 'Urad Dal'],
};

const EMPTY_MATERIAL_ROW = (): MaterialDonationItem => ({
  category: 'Food',
  subcategory: 'Rice',
  itemDetail: '',
  quantity: 1,
  unit: 'kg',
  notes: '',
});

function formatMaterialSummary(items?: MaterialDonationItem[]): string {
  if (!items || items.length === 0) return 'Material goods';
  return items
    .map((it) => {
      const label = it.itemDetail ? `${it.subcategory === 'Custom Material' ? it.itemDetail : `${it.subcategory} (${it.itemDetail})`}` : it.subcategory;
      return `${label}: ${it.quantity} ${it.unit}`;
    })
    .join(' · ');
}

function DetailGrid({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
      {rows.map(([label, val]) => (
        <div key={label} className="border-b border-slate-200/70 pb-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
          <div className="mt-0.5 text-slate-800 break-words">{val || '—'}</div>
        </div>
      ))}
    </div>
  );
}

export function DonorManagementContributions() {
  const [activeTab, setActiveTab] = useState<FundingTab>('ordinary');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [contributions, setContributions] = useState<ContributionRecord[]>([]);
  const [intlCsr, setIntlCsr] = useState<InternationalCsrRecord[]>([]);
  const [foreignGrants, setForeignGrants] = useState<ForeignGrantRecord[]>([]);
  const [ngoGrants, setNgoGrants] = useState<NgoGrantRecord[]>([]);
  const [govGrants, setGovGrants] = useState<GovernmentGrantRecord[]>([]);
  const [emailLogs, setEmailLogs] = useState<DonorEmailLogRecord[]>([]);
  const [whatsappLogs, setWhatsappLogs] = useState<DonorWhatsappLogRecord[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [catalog, setCatalog] = useState<MaterialCatalogResponse>(FALLBACK_CATALOG);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [donationTypeFilter, setDonationTypeFilter] = useState('');
  const [materialCatFilter, setMaterialCatFilter] = useState('');
  const [dateFromFilter, setDateFromFilter] = useState('');
  const [dateToFilter, setDateToFilter] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [complianceFilter, setComplianceFilter] = useState('');
  const [sortOrder, setSortOrder] = useState<'date_desc' | 'date_asc' | 'amt_desc' | 'amt_asc'>('date_desc');
  const [logChannelTab, setLogChannelTab] = useState<'all' | 'email' | 'whatsapp'>('all');

  const [showContribModal, setShowContribModal] = useState<{ mode: 'create' | 'edit'; item?: ContributionRecord } | null>(null);
  const [contribDonationType, setContribDonationType] = useState<DonationType>('Monetary');
  const [contribDonorMode, setContribDonorMode] = useState<'existing' | 'new'>('existing');
  const [contribDonorId, setContribDonorId] = useState('');
  const [contribDonorName, setContribDonorName] = useState('');
  const [contribDonorEmail, setContribDonorEmail] = useState('');
  const [contribDonorPhone, setContribDonorPhone] = useState('');
  const [contribWhatsappOptIn, setContribWhatsappOptIn] = useState(false);
  const [contribDeliveryMode, setContribDeliveryMode] = useState<DeliveryMode>('Drop-off');
  const [contribPickupAddress, setContribPickupAddress] = useState('');
  const [materialRows, setMaterialRows] = useState<MaterialDonationItem[]>([EMPTY_MATERIAL_ROW()]);
  const [contribCampaignId, setContribCampaignId] = useState('');
  const [selectedStreamGroup, setSelectedStreamGroup] = useState('Public & Small');
  const [viewContrib, setViewContrib] = useState<ContributionRecord | null>(null);

  const [showCsrModal, setShowCsrModal] = useState<{ mode: 'create' | 'edit'; item?: InternationalCsrRecord } | null>(null);
  const [viewCsr, setViewCsr] = useState<InternationalCsrRecord | null>(null);

  const [showForeignModal, setShowForeignModal] = useState<{ mode: 'create' | 'edit'; item?: ForeignGrantRecord } | null>(null);
  const [viewForeign, setViewForeign] = useState<ForeignGrantRecord | null>(null);

  const [showNgoModal, setShowNgoModal] = useState<{ mode: 'create' | 'edit'; item?: NgoGrantRecord } | null>(null);
  const [viewNgo, setViewNgo] = useState<NgoGrantRecord | null>(null);

  const [showGovModal, setShowGovModal] = useState<{ mode: 'create' | 'edit'; item?: GovernmentGrantRecord } | null>(null);
  const [viewGov, setViewGov] = useState<GovernmentGrantRecord | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const refreshNotificationsQuietly = async () => {
    try {
      const [contribRes, emailRes, waRes] = await Promise.all([
        listContributions(),
        listDonorEmails(),
        listDonorWhatsappLogs(),
      ]);
      setContributions(contribRes.items);
      setEmailLogs(emailRes.items);
      setWhatsappLogs(waRes.items);
    } catch {
      // ignore background refresh error
    }
  };

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        listDonors(),
        listContributions(),
        listInternationalCsr(),
        listForeignGrants(),
        listNgoGrants(),
        listGovernmentGrants(),
        listDonorEmails(),
        listDonorWhatsappLogs(),
        getMaterialCatalog(),
        listCampaigns(),
      ]);

      const failures: string[] = [];
      if (results[0].status === 'fulfilled') setDonors(results[0].value.items);
      else failures.push(`Donors: ${results[0].reason instanceof Error ? results[0].reason.message : 'failed'}`);

      if (results[1].status === 'fulfilled') setContributions(results[1].value.items);
      else failures.push(`Contributions: ${results[1].reason instanceof Error ? results[1].reason.message : 'failed'}`);

      if (results[2].status === 'fulfilled') setIntlCsr(results[2].value.items);
      if (results[3].status === 'fulfilled') setForeignGrants(results[3].value.items);
      if (results[4].status === 'fulfilled') setNgoGrants(results[4].value.items);
      if (results[5].status === 'fulfilled') setGovGrants(results[5].value.items);
      if (results[6].status === 'fulfilled') setEmailLogs(results[6].value.items);
      if (results[7].status === 'fulfilled') setWhatsappLogs(results[7].value.items);
      if (results[8].status === 'fulfilled') setCatalog(results[8].value);
      else setCatalog(FALLBACK_CATALOG);
      if (results[9].status === 'fulfilled') setCampaigns(results[9].value.items);

      if (failures.length > 0) {
        setError(failures.join(' · '));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setDonationTypeFilter('');
    setMaterialCatFilter('');
    setDateFromFilter('');
    setDateToFilter('');
    setCurrencyFilter('');
    setComplianceFilter('');
    setSortOrder('date_desc');
  };

  const switchTab = (tab: FundingTab) => {
    setActiveTab(tab);
    resetFilters();
    setFormError(null);
  };

  const sortList = <T,>(items: T[], getDate: (i: T) => string, getAmt: (i: T) => number) => {
    const copy = [...items];
    copy.sort((a, b) => {
      if (sortOrder === 'amt_desc') return getAmt(b) - getAmt(a);
      if (sortOrder === 'amt_asc') return getAmt(a) - getAmt(b);
      if (sortOrder === 'date_asc') return getDate(a).localeCompare(getDate(b));
      return getDate(b).localeCompare(getDate(a));
    });
    return copy;
  };

  const filteredContribs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = contributions.filter((c) => {
      const itemText = (c.materialItems ?? [])
        .map((m) => `${m.category} ${m.subcategory} ${m.itemDetail}`)
        .join(' ');
      const matchQ =
        !q ||
        [
          c.donorName,
          c.donorEmail ?? '',
          c.donorPhone ?? '',
          c.category,
          c.streamGroup,
          c.transactionReference ?? '',
          c.receiptNumber ?? '',
          itemText,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      const matchStatus = !statusFilter || c.status === statusFilter;
      const matchType = !donationTypeFilter || (c.donationType || 'Monetary') === donationTypeFilter;
      const matchMatCat =
        !materialCatFilter || (c.materialItems ?? []).some((m) => m.category === materialCatFilter);
      const matchFrom = !dateFromFilter || (c.contributedOn || '') >= dateFromFilter;
      const matchTo = !dateToFilter || (c.contributedOn || '') <= dateToFilter;
      const matchCurr = !currencyFilter || c.currency === currencyFilter;
      return matchQ && matchStatus && matchType && matchMatCat && matchFrom && matchTo && matchCurr;
    });
    return sortList(list, (x) => x.contributedOn || '', (x) => Number(x.amount));
  }, [contributions, search, statusFilter, donationTypeFilter, materialCatFilter, dateFromFilter, dateToFilter, currencyFilter, sortOrder]);

  const filteredCsr = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = intlCsr.filter((r) => {
      const matchQ =
        !q ||
        [r.contributorName, r.organisationName, r.country, r.purpose, r.referenceNumber ?? '', r.agreementNumber ?? '']
          .join(' ')
          .toLowerCase()
          .includes(q);
      const matchStatus = !statusFilter || r.approvalStatus === statusFilter;
      const matchComp = !complianceFilter || r.complianceStatus === complianceFilter;
      const matchCurr = !currencyFilter || r.currency === currencyFilter;
      return matchQ && matchStatus && matchComp && matchCurr;
    });
    return sortList(list, (x) => x.contributionDate || '', (x) => Number(x.amount));
  }, [intlCsr, search, statusFilter, complianceFilter, currencyFilter, sortOrder]);

  const filteredForeign = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = foreignGrants.filter((r) => {
      const matchQ =
        !q ||
        [r.fundingOrganisation, r.country, r.purpose, r.referenceNumber ?? '', r.agreementNumber ?? '']
          .join(' ')
          .toLowerCase()
          .includes(q);
      const matchStatus = !statusFilter || r.grantStatus === statusFilter;
      const matchComp = !complianceFilter || r.complianceStatus === complianceFilter;
      const matchCurr = !currencyFilter || r.currency === currencyFilter;
      return matchQ && matchStatus && matchComp && matchCurr;
    });
    return sortList(list, (x) => x.grantDate || '', (x) => Number(x.amount));
  }, [foreignGrants, search, statusFilter, complianceFilter, currencyFilter, sortOrder]);

  const filteredNgo = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ngoGrants.filter((r) => {
      const matchQ =
        !q || [r.ngoName, r.contactPerson, r.purpose, r.referenceNumber ?? ''].join(' ').toLowerCase().includes(q);
      const matchStatus = !statusFilter || r.grantStatus === statusFilter;
      return matchQ && matchStatus;
    });
    return sortList(list, (x) => x.grantDate || '', (x) => Number(x.grantAmount));
  }, [ngoGrants, search, statusFilter, sortOrder]);

  const filteredGov = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = govGrants.filter((r) => {
      const matchQ =
        !q ||
        [r.departmentName, r.schemeName, r.sanctionNumber ?? '', r.purpose].join(' ').toLowerCase().includes(q);
      const matchStatus = !statusFilter || r.grantStatus === statusFilter;
      return matchQ && matchStatus;
    });
    return sortList(list, (x) => x.disbursementDate || x.approvalDate || x.createdAt || '', (x) => Number(x.grantAmount));
  }, [govGrants, search, statusFilter, sortOrder]);

  const filteredEmails = useMemo(() => {
    const q = search.trim().toLowerCase();
    return emailLogs.filter((l) => {
      const matchQ = !q || [l.recipientName, l.recipientEmail, l.subject, l.errorMessage].join(' ').toLowerCase().includes(q);
      const matchStatus = !statusFilter || l.status === statusFilter;
      return matchQ && matchStatus;
    });
  }, [emailLogs, search, statusFilter]);

  const filteredWhatsappLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return whatsappLogs.filter((l) => {
      const matchQ =
        !q || [l.recipientName, l.recipientPhone, l.messageBody, l.errorMessage, l.providerMessageId].join(' ').toLowerCase().includes(q);
      const matchStatus = !statusFilter || l.status === statusFilter;
      return matchQ && matchStatus;
    });
  }, [whatsappLogs, search, statusFilter]);

  const handleOpenContribView = async (item: ContributionRecord) => {
    try {
      const full = await getContribution(item.id);
      setViewContrib(full);
    } catch {
      setViewContrib(item);
    }
  };

  const handleRetryEmail = async (item: ContributionRecord) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await retryThankYouEmail(item.id);
      setContributions((cur) => cur.map((c) => (c.id === updated.id ? updated : c)));
      const logsRes = await listDonorEmails();
      setEmailLogs(logsRes.items);
      notifyModule(updated.emailDispatch?.detail || `Email status: ${updated.thankYouEmailStatus}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send thank-you email.');
    } finally {
      setSaving(false);
    }
  };

  const handleRetryWhatsapp = async (item: ContributionRecord) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await retryThankYouWhatsapp(item.id);
      setContributions((cur) => cur.map((c) => (c.id === updated.id ? updated : c)));
      const logsRes = await listDonorWhatsappLogs();
      setWhatsappLogs(logsRes.items);
      notifyModule(updated.whatsappDispatch?.detail || `WhatsApp status: ${updated.thankYouWhatsappStatus}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send WhatsApp notification.');
    } finally {
      setSaving(false);
    }
  };

  const openCreateDonationModal = () => {
    setFormError(null);
    setContribDonationType('Monetary');
    setContribDonorMode('existing');
    setContribDonorId('');
    setContribDonorName('');
    setContribDonorEmail('');
    setContribDonorPhone('');
    setContribWhatsappOptIn(false);
    setContribDeliveryMode('Drop-off');
    setContribPickupAddress('');
    setMaterialRows([EMPTY_MATERIAL_ROW()]);
    setContribCampaignId('');
    setSelectedStreamGroup('Public & Small');
    setShowContribModal({ mode: 'create' });
  };

  const openEditDonationModal = (c: ContributionRecord) => {
    setFormError(null);
    setContribDonationType(c.donationType || 'Monetary');
    setContribDonorMode('existing');
    setContribDonorId(c.donorId);
    setContribDonorName(c.donorName || '');
    setContribDonorEmail(c.donorEmail || '');
    setContribDonorPhone(c.donorPhone || '');
    setContribWhatsappOptIn(Boolean(c.whatsappOptIn));
    setContribDeliveryMode(c.deliveryMode || 'Not Applicable');
    setContribPickupAddress(c.pickupAddress || '');
    setMaterialRows(c.materialItems && c.materialItems.length > 0 ? c.materialItems : [EMPTY_MATERIAL_ROW()]);
    setContribCampaignId(c.campaignId || '');
    setSelectedStreamGroup(c.streamGroup || 'Public & Small');
    setShowContribModal({ mode: 'edit', item: c });
  };

  const tabs: { id: FundingTab; label: string; count: number; icon: React.ReactNode }[] = [
    { id: 'ordinary', label: 'Donations (Cash & Material)', count: contributions.length, icon: <CircleDollarSign size={15} /> },
    { id: 'international-csr', label: 'International CSR', count: intlCsr.length, icon: <Globe2 size={15} /> },
    { id: 'foreign-grants', label: 'Foreign Grants', count: foreignGrants.length, icon: <ShieldCheck size={15} /> },
    { id: 'ngo-grants', label: 'NGO Grants', count: ngoGrants.length, icon: <Building2 size={15} /> },
    { id: 'government-grants', label: 'Government Grants', count: govGrants.length, icon: <Landmark size={15} /> },
    { id: 'email-logs', label: 'Email & WhatsApp Logs', count: emailLogs.length + whatsappLogs.length, icon: <Mail size={15} /> },
  ];

  const receivedOrdinaryInr = contributions
    .filter((c) => c.status === 'Received' && c.currency === 'INR' && (c.donationType || 'Monetary') !== 'Material')
    .reduce((s, c) => s + Number(c.amount), 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-title">Donations, Material Goods &amp; Grants</h1>
          <p className="page-subtitle">
            Record monetary &amp; material donations with automated Email + WhatsApp acknowledgements alongside International CSR, Foreign, NGO &amp; Government grants
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          {activeTab === 'ordinary' && (
            <button type="button" className="btn-primary text-sm" onClick={openCreateDonationModal}>
              <Plus size={15} /> Record Donation
            </button>
          )}
          {activeTab === 'international-csr' && (
            <button
              type="button"
              className="btn-primary text-sm"
              onClick={() => {
                setFormError(null);
                setShowCsrModal({ mode: 'create' });
              }}
            >
              <Plus size={15} /> Add International CSR
            </button>
          )}
          {activeTab === 'foreign-grants' && (
            <button
              type="button"
              className="btn-primary text-sm"
              onClick={() => {
                setFormError(null);
                setShowForeignModal({ mode: 'create' });
              }}
            >
              <Plus size={15} /> Add Foreign Grant
            </button>
          )}
          {activeTab === 'ngo-grants' && (
            <button
              type="button"
              className="btn-primary text-sm"
              onClick={() => {
                setFormError(null);
                setShowNgoModal({ mode: 'create' });
              }}
            >
              <Plus size={15} /> Add NGO Grant
            </button>
          )}
          {activeTab === 'government-grants' && (
            <button
              type="button"
              className="btn-primary text-sm"
              onClick={() => {
                setFormError(null);
                setShowGovModal({ mode: 'create' });
              }}
            >
              <Plus size={15} /> Add Government Grant
            </button>
          )}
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

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => switchTab(tab.id)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === tab.id ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-teal-50'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          icon={<CircleDollarSign size={18} />}
          label="Ordinary Donations (INR Received)"
          value={formatMoney(receivedOrdinaryInr, 'INR')}
          sub={`${contributions.filter((c) => c.status === 'Received').length} received`}
          tone="teal"
        />
        <StatCard
          icon={<Globe2 size={18} />}
          label="International CSR Records"
          value={String(intlCsr.length)}
          sub={`${intlCsr.filter((x) => x.approvalStatus === 'Approved').length} approved`}
          tone="blue"
        />
        <StatCard
          icon={<ShieldCheck size={18} />}
          label="Foreign Grants"
          value={String(foreignGrants.length)}
          sub={`${foreignGrants.filter((x) => x.complianceStatus === 'FCRA Verified' || x.complianceStatus === 'Cleared').length} compliant`}
          tone="purple"
        />
        <StatCard
          icon={<CheckCircle2 size={18} />}
          label="NGO &amp; Government Grants"
          value={String(ngoGrants.length + govGrants.length)}
          sub={`${ngoGrants.length} NGO · ${govGrants.length} Govt`}
          tone="green"
        />
      </div>

      <div className="card">
        <div className="card-body flex flex-wrap items-center gap-3">
          <div className="search-control flex items-center gap-2.5 flex-1 min-w-[260px]">
            <Search size={15} className="shrink-0 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-transparent text-sm outline-none"
              placeholder="Search by organisation, donor, reference/sanction number, country, or purpose"
            />
          </div>

          {activeTab === 'ordinary' && (
            <>
              <select
                value={donationTypeFilter}
                onChange={(e) => setDonationTypeFilter(e.target.value)}
                className="form-input !w-auto min-w-[140px]"
              >
                <option value="">All types</option>
                <option value="Monetary">Monetary</option>
                <option value="Material">Material</option>
              </select>
              <select
                value={materialCatFilter}
                onChange={(e) => setMaterialCatFilter(e.target.value)}
                className="form-input !w-auto min-w-[170px]"
              >
                <option value="">All material categories</option>
                {Object.keys(catalog.categories).map((cat) => (
                  <option key={cat}>{cat}</option>
                ))}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input !w-auto min-w-[140px]">
                <option value="">All statuses</option>
                {CONTRIBUTION_STATUS_OPTIONS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Date from"
                value={dateFromFilter}
                onChange={(e) => setDateFromFilter(e.target.value)}
                className="form-input !w-auto"
                title="From Date"
              />
              <input
                type="date"
                aria-label="Date to"
                value={dateToFilter}
                onChange={(e) => setDateToFilter(e.target.value)}
                className="form-input !w-auto"
                title="To Date"
              />
            </>
          )}

          {(activeTab === 'international-csr' || activeTab === 'foreign-grants') && (
            <>
              <select value={currencyFilter} onChange={(e) => setCurrencyFilter(e.target.value)} className="form-input !w-auto min-w-[130px]">
                <option value="">All currencies</option>
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select value={complianceFilter} onChange={(e) => setComplianceFilter(e.target.value)} className="form-input !w-auto min-w-[180px]">
                <option value="">All compliance</option>
                {COMPLIANCE_OPTIONS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input !w-auto min-w-[160px]">
                <option value="">All approval/grant status</option>
                {(activeTab === 'international-csr' ? CSR_APPROVAL_OPTIONS : FOREIGN_STATUS_OPTIONS).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </>
          )}

          {activeTab === 'ngo-grants' && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input !w-auto min-w-[160px]">
              <option value="">All grant statuses</option>
              {NGO_STATUS_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}

          {activeTab === 'government-grants' && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input !w-auto min-w-[160px]">
              <option value="">All grant statuses</option>
              {GOV_STATUS_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}

          {activeTab === 'email-logs' && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input !w-auto min-w-[150px]">
              <option value="">All delivery states</option>
              {['Sent', 'Failed', 'Skipped'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}

          {activeTab !== 'email-logs' && (
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as typeof sortOrder)}
              className="form-input !w-auto min-w-[155px]"
            >
              <option value="date_desc">Date: Newest first</option>
              <option value="date_asc">Date: Oldest first</option>
              <option value="amt_desc">Amount: High to Low</option>
              <option value="amt_asc">Amount: Low to High</option>
            </select>
          )}
        </div>
      </div>

      {activeTab === 'ordinary' && (
        <div className="card">
          <SectionHeader
            title={`Donations (${filteredContribs.length})`}
            subtitle="Thank-you Emails &amp; WhatsApp Business messages trigger automatically in the background when status is 'Received'"
            actions={
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => {
                  downloadCsv('donations-register.csv', [
                    ['Donor', 'Email', 'Phone', 'Type', 'Category / Items', 'Amount', 'Currency', 'Date', 'Status', 'Reference', 'Email Status', 'WhatsApp Status'],
                    ...filteredContribs.map((c) => [
                      c.donorName,
                      c.donorEmail ?? '',
                      c.donorPhone ?? '',
                      c.donationType ?? 'Monetary',
                      c.donationType === 'Material' ? formatMaterialSummary(c.materialItems) : c.category,
                      c.amount,
                      c.currency,
                      c.contributedOn,
                      c.status,
                      c.transactionReference ?? c.receiptNumber ?? '',
                      c.thankYouEmailStatus,
                      c.thankYouWhatsappStatus ?? 'Not Sent',
                    ]),
                  ]);
                  notifyModule('Donations CSV exported');
                }}
              >
                <Download size={13} /> Export CSV
              </button>
            }
          />
          <div className="card-body overflow-x-auto">
            <table className="data-table min-w-[1060px] w-full">
              <thead>
                <tr>
                  <th>Donor</th>
                  <th>Type &amp; Details</th>
                  <th>Amount / Qty</th>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Status</th>
                  <th>Email</th>
                  <th>WhatsApp</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredContribs.map((c) => {
                  const isMaterial = c.donationType === 'Material';
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="font-semibold text-slate-800">{c.donorName}</div>
                        <div className="text-xs text-slate-500">{c.donorEmail || 'No email'}</div>
                        {c.donorPhone && (
                          <div className="text-[11px] text-slate-400">
                            {c.donorPhone} {c.whatsappOptIn ? '· WA Opt-In' : ''}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <span className={`badge ${isMaterial ? 'badge-blue' : 'badge-teal'}`}>
                            {isMaterial ? 'Material' : 'Monetary'}
                          </span>
                          <span className="text-xs font-medium text-slate-700">{c.category}</span>
                        </div>
                        {isMaterial ? (
                          <div className="text-[11px] text-slate-500 mt-1 max-w-[260px]">
                            {formatMaterialSummary(c.materialItems)}
                            {c.deliveryMode && c.deliveryMode !== 'Not Applicable' && ` · ${c.deliveryMode}`}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">{c.streamGroup}</div>
                        )}
                      </td>
                      <td className="font-bold text-teal-700">
                        {isMaterial ? (
                          <span>
                            {c.materialItems?.length ?? 0} item(s)
                            {Number(c.amount) > 0 && (
                              <span className="block text-[11px] font-normal text-slate-500">
                                Est. {formatMoney(c.amount, c.currency)}
                              </span>
                            )}
                          </span>
                        ) : (
                          formatMoney(c.amount, c.currency)
                        )}
                      </td>
                      <td className="text-xs text-slate-600">{formatDateShort(c.contributedOn)}</td>
                      <td className="text-xs font-mono text-slate-600">{c.transactionReference || c.receiptNumber || '—'}</td>
                      <td>
                        <StatusBadge label={c.status} tone={statusToneFor(c.status)} />
                      </td>
                      <td>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge label={c.thankYouEmailStatus} tone={statusToneFor(c.thankYouEmailStatus)} />
                          {c.thankYouEmailStatus === 'Failed' && c.thankYouLastError && (
                            <span className="text-[10px] text-rose-600 max-w-[150px] truncate" title={c.thankYouLastError}>
                              {c.thankYouLastError}
                            </span>
                          )}
                          {c.status === 'Received' && c.thankYouEmailStatus !== 'Sent' && c.donorEmail && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                              onClick={() => void handleRetryEmail(c)}
                              disabled={saving}
                            >
                              <RotateCw size={11} /> Retry
                            </button>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge
                            label={c.thankYouWhatsappStatus || 'Not Sent'}
                            tone={statusToneFor(c.thankYouWhatsappStatus || 'Not Sent')}
                          />
                          {c.thankYouWhatsappStatus === 'Failed' && c.thankYouWhatsappLastError && (
                            <span className="text-[10px] text-rose-600 max-w-[150px] truncate" title={c.thankYouWhatsappLastError}>
                              {c.thankYouWhatsappLastError}
                            </span>
                          )}
                          {c.status === 'Received' &&
                            c.thankYouWhatsappStatus !== 'Sent' &&
                            c.whatsappOptIn &&
                            c.donorPhone && (
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                                onClick={() => void handleRetryWhatsapp(c)}
                                disabled={saving}
                              >
                                <RotateCw size={11} /> Retry WA
                              </button>
                            )}
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <button type="button" className="p-1 text-slate-400 hover:text-blue-600" title="View" onClick={() => void handleOpenContribView(c)}>
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-teal-600"
                            title="Edit"
                            onClick={() => openEditDonationModal(c)}
                          >
                            <Edit size={14} />
                          </button>
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Delete"
                            onClick={() =>
                              setConfirmDelete({
                                title: 'Delete Donation',
                                message: `Delete ${isMaterial ? 'material' : ''} donation from ${c.donorName}?`,
                                onConfirm: async () => {
                                  await deleteContribution(c.id);
                                  setContributions((cur) => cur.filter((x) => x.id !== c.id));
                                  notifyModule('Donation deleted');
                                },
                              })
                            }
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
            {!loading && filteredContribs.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">No donations match your filters.</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'international-csr' && (
        <div className="card">
          <SectionHeader
            title={`International CSR Contributions (${filteredCsr.length})`}
            subtitle="Track cross-border corporate social responsibility funds, currencies, and FCRA/compliance status"
            actions={
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => {
                  downloadCsv('international-csr.csv', [
                    ['Organisation', 'Contributor', 'Country', 'Amount', 'Currency', 'INR Eq', 'Date', 'Reference', 'Compliance', 'Approval'],
                    ...filteredCsr.map((r) => [
                      r.organisationName,
                      r.contributorName,
                      r.country,
                      r.amount,
                      r.currency,
                      r.inrEquivalent ?? '',
                      r.contributionDate,
                      r.referenceNumber ?? '',
                      r.complianceStatus,
                      r.approvalStatus,
                    ]),
                  ]);
                  notifyModule('International CSR CSV exported');
                }}
              >
                <Download size={13} /> Export CSV
              </button>
            }
          />
          <div className="card-body overflow-x-auto">
            <table className="data-table min-w-[960px] w-full">
              <thead>
                <tr>
                  <th>Organisation &amp; Contributor</th>
                  <th>Country</th>
                  <th>Amount</th>
                  <th>Date</th>
                  <th>Reference / Agreement</th>
                  <th>Compliance</th>
                  <th>Approval</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCsr.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="font-semibold text-slate-800">{r.organisationName}</div>
                      <div className="text-xs text-slate-500">{r.contributorName}</div>
                    </td>
                    <td>{r.country || '—'}</td>
                    <td>
                      <div className="font-bold text-teal-700">{formatMoney(r.amount, r.currency)}</div>
                      {r.inrEquivalent != null && <div className="text-[11px] text-slate-400">≈ {formatMoney(r.inrEquivalent, 'INR')}</div>}
                    </td>
                    <td className="text-xs text-slate-600">{formatDateShort(r.contributionDate)}</td>
                    <td className="text-xs font-mono text-slate-600">{r.referenceNumber || r.agreementNumber || '—'}</td>
                    <td>
                      <StatusBadge label={r.complianceStatus} tone={statusToneFor(r.complianceStatus)} />
                    </td>
                    <td>
                      <StatusBadge label={r.approvalStatus} tone={statusToneFor(r.approvalStatus)} />
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="p-1 text-slate-400 hover:text-blue-600" title="View" onClick={() => setViewCsr(r)}>
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-teal-600"
                          title="Edit"
                          onClick={() => {
                            setFormError(null);
                            setShowCsrModal({ mode: 'edit', item: r });
                          }}
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Delete"
                          onClick={() =>
                            setConfirmDelete({
                              title: 'Delete International CSR Record',
                              message: `Delete International CSR record for "${r.organisationName}"?`,
                              onConfirm: async () => {
                                await deleteInternationalCsr(r.id);
                                setIntlCsr((cur) => cur.filter((x) => x.id !== r.id));
                                notifyModule('International CSR record deleted');
                              },
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && filteredCsr.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">No International CSR records match your filters.</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'foreign-grants' && (
        <div className="card">
          <SectionHeader
            title={`Foreign Grants (${filteredForeign.length})`}
            subtitle="Distinct foreign grant funding with multi-currency tracking, eligibility & compliance review"
            actions={
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => {
                  downloadCsv('foreign-grants.csv', [
                    ['Funding Organisation', 'Country', 'Amount', 'Currency', 'INR Eq', 'Grant Date', 'Reference', 'Compliance', 'Grant Status'],
                    ...filteredForeign.map((r) => [
                      r.fundingOrganisation,
                      r.country,
                      r.amount,
                      r.currency,
                      r.inrEquivalent ?? '',
                      r.grantDate,
                      r.referenceNumber ?? '',
                      r.complianceStatus,
                      r.grantStatus,
                    ]),
                  ]);
                  notifyModule('Foreign Grants CSV exported');
                }}
              >
                <Download size={13} /> Export CSV
              </button>
            }
          />
          <div className="card-body overflow-x-auto">
            <table className="data-table min-w-[960px] w-full">
              <thead>
                <tr>
                  <th>Funding Organisation</th>
                  <th>Country</th>
                  <th>Amount</th>
                  <th>Grant Date</th>
                  <th>Reference / Agreement</th>
                  <th>Compliance</th>
                  <th>Grant Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredForeign.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="font-semibold text-slate-800">{r.fundingOrganisation}</div>
                      <div className="text-xs text-slate-500">{r.purpose || '—'}</div>
                    </td>
                    <td>{r.country || '—'}</td>
                    <td>
                      <div className="font-bold text-teal-700">{formatMoney(r.amount, r.currency)}</div>
                      {r.inrEquivalent != null && <div className="text-[11px] text-slate-400">≈ {formatMoney(r.inrEquivalent, 'INR')}</div>}
                    </td>
                    <td className="text-xs text-slate-600">{formatDateShort(r.grantDate)}</td>
                    <td className="text-xs font-mono text-slate-600">{r.referenceNumber || r.agreementNumber || '—'}</td>
                    <td>
                      <StatusBadge label={r.complianceStatus} tone={statusToneFor(r.complianceStatus)} />
                    </td>
                    <td>
                      <StatusBadge label={r.grantStatus} tone={statusToneFor(r.grantStatus)} />
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="p-1 text-slate-400 hover:text-blue-600" title="View" onClick={() => setViewForeign(r)}>
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-teal-600"
                          title="Edit"
                          onClick={() => {
                            setFormError(null);
                            setShowForeignModal({ mode: 'edit', item: r });
                          }}
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Delete"
                          onClick={() =>
                            setConfirmDelete({
                              title: 'Delete Foreign Grant',
                              message: `Delete Foreign Grant from "${r.fundingOrganisation}"?`,
                              onConfirm: async () => {
                                await deleteForeignGrant(r.id);
                                setForeignGrants((cur) => cur.filter((x) => x.id !== r.id));
                                notifyModule('Foreign grant deleted');
                              },
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && filteredForeign.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">No Foreign Grants match your filters.</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'ngo-grants' && (
        <div className="card">
          <SectionHeader
            title={`NGO Grants (${filteredNgo.length})`}
            subtitle="Grants received from partner NGOs, trusts, and domestic philanthropic foundations"
            actions={
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => {
                  downloadCsv('ngo-grants.csv', [
                    ['NGO / Organisation', 'Contact', 'Amount', 'Currency', 'Date', 'Reference', 'Status', 'Purpose'],
                    ...filteredNgo.map((r) => [
                      r.ngoName,
                      r.contactPerson,
                      r.grantAmount,
                      r.currency,
                      r.grantDate,
                      r.referenceNumber ?? '',
                      r.grantStatus,
                      r.purpose,
                    ]),
                  ]);
                  notifyModule('NGO Grants CSV exported');
                }}
              >
                <Download size={13} /> Export CSV
              </button>
            }
          />
          <div className="card-body overflow-x-auto">
            <table className="data-table min-w-[900px] w-full">
              <thead>
                <tr>
                  <th>NGO / Funding Organisation</th>
                  <th>Contact</th>
                  <th>Grant Amount</th>
                  <th>Grant Date</th>
                  <th>Reference</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredNgo.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="font-semibold text-slate-800">{r.ngoName}</div>
                      <div className="text-xs text-slate-500">{r.purpose || '—'}</div>
                    </td>
                    <td className="text-xs text-slate-600">
                      <div>{r.contactPerson || '—'}</div>
                      <div className="text-slate-400">{r.contactEmail || r.contactPhone || ''}</div>
                    </td>
                    <td className="font-bold text-teal-700">{formatMoney(r.grantAmount, r.currency)}</td>
                    <td className="text-xs text-slate-600">{formatDateShort(r.grantDate)}</td>
                    <td className="text-xs font-mono text-slate-600">{r.referenceNumber || '—'}</td>
                    <td>
                      <StatusBadge label={r.grantStatus} tone={statusToneFor(r.grantStatus)} />
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="p-1 text-slate-400 hover:text-blue-600" title="View" onClick={() => setViewNgo(r)}>
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-teal-600"
                          title="Edit"
                          onClick={() => {
                            setFormError(null);
                            setShowNgoModal({ mode: 'edit', item: r });
                          }}
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Delete"
                          onClick={() =>
                            setConfirmDelete({
                              title: 'Delete NGO Grant',
                              message: `Delete NGO Grant from "${r.ngoName}"?`,
                              onConfirm: async () => {
                                await deleteNgoGrant(r.id);
                                setNgoGrants((cur) => cur.filter((x) => x.id !== r.id));
                                notifyModule('NGO grant deleted');
                              },
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && filteredNgo.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">No NGO Grants match your filters.</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'government-grants' && (
        <div className="card">
          <SectionHeader
            title={`Government Grants (${filteredGov.length})`}
            subtitle="Central/state department sanctions, schemes, approval & disbursement milestones"
            actions={
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => {
                  downloadCsv('government-grants.csv', [
                    ['Department', 'Scheme', 'Amount', 'Currency', 'Sanction No', 'Approval Date', 'Disbursement Date', 'Status'],
                    ...filteredGov.map((r) => [
                      r.departmentName,
                      r.schemeName,
                      r.grantAmount,
                      r.currency,
                      r.sanctionNumber ?? '',
                      r.approvalDate ?? '',
                      r.disbursementDate ?? '',
                      r.grantStatus,
                    ]),
                  ]);
                  notifyModule('Government Grants CSV exported');
                }}
              >
                <Download size={13} /> Export CSV
              </button>
            }
          />
          <div className="card-body overflow-x-auto">
            <table className="data-table min-w-[960px] w-full">
              <thead>
                <tr>
                  <th>Department / Authority</th>
                  <th>Scheme / Programme</th>
                  <th>Grant Amount</th>
                  <th>Sanction No.</th>
                  <th>Approval / Disbursement</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGov.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="font-semibold text-slate-800">{r.departmentName}</div>
                      <div className="text-xs text-slate-500">{r.purpose || '—'}</div>
                    </td>
                    <td className="font-medium text-slate-700">{r.schemeName}</td>
                    <td className="font-bold text-teal-700">{formatMoney(r.grantAmount, r.currency)}</td>
                    <td className="text-xs font-mono text-slate-600">{r.sanctionNumber || '—'}</td>
                    <td className="text-xs text-slate-600">
                      <div>Appr: {formatDateShort(r.approvalDate)}</div>
                      <div>Disb: {formatDateShort(r.disbursementDate)}</div>
                    </td>
                    <td>
                      <StatusBadge label={r.grantStatus} tone={statusToneFor(r.grantStatus)} />
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="p-1 text-slate-400 hover:text-blue-600" title="View" onClick={() => setViewGov(r)}>
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-teal-600"
                          title="Edit"
                          onClick={() => {
                            setFormError(null);
                            setShowGovModal({ mode: 'edit', item: r });
                          }}
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          type="button"
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Delete"
                          onClick={() =>
                            setConfirmDelete({
                              title: 'Delete Government Grant',
                              message: `Delete Government Grant "${r.schemeName}" from ${r.departmentName}?`,
                              onConfirm: async () => {
                                await deleteGovernmentGrant(r.id);
                                setGovGrants((cur) => cur.filter((x) => x.id !== r.id));
                                notifyModule('Government grant deleted');
                              },
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && filteredGov.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">No Government Grants match your filters.</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'email-logs' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {([
              ['all', `All Channels (${filteredEmails.length + filteredWhatsappLogs.length})`],
              ['email', `Email Logs (${filteredEmails.length})`],
              ['whatsapp', `WhatsApp Business Logs (${filteredWhatsappLogs.length})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLogChannelTab(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  logChannelTab === key ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {(logChannelTab === 'all' || logChannelTab === 'email') && (
            <div className="card">
              <SectionHeader
                title={`Automated Thank-You Email Logs (${filteredEmails.length})`}
                subtitle="Email delivery audit, timestamps, duplicate-send protection, and error tracking"
                actions={<Mail size={16} className="text-teal-600" />}
              />
              <div className="card-body overflow-x-auto">
                <table className="data-table min-w-[880px] w-full">
                  <thead>
                    <tr>
                      <th>Recipient</th>
                      <th>Subject</th>
                      <th>Status</th>
                      <th>Attempt</th>
                      <th>Sent / Attempted At</th>
                      <th>Details / Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmails.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <div className="font-semibold text-slate-800">{l.recipientName}</div>
                          <div className="text-xs text-slate-500">{l.recipientEmail || '—'}</div>
                        </td>
                        <td className="text-xs text-slate-700">{l.subject}</td>
                        <td>
                          <StatusBadge label={l.status} tone={statusToneFor(l.status)} />
                        </td>
                        <td className="text-xs text-slate-600">#{l.attemptNumber}</td>
                        <td className="text-xs text-slate-600">{formatDateShort(l.sentAt || l.createdAt)}</td>
                        <td className="text-xs text-rose-600 max-w-[260px] break-words">{l.errorMessage || 'Delivered cleanly'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!loading && filteredEmails.length === 0 && (
                  <div className="py-6 text-center text-sm text-slate-500">No email logs recorded yet.</div>
                )}
              </div>
            </div>
          )}

          {(logChannelTab === 'all' || logChannelTab === 'whatsapp') && (
            <div className="card">
              <SectionHeader
                title={`Automated WhatsApp Business Logs (${filteredWhatsappLogs.length})`}
                subtitle="Official WhatsApp Cloud / Twilio API dispatches, opt-in checks, message IDs, and retry tracking"
                actions={<MessageSquare size={16} className="text-teal-600" />}
              />
              <div className="card-body overflow-x-auto">
                <table className="data-table min-w-[920px] w-full">
                  <thead>
                    <tr>
                      <th>Recipient</th>
                      <th>Provider &amp; Message ID</th>
                      <th>Status</th>
                      <th>Attempt</th>
                      <th>Sent / Attempted At</th>
                      <th>Message / Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWhatsappLogs.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <div className="font-semibold text-slate-800">{l.recipientName}</div>
                          <div className="text-xs text-slate-500">{l.recipientPhone || 'No number / skipped'}</div>
                        </td>
                        <td className="text-xs text-slate-700">
                          <span className="font-semibold">{l.provider}</span>
                          {l.providerMessageId && (
                            <div className="font-mono text-[10px] text-slate-400 truncate max-w-[160px]" title={l.providerMessageId}>
                              {l.providerMessageId}
                            </div>
                          )}
                        </td>
                        <td>
                          <StatusBadge label={l.status} tone={statusToneFor(l.status)} />
                        </td>
                        <td className="text-xs text-slate-600">#{l.attemptNumber}</td>
                        <td className="text-xs text-slate-600">{formatDateShort(l.sentAt || l.createdAt)}</td>
                        <td className="text-xs max-w-[300px]">
                          {l.errorMessage ? (
                            <span className="text-rose-600 break-words">{l.errorMessage}</span>
                          ) : (
                            <span className="text-slate-600 line-clamp-2" title={l.messageBody}>
                              {l.messageBody}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!loading && filteredWhatsappLogs.length === 0 && (
                  <div className="py-6 text-center text-sm text-slate-500">No WhatsApp logs recorded yet.</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {showContribModal && (
        <Dialog
          title={showContribModal.mode === 'create' ? 'Record Donation (Monetary or Material)' : 'Edit Donation'}
          onClose={() => setShowContribModal(null)}
          wide
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setFormError(null);
              const form = new FormData(e.currentTarget);
              const streamGroup = String(form.get('streamGroup') ?? selectedStreamGroup);
              const category = String(form.get('category') ?? 'Online Donations');
              const rawAmount = form.get('amount');
              const amount = rawAmount !== null && String(rawAmount).trim() !== '' ? Number(rawAmount) : 0;
              const currency = String(form.get('currency') ?? 'INR').toUpperCase();
              const contributedOn = String(form.get('contributedOn') ?? '');
              const status = String(form.get('status') ?? 'Received') as ContributionStatus;
              const paymentMethod = String(form.get('paymentMethod') ?? '').trim() || null;
              const transactionReference = String(form.get('transactionReference') ?? '').trim() || null;
              const receiptNumber = String(form.get('receiptNumber') ?? '').trim() || null;
              const notes = String(form.get('notes') ?? '').trim();

              if (contribDonorMode === 'existing' && !contribDonorId) {
                setFormError('Please select a donor or switch to New Donor.');
                return;
              }
              if (contribDonorMode === 'new' && !contribDonorName.trim()) {
                setFormError('Donor name is required.');
                return;
              }
              if (contribDonationType === 'Monetary' && (!amount || amount <= 0)) {
                setFormError('Please enter a valid positive donation amount.');
                return;
              }
              if (contribDonationType === 'Material') {
                if (materialRows.length === 0) {
                  setFormError('Add at least one material item.');
                  return;
                }
                for (const row of materialRows) {
                  if (!row.quantity || Number(row.quantity) <= 0) {
                    setFormError('Every material item must have a quantity greater than zero.');
                    return;
                  }
                  if (
                    (row.category === 'Other Materials' || row.subcategory.startsWith('Other ')) &&
                    !row.itemDetail.trim()
                  ) {
                    setFormError(`Please specify the item details for "${row.subcategory}".`);
                    return;
                  }
                }
                if (contribDeliveryMode === 'Pickup' && !contribPickupAddress.trim()) {
                  setFormError('Pickup address is required when Pickup is selected.');
                  return;
                }
              }

              setSaving(true);
              try {
                if (showContribModal.mode === 'create') {
                  const payload: Record<string, unknown> = {
                    donorId: contribDonorMode === 'existing' ? contribDonorId : null,
                    donorName: contribDonorName.trim() || null,
                    donorEmail: contribDonorEmail.trim() || null,
                    donorPhone: contribDonorPhone.trim() || null,
                    whatsappOptIn: contribWhatsappOptIn,
                    donationType: contribDonationType,
                    streamGroup: contribDonationType === 'Material' ? 'Material & In-Kind' : streamGroup,
                    category: contribDonationType === 'Material' ? '' : category,
                    amount,
                    currency,
                    contributedOn,
                    status,
                    paymentMethod: contribDonationType === 'Monetary' ? paymentMethod : null,
                    transactionReference,
                    receiptNumber,
                    deliveryMode: contribDonationType === 'Material' ? contribDeliveryMode : 'Not Applicable',
                    pickupAddress:
                      contribDonationType === 'Material' && contribDeliveryMode === 'Pickup'
                        ? contribPickupAddress.trim()
                        : '',
                    notes,
                    campaignId: contribCampaignId || null,
                    materialItems: contribDonationType === 'Material' ? materialRows : [],
                  };
                  const created = await createContribution(payload);
                  setContributions((cur) => [created, ...cur]);
                  if (contribDonorMode === 'new') {
                    const dRes = await listDonors();
                    setDonors(dRes.items);
                  }
                  notifyModule(
                    created.notificationsQueued
                      ? `Donation recorded (Ref: ${created.transactionReference}). Automated Email & WhatsApp queued.`
                      : `Donation saved (${created.status})`,
                  );
                  if (created.notificationsQueued) {
                    setTimeout(() => void refreshNotificationsQuietly(), 1500);
                    setTimeout(() => void refreshNotificationsQuietly(), 4000);
                  }
                } else if (showContribModal.item) {
                  const updated = await updateContribution(showContribModal.item.id, {
                    donorId: contribDonorId || showContribModal.item.donorId,
                    streamGroup,
                    category,
                    amount,
                    currency,
                    contributedOn,
                    status,
                    paymentMethod,
                    transactionReference,
                    receiptNumber,
                    deliveryMode: contribDonationType === 'Material' ? contribDeliveryMode : 'Not Applicable',
                    pickupAddress: contribDeliveryMode === 'Pickup' ? contribPickupAddress.trim() : '',
                    campaignId: contribCampaignId || null,
                    notes,
                  });
                  setContributions((cur) => cur.map((x) => (x.id === updated.id ? updated : x)));
                  notifyModule(
                    updated.notificationsQueued
                      ? 'Donation updated. Automated Email & WhatsApp notifications queued.'
                      : 'Donation updated',
                  );
                  if (updated.notificationsQueued) {
                    setTimeout(() => void refreshNotificationsQuietly(), 1500);
                  }
                }
                setShowContribModal(null);
              } catch (err) {
                setFormError(err instanceof Error ? err.message : 'Unable to save donation.');
              } finally {
                setSaving(false);
              }
            }}
          >
            {formError && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}

            <div className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">
              When status is <strong>Received</strong>, the backend automatically sends both a personalised Thank-You Email
              and a WhatsApp Business message (for opted-in numbers) in the background.
            </div>

            {showContribModal.mode === 'create' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setContribDonationType('Monetary')}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                    contribDonationType === 'Monetary'
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <CircleDollarSign size={15} /> Monetary Donation
                </button>
                <button
                  type="button"
                  onClick={() => setContribDonationType('Material')}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                    contribDonationType === 'Material'
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Package size={15} /> Material Donation
                </button>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Donor Details &amp; Notification Consent</span>
                {showContribModal.mode === 'create' && (
                  <div className="flex gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setContribDonorMode('existing')}
                      className={`rounded-md px-2.5 py-1 font-semibold ${
                        contribDonorMode === 'existing' ? 'bg-slate-800 text-white' : 'bg-white border text-slate-600'
                      }`}
                    >
                      Existing Donor
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setContribDonorMode('new');
                        setContribDonorId('');
                        setContribDonorName('');
                        setContribDonorEmail('');
                        setContribDonorPhone('');
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold ${
                        contribDonorMode === 'new' ? 'bg-slate-800 text-white' : 'bg-white border text-slate-600'
                      }`}
                    >
                      + New Donor
                    </button>
                  </div>
                )}
              </div>

              {contribDonorMode === 'existing' ? (
                <div className="space-y-1">
                  <label className="form-label">
                    Select Registered Donor
                    <select
                      required
                      className="form-input mt-1"
                      value={contribDonorId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setContribDonorId(id);
                        const picked = donors.find((d) => d.id === id);
                        if (picked) {
                          setContribDonorName(picked.displayName);
                          setContribDonorEmail(picked.email ?? '');
                          setContribDonorPhone(picked.phone ?? '');
                          setContribWhatsappOptIn(Boolean(picked.whatsappOptIn));
                        }
                      }}
                    >
                      <option value="">
                        {donors.length === 0 ? 'No donors loaded yet…' : 'Select donor from directory…'}
                      </option>
                      {donors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.displayName} ({d.email || 'no email'}{d.phone ? ` · ${d.phone}` : ''})
                        </option>
                      ))}
                    </select>
                  </label>
                  {donors.length === 0 && (
                    <div className="flex items-center justify-between text-[11px] text-amber-700">
                      <span>No donors found in list.</span>
                      <button
                        type="button"
                        className="font-semibold underline"
                        onClick={() => void listDonors().then((res) => setDonors(res.items))}
                      >
                        Reload Donors
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <label className="form-label">
                  Donor Full Name *
                  <input
                    required
                    value={contribDonorName}
                    onChange={(e) => setContribDonorName(e.target.value)}
                    className="form-input mt-1"
                    placeholder="e.g. Asha Nair or Sparsh Foundation"
                  />
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="form-label">
                  Donor Email (Thank-You Receipt)
                  <input
                    type="email"
                    maxLength={254}
                    value={contribDonorEmail}
                    onChange={(e) => setContribDonorEmail(e.target.value)}
                    className="form-input mt-1"
                    placeholder="donor@example.org"
                  />
                </label>
                <label className="form-label">
                  WhatsApp / Mobile Number
                  <input
                    value={contribDonorPhone}
                    onChange={(e) => setContribDonorPhone(e.target.value)}
                    className="form-input mt-1"
                    placeholder="+91 98765 43210"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={contribWhatsappOptIn}
                  onChange={(e) => setContribWhatsappOptIn(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>Donor has provided WhatsApp opt-in consent for automated thank-you messages</span>
              </label>
            </div>

            {contribDonationType === 'Monetary' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="form-label">
                    Stream Group
                    <select
                      name="streamGroup"
                      className="form-input mt-1"
                      value={selectedStreamGroup}
                      onChange={(e) => setSelectedStreamGroup(e.target.value)}
                    >
                      {Object.keys(ORDINARY_GROUPS).map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </label>
                  <label className="form-label">
                    Category
                    <select
                      name="category"
                      className="form-input mt-1"
                      defaultValue={showContribModal.item?.category ?? ORDINARY_GROUPS[selectedStreamGroup][0]}
                    >
                      {(ORDINARY_GROUPS[selectedStreamGroup] ?? []).map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <label className="form-label">
                    Amount *
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="1"
                      name="amount"
                      className="form-input mt-1"
                      defaultValue={showContribModal.item?.amount ?? ''}
                      placeholder="25000"
                    />
                  </label>
                  <label className="form-label">
                    Currency
                    <select name="currency" className="form-input mt-1" defaultValue={showContribModal.item?.currency ?? 'INR'}>
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="form-label">
                    Status
                    <select name="status" className="form-input mt-1" defaultValue={showContribModal.item?.status ?? 'Received'}>
                      {CONTRIBUTION_STATUS_OPTIONS.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Material Items ({materialRows.length})</div>
                    <div className="text-[11px] text-slate-400">Add one or more donated material items across categories</div>
                  </div>
                  {showContribModal.mode === 'create' && (
                    <button
                      type="button"
                      className="btn-secondary !py-1.5 text-xs"
                      onClick={() => setMaterialRows((cur) => [...cur, EMPTY_MATERIAL_ROW()])}
                    >
                      <Plus size={13} /> Add Item
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
                  {materialRows.map((row, idx) => {
                    const catSpec = catalog.categories[row.category] ?? FALLBACK_CATALOG.categories.Clothes;
                    const subOptions = catSpec?.subcategories ?? [];
                    const dalVarieties = catSpec?.subVarieties?.[row.subcategory] ?? [];
                    const needsCustomText = row.category === 'Other Materials' || row.subcategory.startsWith('Other ');
                    return (
                      <div key={idx} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                          <span>Item #{idx + 1}</span>
                          {showContribModal.mode === 'create' && materialRows.length > 1 && (
                            <button
                              type="button"
                              className="text-rose-600 hover:underline"
                              onClick={() => setMaterialRows((cur) => cur.filter((_, i) => i !== idx))}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="form-label">
                            Material Category *
                            <select
                              value={row.category}
                              disabled={showContribModal.mode === 'edit'}
                              onChange={(e) => {
                                const nextCat = e.target.value;
                                const spec = catalog.categories[nextCat] ?? FALLBACK_CATALOG.categories['Other Materials'];
                                const nextSub = spec.subcategories[0] ?? 'Custom Material';
                                setMaterialRows((cur) =>
                                  cur.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          category: nextCat,
                                          subcategory: nextSub,
                                          itemDetail: nextSub === 'Pulses (Dal)' ? catalog.dalVarieties[0] : '',
                                          unit: spec.defaultUnit || 'pieces',
                                        }
                                      : r,
                                  ),
                                );
                              }}
                              className="form-input mt-1"
                            >
                              {Object.keys(catalog.categories).map((cat) => (
                                <option key={cat}>{cat}</option>
                              ))}
                            </select>
                          </label>
                          <label className="form-label">
                            Item / Subcategory *
                            <select
                              value={row.subcategory}
                              disabled={showContribModal.mode === 'edit'}
                              onChange={(e) => {
                                const nextSub = e.target.value;
                                setMaterialRows((cur) =>
                                  cur.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          subcategory: nextSub,
                                          itemDetail:
                                            nextSub === 'Pulses (Dal)'
                                              ? catalog.dalVarieties[0]
                                              : nextSub === 'Cooking Oil' || nextSub.includes('Oil')
                                                ? ''
                                                : '',
                                        }
                                      : r,
                                  ),
                                );
                              }}
                              className="form-input mt-1"
                            >
                              {subOptions.map((sub) => (
                                <option key={sub}>{sub}</option>
                              ))}
                            </select>
                          </label>
                        </div>

                        {dalVarieties.length > 0 && (
                          <label className="form-label">
                            Pulses (Dal) Variety *
                            <select
                              value={row.itemDetail || dalVarieties[0]}
                              disabled={showContribModal.mode === 'edit'}
                              onChange={(e) =>
                                setMaterialRows((cur) =>
                                  cur.map((r, i) => (i === idx ? { ...r, itemDetail: e.target.value } : r)),
                                )
                              }
                              className="form-input mt-1"
                            >
                              {dalVarieties.map((d) => (
                                <option key={d}>{d}</option>
                              ))}
                            </select>
                          </label>
                        )}

                        {needsCustomText && (
                          <label className="form-label">
                            Specify Material Item *
                            <input
                              required
                              disabled={showContribModal.mode === 'edit'}
                              value={row.itemDetail}
                              onChange={(e) =>
                                setMaterialRows((cur) =>
                                  cur.map((r, i) => (i === idx ? { ...r, itemDetail: e.target.value } : r)),
                                )
                              }
                              className="form-input mt-1"
                              placeholder="Enter exact item name or specification"
                            />
                          </label>
                        )}

                        <div className="grid grid-cols-3 gap-2.5">
                          <label className="form-label">
                            Quantity *
                            <input
                              required
                              disabled={showContribModal.mode === 'edit'}
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={row.quantity}
                              onChange={(e) =>
                                setMaterialRows((cur) =>
                                  cur.map((r, i) => (i === idx ? { ...r, quantity: Number(e.target.value) } : r)),
                                )
                              }
                              className="form-input mt-1"
                            />
                          </label>
                          <label className="form-label">
                            Unit *
                            <select
                              value={row.unit}
                              disabled={showContribModal.mode === 'edit'}
                              onChange={(e) =>
                                setMaterialRows((cur) =>
                                  cur.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r)),
                                )
                              }
                              className="form-input mt-1"
                            >
                              {catalog.units.map((u) => (
                                <option key={u}>{u}</option>
                              ))}
                            </select>
                          </label>
                          <label className="form-label">
                            Item Note
                            <input
                              disabled={showContribModal.mode === 'edit'}
                              value={row.notes ?? ''}
                              onChange={(e) =>
                                setMaterialRows((cur) =>
                                  cur.map((r, i) => (i === idx ? { ...r, notes: e.target.value } : r)),
                                )
                              }
                              className="form-input mt-1"
                              placeholder="e.g. New / sealed"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="form-label">
                    Delivery Preference *
                    <select
                      value={contribDeliveryMode}
                      onChange={(e) => setContribDeliveryMode(e.target.value as DeliveryMode)}
                      className="form-input mt-1"
                    >
                      <option value="Drop-off">Drop-off at NGO Center</option>
                      <option value="Pickup">Schedule NGO Pickup</option>
                    </select>
                  </label>
                  <label className="form-label">
                    Estimated Value (INR opt.)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      name="amount"
                      className="form-input mt-1"
                      defaultValue={showContribModal.item?.amount ?? 0}
                      placeholder="0"
                    />
                  </label>
                  <label className="form-label">
                    Status *
                    <select name="status" className="form-input mt-1" defaultValue={showContribModal.item?.status ?? 'Received'}>
                      {CONTRIBUTION_STATUS_OPTIONS.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>

                {contribDeliveryMode === 'Pickup' && (
                  <label className="form-label">
                    Pickup Address *
                    <textarea
                      required
                      value={contribPickupAddress}
                      onChange={(e) => setContribPickupAddress(e.target.value)}
                      className="form-input mt-1"
                      rows={2}
                      placeholder="Full pickup street address, landmark & pincode"
                    />
                  </label>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Donation Date
                <input
                  required
                  type="date"
                  name="contributedOn"
                  className="form-input mt-1"
                  defaultValue={showContribModal.item?.contributedOn ?? new Date().toISOString().slice(0, 10)}
                />
              </label>
              {contribDonationType === 'Monetary' ? (
                <label className="form-label">
                  Payment Method
                  <select
                    name="paymentMethod"
                    className="form-input mt-1"
                    defaultValue={showContribModal.item?.paymentMethod ?? 'UPI'}
                  >
                    <option>UPI</option>
                    <option>Bank Transfer / NEFT</option>
                    <option>Credit / Debit Card</option>
                    <option>Cheque</option>
                    <option>Cash</option>
                  </select>
                </label>
              ) : (
                <label className="form-label">
                  Reference ID (auto if blank)
                  <input
                    name="transactionReference"
                    className="form-input mt-1"
                    defaultValue={showContribModal.item?.transactionReference ?? ''}
                    placeholder="Auto-generated e.g. MAT-2026..."
                  />
                </label>
              )}
            </div>

            {contribDonationType === 'Monetary' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="form-label">
                  Transaction / Reference ID (auto if blank)
                  <input
                    name="transactionReference"
                    className="form-input mt-1"
                    defaultValue={showContribModal.item?.transactionReference ?? ''}
                    placeholder="e.g. TXN-2026-001"
                  />
                </label>
                <label className="form-label">
                  Receipt Number
                  <input
                    name="receiptNumber"
                    className="form-input mt-1"
                    defaultValue={showContribModal.item?.receiptNumber ?? ''}
                    placeholder="e.g. REC-80G-104"
                  />
                </label>
              </div>
            )}

            {campaigns.length > 0 && (
              <label className="form-label">
                Link to Fundraising Campaign (Optional)
                <select
                  className="form-input mt-1"
                  value={contribCampaignId}
                  onChange={(e) => setContribCampaignId(e.target.value)}
                >
                  <option value="">-- General NGO Donation (Not linked to a campaign) --</option>
                  {campaigns.map((camp) => (
                    <option key={camp.id} value={camp.id}>
                      {camp.name} ({camp.status}{camp.campaignCode ? ` · ${camp.campaignCode}` : ''})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="form-label">
              Additional Notes
              <textarea name="notes" className="form-input mt-1" rows={2} defaultValue={showContribModal.item?.notes ?? ''} />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              {saving ? 'Saving…' : showContribModal.mode === 'create' ? 'Save Donation & Trigger Notifications' : 'Update Donation'}
            </button>
          </form>
        </Dialog>
      )}

      {viewContrib && (
        <Dialog title="Donation &amp; Notification Details" onClose={() => setViewContrib(null)} wide>
          <DetailGrid
            rows={[
              ['Donation Type', viewContrib.donationType || 'Monetary'],
              ['Donor Name', viewContrib.donorName],
              ['Donor Email', viewContrib.donorEmail],
              ['WhatsApp / Phone', `${viewContrib.donorPhone || '—'}${viewContrib.whatsappOptIn ? ' (Opted In)' : ''}`],
              ['Amount', viewContrib.donationType === 'Material' ? `${viewContrib.materialItems?.length ?? 0} material item(s)` : formatMoney(viewContrib.amount, viewContrib.currency)],
              ['Status', <StatusBadge key="st" label={viewContrib.status} tone={statusToneFor(viewContrib.status)} />],
              ['Donation Date', formatDateShort(viewContrib.contributedOn)],
              ['Reference ID', viewContrib.transactionReference || viewContrib.receiptNumber],
              ...(viewContrib.donationType === 'Material'
                ? [
                    ['Delivery Mode', viewContrib.deliveryMode || 'Drop-off'] as [string, string],
                    ['Pickup Address', viewContrib.pickupAddress || '—'] as [string, string],
                  ]
                : []),
              [
                'Thank-You Email',
                <StatusBadge key="em" label={viewContrib.thankYouEmailStatus} tone={statusToneFor(viewContrib.thankYouEmailStatus)} />,
              ],
              [
                'WhatsApp Thank-You',
                <StatusBadge
                  key="wa"
                  label={viewContrib.thankYouWhatsappStatus || 'Not Sent'}
                  tone={statusToneFor(viewContrib.thankYouWhatsappStatus || 'Not Sent')}
                />,
              ],
              ['Email Sent At', formatDateShort(viewContrib.thankYouSentAt)],
              ['WhatsApp Sent At', formatDateShort(viewContrib.thankYouWhatsappSentAt)],
              ['Email Error', viewContrib.thankYouLastError],
              ['WhatsApp Error', viewContrib.thankYouWhatsappLastError],
            ]}
          />

          {viewContrib.materialItems && viewContrib.materialItems.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-bold uppercase text-slate-500 mb-2">Donated Material Items</div>
              <table className="data-table w-full text-xs">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Item / Variety</th>
                    <th>Quantity</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {viewContrib.materialItems.map((it, idx) => (
                    <tr key={it.id ?? idx}>
                      <td className="font-semibold">{it.category}</td>
                      <td>
                        {it.subcategory === 'Custom Material'
                          ? it.itemDetail
                          : it.itemDetail
                            ? `${it.subcategory} — ${it.itemDetail}`
                            : it.subcategory}
                      </td>
                      <td className="font-bold text-teal-700">
                        {it.quantity} {it.unit}
                      </td>
                      <td className="text-slate-500">{it.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {viewContrib.emailLogs && viewContrib.emailLogs.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-bold uppercase text-slate-500 mb-2">Email Attempt History</div>
              <div className="space-y-1.5">
                {viewContrib.emailLogs.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg border p-2 text-xs">
                    <span>
                      Attempt #{l.attemptNumber} · {l.recipientEmail || 'No email'} {l.errorMessage ? `(${l.errorMessage})` : ''}
                    </span>
                    <StatusBadge label={l.status} tone={statusToneFor(l.status)} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {viewContrib.whatsappLogs && viewContrib.whatsappLogs.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-bold uppercase text-slate-500 mb-2">WhatsApp Attempt History</div>
              <div className="space-y-1.5">
                {viewContrib.whatsappLogs.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg border p-2 text-xs">
                    <span>
                      Attempt #{l.attemptNumber} ({l.provider}) · {l.recipientPhone || 'No number'}{' '}
                      {l.errorMessage ? `(${l.errorMessage})` : l.providerMessageId ? `· ID: ${l.providerMessageId}` : ''}
                    </span>
                    <StatusBadge label={l.status} tone={statusToneFor(l.status)} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </Dialog>
      )}

      {showCsrModal && (
        <Dialog
          title={showCsrModal.mode === 'create' ? 'Add International CSR Contribution' : 'Edit International CSR'}
          onClose={() => setShowCsrModal(null)}
          wide
        >
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setFormError(null);
              const form = new FormData(e.currentTarget);
              const payload = {
                contributorName: String(form.get('contributorName') ?? '').trim(),
                organisationName: String(form.get('organisationName') ?? '').trim(),
                country: String(form.get('country') ?? '').trim(),
                contactPerson: String(form.get('contactPerson') ?? '').trim(),
                contactEmail: String(form.get('contactEmail') ?? '').trim() || null,
                contactPhone: String(form.get('contactPhone') ?? '').trim() || null,
                amount: Number(form.get('amount')),
                currency: String(form.get('currency') ?? 'USD').toUpperCase(),
                inrEquivalent: form.get('inrEquivalent') ? Number(form.get('inrEquivalent')) : null,
                contributionDate: String(form.get('contributionDate') ?? ''),
                purpose: String(form.get('purpose') ?? '').trim(),
                description: String(form.get('description') ?? '').trim(),
                referenceNumber: String(form.get('referenceNumber') ?? '').trim() || null,
                agreementNumber: String(form.get('agreementNumber') ?? '').trim() || null,
                fcraReference: String(form.get('fcraReference') ?? '').trim(),
                complianceStatus: String(form.get('complianceStatus') ?? 'Pending Compliance Review'),
                approvalStatus: String(form.get('approvalStatus') ?? 'Pending Approval'),
                supportingDetails: String(form.get('supportingDetails') ?? '').trim(),
              };
              setSaving(true);
              try {
                if (showCsrModal.mode === 'create') {
                  const created = await createInternationalCsr(payload);
                  setIntlCsr((cur) => [created, ...cur]);
                  notifyModule(`International CSR from ${created.organisationName} saved`);
                } else if (showCsrModal.item) {
                  const updated = await updateInternationalCsr(showCsrModal.item.id, payload);
                  setIntlCsr((cur) => cur.map((x) => (x.id === updated.id ? updated : x)));
                  notifyModule('International CSR updated');
                }
                setShowCsrModal(null);
              } catch (err) {
                setFormError(err instanceof Error ? err.message : 'Unable to save International CSR record.');
              } finally {
                setSaving(false);
              }
            }}
          >
            {formError && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Funding / Corporate Organisation *
                <input required name="organisationName" className="form-input mt-1" defaultValue={showCsrModal.item?.organisationName ?? ''} />
              </label>
              <label className="form-label">
                Contributor Name *
                <input required name="contributorName" className="form-input mt-1" defaultValue={showCsrModal.item?.contributorName ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Country
                <input name="country" className="form-input mt-1" defaultValue={showCsrModal.item?.country ?? ''} placeholder="e.g. United States" />
              </label>
              <label className="form-label">
                Contact Person
                <input name="contactPerson" className="form-input mt-1" defaultValue={showCsrModal.item?.contactPerson ?? ''} />
              </label>
              <label className="form-label">
                Contact Email
                <input type="email" maxLength={254} name="contactEmail" className="form-input mt-1" defaultValue={showCsrModal.item?.contactEmail ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-3">
              <label className="form-label">
                Amount *
                <input required type="number" step="0.01" min="1" name="amount" className="form-input mt-1" defaultValue={showCsrModal.item?.amount ?? ''} />
              </label>
              <label className="form-label">
                Currency *
                <select name="currency" className="form-input mt-1" defaultValue={showCsrModal.item?.currency ?? 'USD'}>
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                INR Equivalent (optional)
                <input type="number" step="0.01" min="0" name="inrEquivalent" className="form-input mt-1" defaultValue={showCsrModal.item?.inrEquivalent ?? ''} />
              </label>
              <label className="form-label">
                Contribution Date *
                <input
                  required
                  type="date"
                  name="contributionDate"
                  className="form-input mt-1"
                  defaultValue={showCsrModal.item?.contributionDate ?? new Date().toISOString().slice(0, 10)}
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Reference Number
                <input name="referenceNumber" className="form-input mt-1" defaultValue={showCsrModal.item?.referenceNumber ?? ''} />
              </label>
              <label className="form-label">
                Agreement Number
                <input name="agreementNumber" className="form-input mt-1" defaultValue={showCsrModal.item?.agreementNumber ?? ''} />
              </label>
              <label className="form-label">
                FCRA / Legal Ref
                <input name="fcraReference" className="form-input mt-1" defaultValue={showCsrModal.item?.fcraReference ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Compliance Status
                <select name="complianceStatus" className="form-input mt-1" defaultValue={showCsrModal.item?.complianceStatus ?? 'Pending Compliance Review'}>
                  {COMPLIANCE_OPTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Approval Status
                <select name="approvalStatus" className="form-input mt-1" defaultValue={showCsrModal.item?.approvalStatus ?? 'Pending Approval'}>
                  {CSR_APPROVAL_OPTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Contact Phone
                <input name="contactPhone" className="form-input mt-1" defaultValue={showCsrModal.item?.contactPhone ?? ''} />
              </label>
              <label className="form-label">
                Purpose
                <input name="purpose" className="form-input mt-1" defaultValue={showCsrModal.item?.purpose ?? ''} />
              </label>
            </div>
            <label className="form-label">
              Description
              <textarea name="description" className="form-input mt-1" rows={2} defaultValue={showCsrModal.item?.description ?? ''} />
            </label>
            <label className="form-label">
              Supporting Details / Compliance Notes
              <textarea name="supportingDetails" className="form-input mt-1" rows={2} defaultValue={showCsrModal.item?.supportingDetails ?? ''} />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              {saving ? 'Saving…' : 'Save International CSR'}
            </button>
          </form>
        </Dialog>
      )}

      {viewCsr && (
        <Dialog title={`International CSR: ${viewCsr.organisationName}`} onClose={() => setViewCsr(null)} wide>
          <DetailGrid
            rows={[
              ['Organisation', viewCsr.organisationName],
              ['Contributor', viewCsr.contributorName],
              ['Country', viewCsr.country],
              ['Contact', [viewCsr.contactPerson, viewCsr.contactEmail, viewCsr.contactPhone].filter(Boolean).join(' · ')],
              ['Amount', formatMoney(viewCsr.amount, viewCsr.currency)],
              ['INR Equivalent', viewCsr.inrEquivalent != null ? formatMoney(viewCsr.inrEquivalent, 'INR') : 'Not converted'],
              ['Date', formatDateShort(viewCsr.contributionDate)],
              ['Reference / Agreement', [viewCsr.referenceNumber, viewCsr.agreementNumber].filter(Boolean).join(' / ')],
              ['FCRA Reference', viewCsr.fcraReference],
              ['Compliance Status', <StatusBadge key="c" label={viewCsr.complianceStatus} tone={statusToneFor(viewCsr.complianceStatus)} />],
              ['Approval Status', <StatusBadge key="a" label={viewCsr.approvalStatus} tone={statusToneFor(viewCsr.approvalStatus)} />],
              ['Purpose', viewCsr.purpose],
              ['Description', viewCsr.description],
              ['Supporting Details', viewCsr.supportingDetails],
            ]}
          />
        </Dialog>
      )}

      {showForeignModal && (
        <Dialog
          title={showForeignModal.mode === 'create' ? 'Add Foreign Grant' : 'Edit Foreign Grant'}
          onClose={() => setShowForeignModal(null)}
          wide
        >
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setFormError(null);
              const form = new FormData(e.currentTarget);
              const payload = {
                fundingOrganisation: String(form.get('fundingOrganisation') ?? '').trim(),
                country: String(form.get('country') ?? '').trim(),
                contactPerson: String(form.get('contactPerson') ?? '').trim(),
                contactEmail: String(form.get('contactEmail') ?? '').trim() || null,
                contactPhone: String(form.get('contactPhone') ?? '').trim() || null,
                amount: Number(form.get('amount')),
                currency: String(form.get('currency') ?? 'USD').toUpperCase(),
                inrEquivalent: form.get('inrEquivalent') ? Number(form.get('inrEquivalent')) : null,
                grantDate: String(form.get('grantDate') ?? ''),
                purpose: String(form.get('purpose') ?? '').trim(),
                description: String(form.get('description') ?? '').trim(),
                referenceNumber: String(form.get('referenceNumber') ?? '').trim() || null,
                agreementNumber: String(form.get('agreementNumber') ?? '').trim() || null,
                fcraReference: String(form.get('fcraReference') ?? '').trim(),
                complianceStatus: String(form.get('complianceStatus') ?? 'Pending Compliance Review'),
                grantStatus: String(form.get('grantStatus') ?? 'Pending Approval'),
                supportingDetails: String(form.get('supportingDetails') ?? '').trim(),
              };
              setSaving(true);
              try {
                if (showForeignModal.mode === 'create') {
                  const created = await createForeignGrant(payload);
                  setForeignGrants((cur) => [created, ...cur]);
                  notifyModule(`Foreign Grant from ${created.fundingOrganisation} saved`);
                } else if (showForeignModal.item) {
                  const updated = await updateForeignGrant(showForeignModal.item.id, payload);
                  setForeignGrants((cur) => cur.map((x) => (x.id === updated.id ? updated : x)));
                  notifyModule('Foreign Grant updated');
                }
                setShowForeignModal(null);
              } catch (err) {
                setFormError(err instanceof Error ? err.message : 'Unable to save Foreign Grant.');
              } finally {
                setSaving(false);
              }
            }}
          >
            {formError && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Funding Organisation *
                <input required name="fundingOrganisation" className="form-input mt-1" defaultValue={showForeignModal.item?.fundingOrganisation ?? ''} />
              </label>
              <label className="form-label">
                Country
                <input name="country" className="form-input mt-1" defaultValue={showForeignModal.item?.country ?? ''} placeholder="e.g. United Kingdom" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Contact Person
                <input name="contactPerson" className="form-input mt-1" defaultValue={showForeignModal.item?.contactPerson ?? ''} />
              </label>
              <label className="form-label">
                Contact Email
                <input type="email" maxLength={254} name="contactEmail" className="form-input mt-1" defaultValue={showForeignModal.item?.contactEmail ?? ''} />
              </label>
              <label className="form-label">
                Contact Phone
                <input name="contactPhone" className="form-input mt-1" defaultValue={showForeignModal.item?.contactPhone ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-3">
              <label className="form-label">
                Amount *
                <input required type="number" step="0.01" min="1" name="amount" className="form-input mt-1" defaultValue={showForeignModal.item?.amount ?? ''} />
              </label>
              <label className="form-label">
                Currency *
                <select name="currency" className="form-input mt-1" defaultValue={showForeignModal.item?.currency ?? 'USD'}>
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                INR Equivalent (optional)
                <input type="number" step="0.01" min="0" name="inrEquivalent" className="form-input mt-1" defaultValue={showForeignModal.item?.inrEquivalent ?? ''} />
              </label>
              <label className="form-label">
                Grant Date *
                <input
                  required
                  type="date"
                  name="grantDate"
                  className="form-input mt-1"
                  defaultValue={showForeignModal.item?.grantDate ?? new Date().toISOString().slice(0, 10)}
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Reference Number
                <input name="referenceNumber" className="form-input mt-1" defaultValue={showForeignModal.item?.referenceNumber ?? ''} />
              </label>
              <label className="form-label">
                Agreement Number
                <input name="agreementNumber" className="form-input mt-1" defaultValue={showForeignModal.item?.agreementNumber ?? ''} />
              </label>
              <label className="form-label">
                FCRA / Eligibility Ref
                <input name="fcraReference" className="form-input mt-1" defaultValue={showForeignModal.item?.fcraReference ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Compliance Status
                <select name="complianceStatus" className="form-input mt-1" defaultValue={showForeignModal.item?.complianceStatus ?? 'Pending Compliance Review'}>
                  {COMPLIANCE_OPTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Eligibility / Grant Status
                <select name="grantStatus" className="form-input mt-1" defaultValue={showForeignModal.item?.grantStatus ?? 'Pending Approval'}>
                  {FOREIGN_STATUS_OPTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="form-label">
              Purpose
              <input name="purpose" className="form-input mt-1" defaultValue={showForeignModal.item?.purpose ?? ''} />
            </label>
            <label className="form-label">
              Description
              <textarea name="description" className="form-input mt-1" rows={2} defaultValue={showForeignModal.item?.description ?? ''} />
            </label>
            <label className="form-label">
              Supporting Details
              <textarea name="supportingDetails" className="form-input mt-1" rows={2} defaultValue={showForeignModal.item?.supportingDetails ?? ''} />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              {saving ? 'Saving…' : 'Save Foreign Grant'}
            </button>
          </form>
        </Dialog>
      )}

      {viewForeign && (
        <Dialog title={`Foreign Grant: ${viewForeign.fundingOrganisation}`} onClose={() => setViewForeign(null)} wide>
          <DetailGrid
            rows={[
              ['Funding Organisation', viewForeign.fundingOrganisation],
              ['Country', viewForeign.country],
              ['Contact', [viewForeign.contactPerson, viewForeign.contactEmail, viewForeign.contactPhone].filter(Boolean).join(' · ')],
              ['Amount', formatMoney(viewForeign.amount, viewForeign.currency)],
              ['INR Equivalent', viewForeign.inrEquivalent != null ? formatMoney(viewForeign.inrEquivalent, 'INR') : 'Not converted'],
              ['Grant Date', formatDateShort(viewForeign.grantDate)],
              ['Reference / Agreement', [viewForeign.referenceNumber, viewForeign.agreementNumber].filter(Boolean).join(' / ')],
              ['FCRA Reference', viewForeign.fcraReference],
              ['Compliance Status', <StatusBadge key="c" label={viewForeign.complianceStatus} tone={statusToneFor(viewForeign.complianceStatus)} />],
              ['Grant Status', <StatusBadge key="g" label={viewForeign.grantStatus} tone={statusToneFor(viewForeign.grantStatus)} />],
              ['Purpose', viewForeign.purpose],
              ['Description', viewForeign.description],
              ['Supporting Details', viewForeign.supportingDetails],
            ]}
          />
        </Dialog>
      )}

      {showNgoModal && (
        <Dialog
          title={showNgoModal.mode === 'create' ? 'Add NGO Grant' : 'Edit NGO Grant'}
          onClose={() => setShowNgoModal(null)}
          wide
        >
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setFormError(null);
              const form = new FormData(e.currentTarget);
              const payload = {
                ngoName: String(form.get('ngoName') ?? '').trim(),
                contactPerson: String(form.get('contactPerson') ?? '').trim(),
                contactEmail: String(form.get('contactEmail') ?? '').trim() || null,
                contactPhone: String(form.get('contactPhone') ?? '').trim() || null,
                grantAmount: Number(form.get('grantAmount')),
                currency: String(form.get('currency') ?? 'INR').toUpperCase(),
                grantDate: String(form.get('grantDate') ?? ''),
                purpose: String(form.get('purpose') ?? '').trim(),
                description: String(form.get('description') ?? '').trim(),
                referenceNumber: String(form.get('referenceNumber') ?? '').trim() || null,
                grantStatus: String(form.get('grantStatus') ?? 'Applied'),
                documentationDetails: String(form.get('documentationDetails') ?? '').trim(),
              };
              setSaving(true);
              try {
                if (showNgoModal.mode === 'create') {
                  const created = await createNgoGrant(payload);
                  setNgoGrants((cur) => [created, ...cur]);
                  notifyModule(`NGO Grant from ${created.ngoName} saved`);
                } else if (showNgoModal.item) {
                  const updated = await updateNgoGrant(showNgoModal.item.id, payload);
                  setNgoGrants((cur) => cur.map((x) => (x.id === updated.id ? updated : x)));
                  notifyModule('NGO Grant updated');
                }
                setShowNgoModal(null);
              } catch (err) {
                setFormError(err instanceof Error ? err.message : 'Unable to save NGO Grant.');
              } finally {
                setSaving(false);
              }
            }}
          >
            {formError && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
            <label className="form-label">
              NGO / Funding Organisation Name *
              <input required name="ngoName" className="form-input mt-1" defaultValue={showNgoModal.item?.ngoName ?? ''} />
            </label>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Contact Person
                <input name="contactPerson" className="form-input mt-1" defaultValue={showNgoModal.item?.contactPerson ?? ''} />
              </label>
              <label className="form-label">
                Contact Email
                <input type="email" maxLength={254} name="contactEmail" className="form-input mt-1" defaultValue={showNgoModal.item?.contactEmail ?? ''} />
              </label>
              <label className="form-label">
                Contact Phone
                <input name="contactPhone" className="form-input mt-1" defaultValue={showNgoModal.item?.contactPhone ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Grant Amount *
                <input required type="number" step="0.01" min="1" name="grantAmount" className="form-input mt-1" defaultValue={showNgoModal.item?.grantAmount ?? ''} />
              </label>
              <label className="form-label">
                Currency
                <select name="currency" className="form-input mt-1" defaultValue={showNgoModal.item?.currency ?? 'INR'}>
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Grant Date *
                <input
                  required
                  type="date"
                  name="grantDate"
                  className="form-input mt-1"
                  defaultValue={showNgoModal.item?.grantDate ?? new Date().toISOString().slice(0, 10)}
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Reference Number
                <input name="referenceNumber" className="form-input mt-1" defaultValue={showNgoModal.item?.referenceNumber ?? ''} />
              </label>
              <label className="form-label">
                Grant Status
                <select name="grantStatus" className="form-input mt-1" defaultValue={showNgoModal.item?.grantStatus ?? 'Applied'}>
                  {NGO_STATUS_OPTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="form-label">
              Purpose
              <input name="purpose" className="form-input mt-1" defaultValue={showNgoModal.item?.purpose ?? ''} />
            </label>
            <label className="form-label">
              Description
              <textarea name="description" className="form-input mt-1" rows={2} defaultValue={showNgoModal.item?.description ?? ''} />
            </label>
            <label className="form-label">
              Documentation Details
              <textarea name="documentationDetails" className="form-input mt-1" rows={2} defaultValue={showNgoModal.item?.documentationDetails ?? ''} />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              {saving ? 'Saving…' : 'Save NGO Grant'}
            </button>
          </form>
        </Dialog>
      )}

      {viewNgo && (
        <Dialog title={`NGO Grant: ${viewNgo.ngoName}`} onClose={() => setViewNgo(null)} wide>
          <DetailGrid
            rows={[
              ['NGO / Organisation', viewNgo.ngoName],
              ['Contact', [viewNgo.contactPerson, viewNgo.contactEmail, viewNgo.contactPhone].filter(Boolean).join(' · ')],
              ['Grant Amount', formatMoney(viewNgo.grantAmount, viewNgo.currency)],
              ['Grant Date', formatDateShort(viewNgo.grantDate)],
              ['Reference Number', viewNgo.referenceNumber],
              ['Grant Status', <StatusBadge key="s" label={viewNgo.grantStatus} tone={statusToneFor(viewNgo.grantStatus)} />],
              ['Purpose', viewNgo.purpose],
              ['Description', viewNgo.description],
              ['Documentation Details', viewNgo.documentationDetails],
            ]}
          />
        </Dialog>
      )}

      {showGovModal && (
        <Dialog
          title={showGovModal.mode === 'create' ? 'Add Government Grant' : 'Edit Government Grant'}
          onClose={() => setShowGovModal(null)}
          wide
        >
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setFormError(null);
              const form = new FormData(e.currentTarget);
              const payload = {
                departmentName: String(form.get('departmentName') ?? '').trim(),
                schemeName: String(form.get('schemeName') ?? '').trim(),
                grantAmount: Number(form.get('grantAmount')),
                currency: String(form.get('currency') ?? 'INR').toUpperCase(),
                sanctionNumber: String(form.get('sanctionNumber') ?? '').trim() || null,
                approvalDate: String(form.get('approvalDate') ?? '').trim() || null,
                disbursementDate: String(form.get('disbursementDate') ?? '').trim() || null,
                purpose: String(form.get('purpose') ?? '').trim(),
                grantStatus: String(form.get('grantStatus') ?? 'Applied'),
                supportingDocumentation: String(form.get('supportingDocumentation') ?? '').trim(),
                contactInfo: String(form.get('contactInfo') ?? '').trim(),
              };
              setSaving(true);
              try {
                if (showGovModal.mode === 'create') {
                  const created = await createGovernmentGrant(payload);
                  setGovGrants((cur) => [created, ...cur]);
                  notifyModule(`Government Grant "${created.schemeName}" saved`);
                } else if (showGovModal.item) {
                  const updated = await updateGovernmentGrant(showGovModal.item.id, payload);
                  setGovGrants((cur) => cur.map((x) => (x.id === updated.id ? updated : x)));
                  notifyModule('Government Grant updated');
                }
                setShowGovModal(null);
              } catch (err) {
                setFormError(err instanceof Error ? err.message : 'Unable to save Government Grant.');
              } finally {
                setSaving(false);
              }
            }}
          >
            {formError && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
            <div className="grid grid-cols-2 gap-3">
              <label className="form-label">
                Government Department / Authority *
                <input required name="departmentName" className="form-input mt-1" defaultValue={showGovModal.item?.departmentName ?? ''} />
              </label>
              <label className="form-label">
                Scheme / Programme Name *
                <input required name="schemeName" className="form-input mt-1" defaultValue={showGovModal.item?.schemeName ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Grant Amount *
                <input required type="number" step="0.01" min="1" name="grantAmount" className="form-input mt-1" defaultValue={showGovModal.item?.grantAmount ?? ''} />
              </label>
              <label className="form-label">
                Currency
                <select name="currency" className="form-input mt-1" defaultValue={showGovModal.item?.currency ?? 'INR'}>
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Sanction / Reference Number
                <input name="sanctionNumber" className="form-input mt-1" defaultValue={showGovModal.item?.sanctionNumber ?? ''} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="form-label">
                Approval Date
                <input type="date" name="approvalDate" className="form-input mt-1" defaultValue={showGovModal.item?.approvalDate ?? ''} />
              </label>
              <label className="form-label">
                Disbursement Date
                <input type="date" name="disbursementDate" className="form-input mt-1" defaultValue={showGovModal.item?.disbursementDate ?? ''} />
              </label>
              <label className="form-label">
                Grant Status
                <select name="grantStatus" className="form-input mt-1" defaultValue={showGovModal.item?.grantStatus ?? 'Applied'}>
                  {GOV_STATUS_OPTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="form-label">
              Purpose
              <input name="purpose" className="form-input mt-1" defaultValue={showGovModal.item?.purpose ?? ''} />
            </label>
            <label className="form-label">
              Authority Contact Info
              <input name="contactInfo" className="form-input mt-1" defaultValue={showGovModal.item?.contactInfo ?? ''} />
            </label>
            <label className="form-label">
              Supporting Documentation Details
              <textarea name="supportingDocumentation" className="form-input mt-1" rows={2} defaultValue={showGovModal.item?.supportingDocumentation ?? ''} />
            </label>
            <button type="submit" className="btn-primary w-full justify-center" disabled={saving}>
              {saving ? 'Saving…' : 'Save Government Grant'}
            </button>
          </form>
        </Dialog>
      )}

      {viewGov && (
        <Dialog title={`Government Grant: ${viewGov.schemeName}`} onClose={() => setViewGov(null)} wide>
          <DetailGrid
            rows={[
              ['Department / Authority', viewGov.departmentName],
              ['Scheme / Programme', viewGov.schemeName],
              ['Grant Amount', formatMoney(viewGov.grantAmount, viewGov.currency)],
              ['Sanction / Ref Number', viewGov.sanctionNumber],
              ['Approval Date', formatDateShort(viewGov.approvalDate)],
              ['Disbursement Date', formatDateShort(viewGov.disbursementDate)],
              ['Grant Status', <StatusBadge key="s" label={viewGov.grantStatus} tone={statusToneFor(viewGov.grantStatus)} />],
              ['Contact Info', viewGov.contactInfo],
              ['Purpose', viewGov.purpose],
              ['Supporting Documentation', viewGov.supportingDocumentation],
            ]}
          />
        </Dialog>
      )}

      {confirmDelete && (
        <ConfirmDeleteDialog
          title={confirmDelete.title}
          message={confirmDelete.message}
          busy={saving}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            setSaving(true);
            try {
              await confirmDelete.onConfirm();
              setConfirmDelete(null);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to delete record.');
              setConfirmDelete(null);
            } finally {
              setSaving(false);
            }
          }}
        />
      )}
    </div>
  );
}
