
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Target,
  Users,
  DollarSign,
  MapPin,
  BarChart2,
  Briefcase,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  completePlanning,
  getPlanning,
  listApprovedForPlanning,
  savePlanning,
  type PlanningData,
  type ProposalRecord,
  submitProjectHrRequirements,
} from '../../services/proposalApi';

const sectionStyle: Record<string, { icon: React.ReactNode; color: string }> = {
  overview: { icon: <Target size={18} />, color: '#1AACB8' },
  beneficiary: { icon: <Users size={18} />, color: '#6366F1' },
  impact: { icon: <BarChart2 size={18} />, color: '#10B981' },
  stages: { icon: <MapPin size={18} />, color: '#F59E0B' },
  hr: { icon: <Users size={18} />, color: '#EC4899' },
  operations: { icon: <Briefcase size={18} />, color: '#8B5CF6' },
  budget: { icon: <DollarSign size={18} />, color: '#14B8A6' },
  team: { icon: <Users size={18} />, color: '#0EA5E9' },
  assets: { icon: <Briefcase size={18} />, color: '#D97706' },
  departments: { icon: <Target size={18} />, color: '#64748B' },
};

const LABELS: Record<string, string> = {
  projectName: 'Project Name',
  sector: 'Sector',
  why: 'Why is this project needed?',
  problemStatement: 'Problem Statement',
  visionMission: 'Vision and Mission',
  currentStatus: 'Current Project Status',
  activeSince: 'Project Active Since',
  sdgGoals: 'SDG Goal Alignment',
  duration: 'Project Duration',
  location: 'Project Geography',
  implementingTeam: 'Implementing Team',

  primaryBeneficiaries: 'Primary Beneficiaries',
  secondaryBeneficiaries: 'Secondary Beneficiaries',
  directBeneficiaryCount: 'Number of Direct Beneficiaries',
  indirectBeneficiaryCount: 'Number of Indirect Beneficiaries',
  beneficiaryCategories: 'Beneficiary Categories',
  estimatedCount: 'Estimated Beneficiary Count',
  selectionCriteria: 'Beneficiary Selection Criteria',
  beneficiaryNeeds: 'Beneficiary Needs',
  beneficiaryDataSource: 'Beneficiary Data Source',
  specialRemark: 'Special Remarks',

  directImpact: 'Direct Beneficiary Impact',
  directKpis: 'Direct Impact KPIs and Targets',
  indirectImpact: 'Indirect Beneficiary Impact',
  indirectKpis: 'Indirect Impact KPIs and Targets',
  societalImpact: 'Societal Impact',
  societalKpis: 'Societal Impact KPIs and Targets',
  longTermOutcomes: 'Long-term Outcomes',

  phase0: 'Stage 0 - Ideation',
  phase1: 'Stage 1 - Pilot',
  phase2: 'Stage 2 - Seed',
  phase3: 'Stage 3 - Scale',
  phase4: 'Stage 4 - Expansion',
  phase5: 'Stage 5 - Sustainability',
  stage1Geography: 'Stage 1 Geography',
  stage2Geography: 'Stage 2 Geography',
  stage3Geography: 'Stage 3 Geography',
  stage1Timeline: 'Stage 1 Timeline',
  stage2Timeline: 'Stage 2 Timeline',
  stage3Timeline: 'Stage 3 Timeline',
  milestones: 'Project Milestones',
  timeline: 'Overall Project Timeline',

  coreTeam: 'Core Team',
  advisoryTeam: 'Advisory Team',
  workingTeam: 'Working Team',
  stakeholders: 'Stakeholders',
  workingPartners: 'Working Partners',
  sameFieldNgos: 'Other NGOs Working in the Same Field',

  teamLead: 'Team Lead',
  staffAssigned: 'Staff Assigned',
  volunteersRequired: 'Number of Volunteers Required',
  volunteerRoles: 'Volunteer Roles and Skills Needed',
  externalConsultants: 'External Consultants',
  trainingNeeds: 'Training Needs',

  authorityStaff: 'Authority-level Staff Requirements',
  authorityStaffCount: 'Number of Authority-level Staff Required',

  officeStaff: 'Office Staff Requirements',
  officeStaffCount: 'Number of Office Staff Required',

  fieldStaff: 'Field Staff Requirements',
  fieldStaffCount: 'Number of Field Staff Required',

  externalConsultantsCount: 'Number of External Consultants Required',
  requestingDepartment: 'Department Requiring Staff',
  qualificationRequired: 'Required Qualification',
  employmentType: 'Employment Type',
  joiningDate: 'Expected Joining Date',
  engagementDuration: 'Employment / Engagement Duration',
  salaryRange: 'Expected Salary Range (₹)',
  staffQuantity: 'Total Staff Quantity',
  salaryPackage: 'Estimated Salary Package Details',
  totalSalaryCost: 'Estimated Total Salary Cost (₹)',

  venueSite: 'Venue or Project Site',
  equipmentNeeded: 'Equipment Needed',
  logisticsPlan: 'Logistics Plan',
  transportation: 'Transportation Requirements',
  totalEstimatedHours: 'Total Estimated Hours',
  frequentOperations: 'Frequent Operational Expenses',
  infrequentOperations: 'Infrequent Operational Expenses',

  smallAssets: 'Small Assets',
  bigAssets: 'Large Assets',
  smallAssetQuantity: 'Small Asset Quantity',
  bigAssetQuantity: 'Large Asset Quantity',
  smallAssetCost: 'Small Asset Cost',
  bigAssetCost: 'Large Asset Cost',
  totalAssetCost: 'Total Asset Cost',

  personnelCosts: 'Personnel Costs (₹)',
  materialCosts: 'Material Costs (₹)',
  operationalCosts: 'Operational Costs (₹)',
  annualBudget: 'Assumed Annual Budget (₹)',
  fundingPriority1: 'Funding Priority 1',
  fundingPriority2: 'Funding Priority 2',
  fundingPriority3: 'Funding Priority 3',
  fundingSources: 'Funding Sources',
  publicCallToAction: 'Public Call to Action',
  potentialDonors: 'Potential Donors by Revenue Stream',
  materialSponsorship: 'Material Sponsorship',
  eventSponsorship: 'Event Sponsorship',
  marketingSponsorship: 'Marketing Sponsorship',
  contingencyReserve: 'Contingency Reserve (₹)',

  departmentPriority1: 'Department Priority 1',
  departmentPriority2: 'Department Priority 2',
  departmentPriority3: 'Department Priority 3',
  departmentPriority4: 'Department Priority 4',
  departmentPriority5: 'Department Priority 5',
  departmentPriority6: 'Department Priority 6',
  departmentPriority7: 'Department Priority 7',
};

const HR_STAFFING_FIELDS = [
  {
    field: 'authorityStaff',
    countField: 'authorityStaffCount',
    label: 'Authority-level Staff',
  },
  {
    field: 'officeStaff',
    countField: 'officeStaffCount',
    label: 'Office Staff',
  },
  {
    field: 'fieldStaff',
    countField: 'fieldStaffCount',
    label: 'Field Staff',
  },
  {
    field: 'externalConsultants',
    countField: 'externalConsultantsCount',
    label: 'External Consultants',
  },
];

const HR_STAFFING_FIELD_KEYS = new Set([
  ...HR_STAFFING_FIELDS.flatMap(item => [
    item.field,
    item.countField,
  ]),
  'staffAssigned',
  'staffQuantity',
]);

const LONG =
  /why|problem|mission|impact|kpis|outcomes|phase|timeline|milestones|needs|criteria|team|stakeholders|partners|ngos|staff|volunteerRoles|consultants|training|logistics|transportation|operations|assets|sponsorship|funding|donors|callToAction|geography|remark|qualification|salaryPackage|engagementDuration/i;

export default function PlanningPage() {
  const { user } = useAuth();

  // Only Project Managers build the plan.
  const canWrite = user?.role === 'Project Manager';

  const [params, setParams] = useSearchParams();

  const [proposals, setProposals] = useState<ProposalRecord[]>([]);
  const [selected, setSelected] = useState(params.get('proposal') ?? '');
  const [plan, setPlan] = useState<PlanningData | null>(null);

  const [draft, setDraft] = useState<Record<string, Record<string, string>>>({});
  const [deptDraft, setDeptDraft] = useState<
    Record<string, { responsible: string; notes: string }>
  >({});

  const [activeSection, setActiveSection] = useState(0);
  const [activeDept, setActiveDept] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const apply = (data: PlanningData) => {
    setPlan(data);
    setDraft(data.sections);

    setDeptDraft(
      Object.fromEntries(
        data.departments.map(d => [
          d.id,
          {
            responsible: d.responsible,
            notes: d.notes,
          },
        ])
      )
    );
  };

  useEffect(() => {
    void (async () => {
      try {
        const result = await listApprovedForPlanning();

        setProposals(result.items);

        setSelected(current =>
          result.items.some(p => p.id === current)
            ? current
            : result.items[0]?.id ?? ''
        );
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : 'Unable to load approved proposals.'
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const loadPlan = useCallback(async (id: string) => {
    if (!id) {
      setPlan(null);
      return;
    }

    try {
      apply(await getPlanning(id));
      setError('');
    } catch (e) {
      setPlan(null);

      setError(
        e instanceof Error
          ? e.message
          : 'Unable to load the plan.'
      );
    }
  }, []);

  useEffect(() => {
    setNotice('');
    setActiveSection(0);
    setActiveDept(null);

    void loadPlan(selected);
  }, [selected, loadPlan]);

  const keys = plan ? Object.keys(plan.sectionMeta) : [];
  const key = keys[activeSection];

  const meta = plan && key
    ? plan.sectionMeta[key]
    : null;

  const style = key
    ? sectionStyle[key] ?? sectionStyle.overview
    : sectionStyle.overview;

  const completed = plan?.planningStatus === 'Complete';

  const persist = async (message: string) => {
    if (!selected) return false;

    setBusy(true);
    setError('');
    setNotice('');

    try {
      apply(
        await savePlanning(selected, {
          sections: draft,
          departments: deptDraft,
        })
      );

      setNotice(message);

      const refreshed = await listApprovedForPlanning();
      setProposals(refreshed.items);

      return true;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Unable to save.'
      );

      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveAndContinue = async () => {
    const last = activeSection === keys.length - 1;

    if (
      await persist(
        last
          ? 'Plan saved.'
          : `${meta?.title} saved.`
      ) &&
      !last
    ) {
      setActiveSection(s => s + 1);
    }
  };

  const finalise = async () => {
    if (!(await persist('Plan saved.'))) return;

    setBusy(true);
    setError('');
    setNotice('');

    try {
      apply(await completePlanning(selected));

      setNotice(
        'Final project plan completed. The project is ready for activation.'
      );

      setProposals(
        (await listApprovedForPlanning()).items
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Unable to finalise the plan.'
      );
    } finally {
      setBusy(false);
    }
  };

  // Submit staffing requirements to HR.
  const submitHrRequirements = async () => {
    if (!selected || !draft.hr) return;

    const staffingFields = HR_STAFFING_FIELDS;

    const proposal = proposals.find(p => p.id === selected);

    const requirements: {
      title: string;
      designation: string;
      openings: number;
      urgency: 'Medium';
      description: string;
      skills: string;
    }[] = [];

    for (const item of staffingFields) {
      const roleDescription =
        (draft.hr[item.field] || '').trim();

      const rawCount =
        (draft.hr[item.countField] || '').trim();

      if (!roleDescription && !rawCount) continue;

      const openings = Number(rawCount);

      if (
        !Number.isInteger(openings) ||
        openings < 1 ||
        openings > 500
      ) {
        setError(
          `Enter a valid number of openings (1–500) for ${item.label}.`
        );
        return;
      }

      const details = [
        `Project: ${proposal?.title || selected}`,
        `Project start date: ${proposal?.startDate || 'Not specified'}`,
        `Project end date: ${proposal?.endDate || 'Not specified'}`,
        `Project duration: ${draft.overview?.duration || 'Not specified'}`,
        `Requesting department: ${draft.hr.requestingDepartment || 'Not specified'}`,
        `Qualification: ${draft.hr.qualificationRequired || 'Not specified'}`,
        `Employment type: ${draft.hr.employmentType || 'Not specified'}`,
        `Expected joining date: ${draft.hr.joiningDate || 'Not specified'}`,
        `Engagement duration: ${draft.hr.engagementDuration || 'Not specified'}`,
        `Expected salary range: ${draft.hr.salaryRange || 'Not specified'}`,
        `Estimated salary package details: ${draft.hr.salaryPackage || 'Not specified'}`,
        `Estimated total salary cost (planning estimate only): ${draft.hr.totalSalaryCost || 'Not specified'}`,

        'Payroll note: HR maintains approved salary and employment details. Finance records actual salary payments separately in Resources & Budget against the relevant project. This request does not create an actual payroll expense.',

        `Role requirements: ${roleDescription || 'Not specified'}`,
      ];

      requirements.push({
        title: `${item.label} requirement`,
        designation: item.label,
        openings,
        urgency: 'Medium',
        description: details.join('\n'),
        skills: [
          draft.hr.trainingNeeds,
          draft.hr.volunteerRoles,
        ]
          .filter(Boolean)
          .join('\n'),
      });
    }

    if (!requirements.length) {
      setError(
        'Enter at least one staffing category and its number of required positions.'
      );
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');

    try {
      const result = await submitProjectHrRequirements(
        selected,
        requirements
      );

      setNotice(
        `Successfully submitted ${result.items.length} staffing requirement(s). HR and Admin users have been notified.`
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Unable to submit HR requirements.'
      );
    } finally {
      setBusy(false);
    }
  };

  const pickProposal = (id: string) => {
    setSelected(id);
    setParams(id ? { proposal: id } : {});
  };

  const setField = (field: string, value: string) => {
    if (!key) return;

    setDraft(d => ({
      ...d,
      [key]: {
        ...d[key],
        [field]: value,
      },
    }));
  };

  const dept = plan?.departments.find(
    d => d.id === activeDept
  );

  // Automatically calculate total staffing requirements.
  const totalRequiredStaff = HR_STAFFING_FIELDS.reduce(
    (total, item) =>
      total + (
        Number(draft.hr?.[item.countField]) || 0
      ),
    0
  );

  return (
    <div className="flex flex-col gap-5">

      <div>
        <h1 className="page-title">
          Detailed Project Planning
        </h1>

        <p className="page-subtitle">
          Build comprehensive project plans after proposal approval
        </p>
      </div>

      {!canWrite && (
        <div
          role="note"
          className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600"
        >
          Detailed plans are prepared by Project Managers.
          You have view-only access.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
        >
          {notice}
        </div>
      )}

      {loading && (
        <p className="text-sm text-slate-500">
          Loading approved proposals...
        </p>
      )}

      {!loading && proposals.length === 0 && (
        <div className="card">
          <div className="card-body text-sm text-slate-600">
            No approved proposals yet. Detailed planning starts
            once a proposal is approved.

            <Link
              to="/projects/proposals"
              className="font-semibold"
              style={{ color: '#1AACB8' }}
            >
              {' '}Go to Proposals
            </Link>
          </div>
        </div>
      )}

      {proposals.length > 0 && (
        <div className="card">
          <div className="card-body flex items-center gap-4 flex-wrap">

            <div className="flex items-center gap-2">
              <label
                className="form-label mb-0"
                htmlFor="planning-proposal"
              >
                Project:
              </label>

              <select
                id="planning-proposal"
                className="form-input w-72"
                value={selected}
                onChange={e => pickProposal(e.target.value)}
              >
                {proposals.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.proposalCode})
                  </option>
                ))}
              </select>
            </div>

            <span className="badge badge-green">
              Proposal Approved ✓
            </span>

            {plan && (
              <span
                className={`badge ${
                  completed ? 'badge-teal' : 'badge-yellow'
                }`}
              >
                Plan: {plan.planningStatus}
              </span>
            )}

            {plan && (
              <span className="badge badge-blue">
                Volunteers needed:{' '}
                {draft.hr?.volunteersRequired?.trim() || 'not set'}
              </span>
            )}

          </div>
        </div>
      )}

      {plan && meta && key && (
        <>

          {/* Planning section navigation */}
          <div className="card overflow-x-auto">
            <div className="card-body flex items-center gap-1 min-w-max">

              {keys.map((k, i) => (
                <button
                  key={k}
                  onClick={() => setActiveSection(i)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-all border ${
                    i === activeSection
                      ? 'text-white border-transparent'
                      : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                  }`}
                  style={
                    i === activeSection
                      ? {
                          background: style.color,
                          borderColor: style.color,
                        }
                      : {}
                  }
                >
                  {plan.completion[k] === 100 && (
                    <span
                      className={
                        i === activeSection
                          ? 'text-white'
                          : 'text-green-500'
                      }
                    >
                      ✓
                    </span>
                  )}

                  <span>
                    {i + 1}. {plan.sectionMeta[k].title}
                  </span>
                </button>
              ))}

            </div>
          </div>

          {/* Current planning section */}
          <div className="card">

            <div className="card-header">
              <div className="flex items-center gap-3">

                <div
                  className="p-2.5 rounded-xl text-white"
                  style={{ background: style.color }}
                >
                  {style.icon}
                </div>

                <span className="card-title">
                  {meta.title}
                </span>

              </div>

              <div className="text-xs text-slate-400">
                Section {activeSection + 1} of {keys.length}
                {' · '}
                {plan.completion[key]}% of required fields
              </div>
            </div>

            <div className="card-body grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* Consolidated HR staffing section */}
              {key === 'hr' && (
                <div className="md:col-span-2 border border-pink-100 rounded-xl p-4">

                  <div className="mb-4">
                    <h3 className="font-semibold text-slate-800">
                      Staffing Requirements
                    </h3>

                    <p className="text-sm text-slate-500 mt-1">
                      Specify the role requirements and number
                      of positions required for each category.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                    {HR_STAFFING_FIELDS.map(item => (
                      <div
                        key={item.field}
                        className="border border-slate-200 rounded-lg p-4"
                      >

                        <h4 className="font-medium text-slate-700 mb-3">
                          {item.label}
                        </h4>

                        <div className="mb-3">
                          <label
                            className="form-label"
                            htmlFor={`plan-hr-${item.field}`}
                          >
                            Requirements / Role Description
                          </label>

                          <textarea
                            id={`plan-hr-${item.field}`}
                            className="form-input h-24 resize-none"
                            disabled={!canWrite}
                            maxLength={5000}
                            placeholder={`Enter ${item.label.toLowerCase()} requirements...`}
                            value={draft.hr?.[item.field] ?? ''}
                            onChange={e =>
                              setField(item.field, e.target.value)
                            }
                          />
                        </div>

                        <div>
                          <label
                            className="form-label"
                            htmlFor={`plan-hr-${item.countField}`}
                          >
                            Number Required
                          </label>

                          <input
                            id={`plan-hr-${item.countField}`}
                            type="number"
                            min="0"
                            max="500"
                            step="1"
                            className="form-input"
                            disabled={!canWrite}
                            placeholder="Enter number of positions"
                            value={draft.hr?.[item.countField] ?? ''}
                            onChange={e =>
                              setField(item.countField, e.target.value)
                            }
                          />
                        </div>

                      </div>
                    ))}

                  </div>

                  {/* Automatic total */}
                  <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-4 flex items-center justify-between">

                    <div>
                      <p className="text-sm font-medium text-slate-700">
                        Total Required Staff
                      </p>

                      <p className="text-xs text-slate-500 mt-1">
                        Automatically calculated from all four categories.
                      </p>
                    </div>

                    <span className="text-2xl font-bold text-pink-600">
                      {totalRequiredStaff}
                    </span>

                  </div>

                </div>
              )}

              {/* Other HR fields and all non-HR section fields */}
              {meta.fields
                .filter(field =>
                  key !== 'hr' ||
                  !HR_STAFFING_FIELD_KEYS.has(field)
                )
                .map(field => {

                  const required = meta.required.includes(field);

                  const id = `plan-${key}-${field}`;

                  const label = (
                    <label
                      className="form-label"
                      htmlFor={id}
                    >
                      {LABELS[field] ?? field}

                      {required && (
                        <span className="text-red-500">
                          {' '}*
                        </span>
                      )}
                    </label>
                  );

                  const value = draft[key]?.[field] ?? '';

                  const isNumber =
                    field === 'volunteersRequired' ||
                    field.endsWith('Count') ||
                    field === 'staffQuantity' ||
                    field === 'totalSalaryCost';

                  return (
                    <div
                      key={field}
                      className={
                        LONG.test(field)
                          ? 'md:col-span-2'
                          : ''
                      }
                    >

                      {label}

                      {LONG.test(field) && !field.endsWith('Count') ? (

                        <textarea
                          id={id}
                          className="form-input h-20 resize-none"
                          disabled={!canWrite}
                          maxLength={5000}
                          placeholder={`Enter ${(LABELS[field] ?? field).toLowerCase()}...`}
                          value={value}
                          onChange={e =>
                            setField(field, e.target.value)
                          }
                        />

                      ) : (

                        <input
                          id={id}
                          className="form-input"
                          disabled={!canWrite}
                          maxLength={5000}
                          type={
                            field === 'joiningDate'
                              ? 'date'
                              : isNumber
                                ? 'number'
                                : 'text'
                          }
                          min={isNumber ? 0 : undefined}
                          step={
                            field === 'totalSalaryCost'
                              ? '0.01'
                              : 1
                          }
                          placeholder={`Enter ${(LABELS[field] ?? field).toLowerCase()}...`}
                          value={value}
                          onChange={e =>
                            setField(field, e.target.value)
                          }
                        />

                      )}

                    </div>
                  );
                })}

            </div>

            {/* Submit staffing requirements */}
            {key === 'hr' && canWrite && (
              <div className="px-6 pb-4">

                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy}
                  onClick={() => void submitHrRequirements()}
                >
                  {busy
                    ? 'Submitting…'
                    : 'Submit staffing requirements to HR'}
                </button>

                <p className="mt-2 text-xs text-slate-500">
                  This creates HR requirement records and sends
                  in-app notifications to HR department users and Admins.
                </p>

              </div>
            )}

            {/* Save and navigation buttons */}
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3 flex-wrap">

              <button
                className="btn-secondary"
                onClick={() =>
                  setActiveSection(s => Math.max(0, s - 1))
                }
                disabled={activeSection === 0}
              >
                ← Previous
              </button>

              {canWrite && (
                <div className="flex gap-3">

                  <button
                    className="btn-primary"
                    disabled={busy}
                    onClick={() => void saveAndContinue()}
                  >
                    {busy
                      ? 'Saving…'
                      : activeSection === keys.length - 1
                        ? 'Save Plan'
                        : 'Save & Continue →'}
                  </button>

                  {activeSection === keys.length - 1 && !completed && (
                    <button
                      className="btn-primary"
                      disabled={busy}
                      onClick={() => void finalise()}
                    >
                      Finalise Plan
                    </button>
                  )}

                </div>
              )}

            </div>

          </div>

          {/* Department and responsibility areas */}
          <div className="card">

            <div className="card-header">

              <span className="card-title">
                Department / Responsibility Areas
              </span>

              <span className="text-xs text-slate-400">
                {plan.departments.length} Departments
              </span>

            </div>

            <div className="card-body grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">

              {plan.departments.map(d => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() =>
                    setActiveDept(
                      activeDept === d.id ? null : d.id
                    )
                  }
                  className={`border rounded-xl p-3 text-center transition-all ${
                    activeDept === d.id
                      ? 'border-teal-400 bg-teal-50'
                      : 'border-slate-200 hover:border-teal-300 hover:bg-teal-50'
                  }`}
                >

                  <div
                    className="w-8 h-8 rounded-full mx-auto mb-2 flex items-center justify-center"
                    style={{ background: '#E6F7F9' }}
                  >
                    <Briefcase
                      size={14}
                      style={{ color: '#1AACB8' }}
                    />
                  </div>

                  <div className="text-xs font-semibold text-slate-700">
                    {d.name}
                  </div>

                  <div className="text-[11px] text-slate-400 mt-1">
                    {deptDraft[d.id]?.responsible || 'Unassigned'}
                  </div>

                </button>
              ))}

            </div>

            {dept && (
              <div className="px-6 pb-5 grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-100 pt-4">

                <div>
                  <label
                    className="form-label"
                    htmlFor="dept-responsible"
                  >
                    Responsible person — {dept.name}
                  </label>

                  <input
                    id="dept-responsible"
                    className="form-input"
                    disabled={!canWrite}
                    maxLength={1000}
                    value={deptDraft[dept.id]?.responsible ?? ''}
                    onChange={e =>
                      setDeptDraft(d => ({
                        ...d,
                        [dept.id]: {
                          ...d[dept.id],
                          responsible: e.target.value,
                        },
                      }))
                    }
                  />
                </div>

                <div>
                  <label
                    className="form-label"
                    htmlFor="dept-notes"
                  >
                    Notes
                  </label>

                  <input
                    id="dept-notes"
                    className="form-input"
                    disabled={!canWrite}
                    maxLength={1000}
                    value={deptDraft[dept.id]?.notes ?? ''}
                    onChange={e =>
                      setDeptDraft(d => ({
                        ...d,
                        [dept.id]: {
                          ...d[dept.id],
                          notes: e.target.value,
                        },
                      }))
                    }
                  />
                </div>

                {canWrite && (
                  <div className="md:col-span-2">
                    <button
                      className="btn-secondary"
                      disabled={busy}
                      onClick={() =>
                        void persist(`${dept.name} saved.`)
                      }
                    >
                      Save Department
                    </button>
                  </div>
                )}

              </div>
            )}

          </div>

        </>
      )}

    </div>
  );
}
