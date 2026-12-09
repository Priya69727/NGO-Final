import { apiCreate, apiDelete, apiList, apiRequest, apiUpdate, type ApiList } from './apiClient';

export type DonorType = 'Individual' | 'Corporate' | 'Foundation' | 'Government' | 'Other';
export type ContributionStatus = 'Pledged' | 'Pending' | 'Received' | 'Failed' | 'Cancelled' | 'Refunded';
export type DonationType = 'Monetary' | 'Material';
export type DeliveryMode = 'Not Applicable' | 'Pickup' | 'Drop-off';
export type ThankYouEmailStatus = 'Not Sent' | 'Sent' | 'Failed' | 'Skipped';

export interface DonorRecord {
  id: string;
  donorCode: string | null;
  displayName: string;
  donorType: DonorType;
  email: string | null;
  phone: string | null;
  whatsappOptIn?: boolean;
  city: string | null;
  state: string | null;
  relationshipStatus: string;
  interests: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialDonationItem {
  id?: string;
  contributionId?: string;
  category: string;
  subcategory: string;
  itemDetail: string;
  quantity: number;
  unit: string;
  notes?: string;
}

export interface MaterialCategorySpec {
  label: string;
  subcategories: string[];
  subVarieties?: Record<string, string[]>;
  defaultUnit: string;
  allowCustom: boolean;
}

export interface MaterialCatalogResponse {
  categories: Record<string, MaterialCategorySpec>;
  units: string[];
  dalVarieties: string[];
}

export interface DonorWhatsappLogRecord {
  id: string;
  contributionId: string;
  donorId: string;
  recipientName: string;
  recipientPhone: string;
  provider: string;
  messageBody: string;
  providerMessageId: string;
  status: 'Sent' | 'Failed' | 'Skipped';
  attemptNumber: number;
  errorMessage: string;
  sentAt: string | null;
  createdAt: string;
}

export interface ContributionRecord {
  id: string;
  donorId: string;
  donorName: string;
  donorEmail: string | null;
  donorPhone?: string | null;
  donorType: string | null;
  whatsappOptIn?: boolean;
  campaignId: string | null;
  projectId: string | null;
  donationType?: DonationType;
  category: string;
  streamGroup: string;
  amount: number;
  currency: string;
  contributedOn: string;
  paymentMethod: string | null;
  transactionReference: string | null;
  status: ContributionStatus;
  receiptNumber: string | null;
  deliveryMode?: DeliveryMode;
  pickupAddress?: string;
  notes: string;
  thankYouEmailStatus: ThankYouEmailStatus;
  thankYouSentAt: string | null;
  thankYouLastAttemptAt: string | null;
  thankYouAttempts: number;
  thankYouLastError: string;
  thankYouWhatsappStatus?: ThankYouEmailStatus;
  thankYouWhatsappSentAt?: string | null;
  thankYouWhatsappLastAttemptAt?: string | null;
  thankYouWhatsappAttempts?: number;
  thankYouWhatsappLastError?: string;
  thankYouWhatsappMessageId?: string;
  notificationsQueued?: boolean;
  materialItems?: MaterialDonationItem[];
  createdAt: string;
  emailDispatch?: {
    status: string;
    detail: string;
    attempts: number;
  };
  whatsappDispatch?: {
    status: string;
    detail: string;
    attempts: number;
    providerMessageId?: string;
  };
  emailLogs?: DonorEmailLogRecord[];
  whatsappLogs?: DonorWhatsappLogRecord[];
}

export interface DonorEmailLogRecord {
  id: string;
  contributionId: string;
  donorId: string;
  recipientName: string;
  recipientEmail: string;
  subject: string;
  status: 'Sent' | 'Failed' | 'Skipped';
  attemptNumber: number;
  errorMessage: string;
  sentAt: string | null;
  createdAt: string;
}

export interface InternationalCsrRecord {
  id: string;
  donorId: string | null;
  contributorName: string;
  organisationName: string;
  country: string;
  contactPerson: string;
  contactEmail: string | null;
  contactPhone: string | null;
  amount: number;
  currency: string;
  inrEquivalent: number | null;
  contributionDate: string;
  purpose: string;
  description: string;
  referenceNumber: string | null;
  agreementNumber: string | null;
  fcraReference: string;
  complianceStatus: string;
  approvalStatus: string;
  supportingDetails: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ForeignGrantRecord {
  id: string;
  donorId: string | null;
  fundingOrganisation: string;
  country: string;
  contactPerson: string;
  contactEmail: string | null;
  contactPhone: string | null;
  amount: number;
  currency: string;
  inrEquivalent: number | null;
  grantDate: string;
  purpose: string;
  description: string;
  referenceNumber: string | null;
  agreementNumber: string | null;
  fcraReference: string;
  complianceStatus: string;
  grantStatus: string;
  supportingDetails: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface NgoGrantRecord {
  id: string;
  donorId: string | null;
  ngoName: string;
  contactPerson: string;
  contactEmail: string | null;
  contactPhone: string | null;
  grantAmount: number;
  currency: string;
  grantDate: string;
  purpose: string;
  description: string;
  referenceNumber: string | null;
  grantStatus: string;
  documentationDetails: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface GovernmentGrantRecord {
  id: string;
  donorId: string | null;
  departmentName: string;
  schemeName: string;
  grantAmount: number;
  currency: string;
  sanctionNumber: string | null;
  approvalDate: string | null;
  disbursementDate: string | null;
  purpose: string;
  grantStatus: string;
  supportingDocumentation: string;
  contactInfo: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignAttachment {
  id: string;
  name: string;
  url: string;
  kind: 'image' | 'document';
  size: number;
  uploadedAt: string;
}

export interface CampaignRecord {
  id: string;
  campaignCode: string | null;
  name: string;
  description: string;
  causeCategory?: string;
  campaignLead?: string;
  targetDonors?: number;
  taxBenefit80g?: boolean;
  fundraisingChannels?: string;
  projectId: string | null;
  projectName?: string;
  goalAmount: number;
  manualRaisedAmount?: number;
  manualGiftsCount?: number;
  linkedRaisedAmount?: number;
  linkedGiftsCount?: number;
  linkedMaterialDonationsCount?: number;
  linkedMaterialSummary?: string;
  materialsRaisedSummary?: string;
  targetPeople?: number;
  peopleReached?: number;
  coverImageUrl?: string;
  attachments?: CampaignAttachment[];
  progressNotes?: string;
  raisedAmount?: number;
  donationsCount?: number;
  currency: string;
  startsOn: string | null;
  endsOn: string | null;
  status: 'Upcoming' | 'Active' | 'Completed' | 'Paused';
  createdAt: string;
  updatedAt: string;
}

export interface DonorInteractionRecord {
  id: string;
  donorId: string;
  userId: string | null;
  interactionType: 'Call' | 'Email' | 'Meeting' | 'Visit' | 'Gift' | 'Other';
  summary: string;
  occurredAt: string;
  followUpAt: string | null;
  followUpStatus: 'None' | 'Pending' | 'Scheduled' | 'Completed';
  createdAt: string;
}

export interface CurrencyBreakdown {
  currency: string;
  total: number;
  count: number;
}

export interface DonorDashboardData {
  generatedAt: string;
  summary: {
    totalDonationsReceivedInr: number;
    ordinaryDonationsCount: number;
    ordinaryPendingCount: number;
    ordinaryFailedOrCancelledCount: number;
    ordinaryCurrencyBreakdown: CurrencyBreakdown[];
    internationalCsrTotalInr: number;
    internationalCsrCount: number;
    internationalCsrApprovedCount: number;
    internationalCsrCurrencyBreakdown: CurrencyBreakdown[];
    foreignGrantsTotalInr: number;
    foreignGrantsCount: number;
    foreignGrantsApprovedCount: number;
    foreignGrantsCurrencyBreakdown: CurrencyBreakdown[];
    ngoGrantsTotalInr: number;
    ngoGrantsCount: number;
    ngoGrantsCurrencyBreakdown: CurrencyBreakdown[];
    governmentGrantsTotalInr: number;
    governmentGrantsCount: number;
    governmentGrantsCurrencyBreakdown: CurrencyBreakdown[];
    totalFundingReceivedInr: number;
    unconvertedForeignTotals: { currency: string; total: number }[];
  };
  materialSummary?: {
    totalMaterialDonations: number;
    receivedMaterialDonations: number;
    totalItemsCount: number;
    totalItemsQuantity: number;
    pendingPickupsCount: number;
    byCategory: {
      category: string;
      donationsCount: number;
      itemsCount: number;
      totalQuantity: number;
    }[];
    foodBreakdown: {
      item: string;
      unit: string;
      totalQuantity: number;
      donationsCount: number;
    }[];
    recentMaterialDonations: {
      id: string;
      donorName: string;
      reference: string;
      deliveryMode: string;
      status: string;
      emailStatus: string;
      whatsappStatus: string;
      date: string;
      itemsSummary: string;
      itemsCount: number;
    }[];
  };
  emailNotifications: {
    sent: number;
    failed: number;
    skipped: number;
    notSent: number;
    totalLogs: number;
    recentLogs: DonorEmailLogRecord[];
  };
  whatsappNotifications?: {
    sent: number;
    failed: number;
    skipped: number;
    notSent: number;
    totalLogs: number;
    recentLogs: DonorWhatsappLogRecord[];
  };
  failedNotifications?: {
    contributionId: string;
    donorName: string;
    reference: string;
    donationType: string;
    emailStatus: string;
    emailError: string;
    whatsappStatus: string;
    whatsappError: string;
  }[];
  recentActivities: {
    id: string;
    stream: string;
    title: string;
    subtitle: string;
    amount: number;
    currency: string;
    status: string;
    emailStatus?: string;
    whatsappStatus?: string;
    complianceStatus?: string;
    date: string;
  }[];
  fundingBreakdown: { name: string; value: number; color: string }[];
  monthlyTrend: { month: string; donations: number }[];
  donorSummary: {
    total: number;
    byType: { name: string; count: number }[];
    byStatus: { name: string; value: number }[];
    byCity: { place: string; count: number }[];
  };
  campaigns: {
    id: string;
    name: string;
    status: string;
    goalAmount: number;
    currency: string;
    raisedAmount: number;
  }[];
}

export interface DonorReportsData {
  generatedAt: string;
  kpis: {
    totalDonors: number;
    totalFundingReceivedInr: number;
    totalGrantsCount: number;
    materialDonationsCount?: number;
    materialItemsCount?: number;
    emailDeliveryRate: number;
    emailsSent: number;
    emailsFailed: number;
    whatsappDeliveryRate?: number;
    whatsappSent?: number;
    whatsappFailed?: number;
  };
  streams: {
    stream: string;
    recordsCount: number;
    inrTotal: number;
    currencyBreakdown: CurrencyBreakdown[];
  }[];
  materialByCategory?: {
    category: string;
    donationsCount: number;
    itemsCount: number;
    totalQuantity: number;
  }[];
  foodBreakdown?: {
    item: string;
    unit: string;
    totalQuantity: number;
    donationsCount: number;
  }[];
  unconvertedForeignTotals: { currency: string; total: number }[];
  donorByType: { name: string; count: number }[];
  recentActivities: DonorDashboardData['recentActivities'];
}

export interface NotificationConfigStatus {
  emailEnabled: boolean;
  emailProvider: string;
  emailConfigured: boolean;
  emailHint: string;
  whatsappEnabled: boolean;
  whatsappProvider: string;
  whatsappConfigured: boolean;
  whatsappHint: string;
}

export const getMaterialCatalog = () => apiRequest<MaterialCatalogResponse>('/material-donations/catalog');
export const getNotificationConfigStatus = () =>
  apiRequest<NotificationConfigStatus>('/donor-management/notification-status');

export const listDonors = (params: Record<string, string | number | undefined> = {}) =>
  apiList<DonorRecord>('donors', { limit: 200, ...params });
export const createDonor = (body: Partial<DonorRecord>) => apiCreate<DonorRecord>('donors', body);
export const updateDonor = (id: string, body: Partial<DonorRecord>) => apiUpdate<DonorRecord>('donors', id, body);
export const deleteDonor = (id: string) => apiDelete('donors', id);

export const listContributions = (params: Record<string, string | number | undefined> = {}) =>
  apiList<ContributionRecord>('contributions', { limit: 200, ...params });
export const getContribution = (id: string) => apiRequest<ContributionRecord>(`/contributions/${encodeURIComponent(id)}`);
export const createContribution = (body: Record<string, unknown>) => apiCreate<ContributionRecord>('contributions', body);
export const updateContribution = (id: string, body: Record<string, unknown>) =>
  apiUpdate<ContributionRecord>('contributions', id, body);
export const deleteContribution = (id: string) => apiDelete('contributions', id);
export const retryThankYouEmail = (id: string) =>
  apiRequest<ContributionRecord>(`/contributions/${encodeURIComponent(id)}/send-thank-you`, { method: 'POST' });
export const retryThankYouWhatsapp = (id: string) =>
  apiRequest<ContributionRecord>(`/contributions/${encodeURIComponent(id)}/send-thank-you-whatsapp`, { method: 'POST' });

export const listDonorEmails = (params: Record<string, string | number | undefined> = {}) =>
  apiList<DonorEmailLogRecord>('donor-emails', { limit: 100, ...params });
export const listDonorWhatsappLogs = (params: Record<string, string | number | undefined> = {}) =>
  apiList<DonorWhatsappLogRecord>('donor-whatsapp', { limit: 100, ...params });

export const listInternationalCsr = (params: Record<string, string | number | undefined> = {}) =>
  apiList<InternationalCsrRecord>('international-csr', { limit: 200, ...params });
export const createInternationalCsr = (body: Record<string, unknown>) =>
  apiCreate<InternationalCsrRecord>('international-csr', body);
export const updateInternationalCsr = (id: string, body: Record<string, unknown>) =>
  apiUpdate<InternationalCsrRecord>('international-csr', id, body);
export const deleteInternationalCsr = (id: string) => apiDelete('international-csr', id);

export const listForeignGrants = (params: Record<string, string | number | undefined> = {}) =>
  apiList<ForeignGrantRecord>('foreign-grants', { limit: 200, ...params });
export const createForeignGrant = (body: Record<string, unknown>) =>
  apiCreate<ForeignGrantRecord>('foreign-grants', body);
export const updateForeignGrant = (id: string, body: Record<string, unknown>) =>
  apiUpdate<ForeignGrantRecord>('foreign-grants', id, body);
export const deleteForeignGrant = (id: string) => apiDelete('foreign-grants', id);

export const listNgoGrants = (params: Record<string, string | number | undefined> = {}) =>
  apiList<NgoGrantRecord>('ngo-grants', { limit: 200, ...params });
export const createNgoGrant = (body: Record<string, unknown>) => apiCreate<NgoGrantRecord>('ngo-grants', body);
export const updateNgoGrant = (id: string, body: Record<string, unknown>) =>
  apiUpdate<NgoGrantRecord>('ngo-grants', id, body);
export const deleteNgoGrant = (id: string) => apiDelete('ngo-grants', id);

export const listGovernmentGrants = (params: Record<string, string | number | undefined> = {}) =>
  apiList<GovernmentGrantRecord>('government-grants', { limit: 200, ...params });
export const createGovernmentGrant = (body: Record<string, unknown>) =>
  apiCreate<GovernmentGrantRecord>('government-grants', body);
export const updateGovernmentGrant = (id: string, body: Record<string, unknown>) =>
  apiUpdate<GovernmentGrantRecord>('government-grants', id, body);
export const deleteGovernmentGrant = (id: string) => apiDelete('government-grants', id);

export const listCampaigns = (params: Record<string, string | number | undefined> = {}) =>
  apiList<CampaignRecord>('campaigns', { limit: 200, ...params });
export const createCampaign = (body: Record<string, unknown>) => apiCreate<CampaignRecord>('campaigns', body);
export const updateCampaign = (id: string, body: Record<string, unknown>) => apiUpdate<CampaignRecord>('campaigns', id, body);
export const completeCampaign = (id: string, body: { endsOn?: string | null; completionNotes?: string } = {}) =>
  apiRequest<CampaignRecord>(`/campaigns/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
export const updateCampaignProgress = (
  id: string,
  body: {
    manualRaisedAmount?: number;
    manualGiftsCount?: number;
    materialsRaisedSummary?: string;
    targetPeople?: number;
    peopleReached?: number;
    coverImageUrl?: string;
    attachments?: CampaignAttachment[];
    progressNotes?: string;
  },
) =>
  apiRequest<CampaignRecord>(`/campaigns/${encodeURIComponent(id)}/progress`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
export async function uploadCampaignAttachment(file: File): Promise<CampaignAttachment> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch('/api/campaigns/attachments', {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });
  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as { detail?: string; message?: string };
    throw new Error(errPayload.detail || errPayload.message || `Upload failed (${response.status}).`);
  }
  return (await response.json()) as CampaignAttachment;
}
export const deleteCampaign = (id: string) => apiDelete('campaigns', id);

export const listDonorInteractions = (params: Record<string, string | number | undefined> = {}) =>
  apiList<DonorInteractionRecord>('donor-interactions', { limit: 200, ...params });
export const createDonorInteraction = (body: Record<string, unknown>) =>
  apiCreate<DonorInteractionRecord>('donor-interactions', body);
export const updateDonorInteraction = (id: string, body: Record<string, unknown>) =>
  apiUpdate<DonorInteractionRecord>('donor-interactions', id, body);
export const deleteDonorInteraction = (id: string) => apiDelete('donor-interactions', id);

export const getDonorDashboard = () => apiRequest<DonorDashboardData>('/donor-management/dashboard');
export const getDonorReports = () => apiRequest<DonorReportsData>('/donor-management/reports');

export const listDonorApiRecords = (resource: string): Promise<ApiList<Record<string, unknown>>> =>
  apiList<Record<string, unknown>>(resource, { limit: 200 });
