import { useEffect, useRef, useState } from 'react';
import { Plus, Eye, Edit3, CheckCircle2, AlertCircle, RefreshCw, DollarSign, Calendar, Award, X, Download } from 'lucide-react';
import { Avatar, DataTable, DetailDrawer, FilterBar, InfoGrid, Modal, PhoneField, SectionTitle, SelectField, StatusBadge, SubTabs, TextField, ACCENT, type Column } from '../../../components/people';
import LeaveBalanceSummary from '../../../components/people/LeaveBalanceSummary';
import { peopleApi, type EmployeeLeaveBalances, type EmployeeLeaveSummary, type StaffProfile, type Department, type StaffAttendanceRecord, type StaffLeaveApplication, type StaffPerformanceReview, type StaffPayrollRecord } from '../../../services/peopleApi';
import { getIndianNationalHolidays } from '../../../data/nationalHolidays';
import { isValidEmail } from '../../../lib/validation';
import { openEmployeeDocumentInNewTab, printEmployeeReport } from '../../../lib/employeeReport';

interface Props {
  departments: Department[];
  addOpen?: boolean;
  setAddOpen?: (b: boolean) => void;
  onRefreshStats?: () => void;
}

const SUB_TABS = ['Personal Details', 'Employment Info', 'Qualifications', 'Documents & Banking', 'Leave History', 'Attendance History', 'Performance', 'Salary & Payroll'];
const EMPLOYEE_DOCUMENT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.jpe,.jfif,.webp,.gif,.bmp,.dib,.tif,.tiff,.avif,.heic,.heif,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv';

type EmployeeDocumentField = 'aadhaarCardUrl' | 'panCardUrl' | 'resumeUrl' | 'otherDocuments';

type EmployeeEditForm = {
  fullName: string;
  email: string;
  phone: string;
  jobTitle: string;
  departmentId: string;
  employmentType: string;
  salary: string;
  status: StaffProfile['status'];
  hiredOn: string;
  gender: string;
  dateOfBirth: string;
  address: string;
  emergencyContact: string;
  aadhaarCardUrl: string;
  panCardUrl: string;
  resumeUrl: string;
  otherDocuments: { name: string; url: string }[];
};

const blankForm = {
  fullName: '',
  email: '',
  phone: '',
  jobTitle: '',
  departmentId: '',
  employmentType: 'Full-time',
  salary: '',
  status: 'Active' as const,
  hiredOn: new Date().toISOString().slice(0, 10),
  gender: 'Female',
  dateOfBirth: '',
  address: '',
  emergencyContact: '',
  degree: '',
  institution: '',
  aadhaarCardUrl: '',
  panCardUrl: '',
  resumeUrl: '',
  otherDocuments: [] as { name: string; url: string }[],
  bankAccountHolderName: '',
  bankAccountNumber: '',
  ifscCode: '',
  bankName: '',
  branchDetails: '',
};

function countWorkingLeaveDays(startsOn: string, endsOn: string) {
  const cursor = new Date(`${startsOn}T00:00:00Z`);
  const end = new Date(`${endsOn}T00:00:00Z`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime()) || cursor > end) return 0;

  const holidays = new Set<string>();
  for (let year = cursor.getUTCFullYear(); year <= end.getUTCFullYear(); year += 1) {
    for (const holiday of getIndianNationalHolidays(year)) holidays.add(holiday.date);
  }

  let count = 0;
  while (cursor <= end) {
    if (cursor.getUTCDay() !== 0 && !holidays.has(cursor.toISOString().slice(0, 10))) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

function formatAttendanceTime(value?: string | null) {
  return value
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(value))
    : '—';
}

export default function EmployeesTab({ departments, addOpen = false, setAddOpen, onRefreshStats }: Props) {
  const [employees, setEmployees] = useState<StaffProfile[]>([]);
  const [leaveSummary, setLeaveSummary] = useState<EmployeeLeaveSummary | null>(null);
  const [leaveSummaryError, setLeaveSummaryError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [selectedStaff, setSelectedStaff] = useState<StaffProfile | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [subTab, setSubTab] = useState(SUB_TABS[0]);

  // Drawer-loaded sub-records
  const [staffLeaves, setStaffLeaves] = useState<StaffLeaveApplication[]>([]);
  const [staffLeaveBalances, setStaffLeaveBalances] = useState<EmployeeLeaveBalances | null>(null);
  const [staffAttendance, setStaffAttendance] = useState<StaffAttendanceRecord[]>([]);
  const [staffPerformance, setStaffPerformance] = useState<StaffPerformanceReview[]>([]);
  const [staffPayroll, setStaffPayroll] = useState<StaffPayrollRecord[]>([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subError, setSubError] = useState('');
  const detailRequestId = useRef(0);
  const [profileDocumentError, setProfileDocumentError] = useState('');
  const [profileDocumentUploading, setProfileDocumentUploading] = useState(false);

  // Add Modal state
  const [localAddOpen, setLocalAddOpen] = useState(false);
  const isAddOpen = setAddOpen ? addOpen : localAddOpen;
  const setIsAddOpen = setAddOpen || setLocalAddOpen;
  const [form, setForm] = useState(blankForm);
  const [formError, setFormError] = useState('');
  const [documentUploadError, setDocumentUploadError] = useState('');
  const [uploadingDocuments, setUploadingDocuments] = useState<Record<EmployeeDocumentField, boolean>>({
    aadhaarCardUrl: false,
    panCardUrl: false,
    resumeUrl: false,
    otherDocuments: false,
  });
  const [saving, setSaving] = useState(false);

  // Edit Modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<EmployeeEditForm | null>(null);
  const [editError, setEditError] = useState('');
  const [emergencyContactEdited, setEmergencyContactEdited] = useState(false);
  const [editUploadingDocuments, setEditUploadingDocuments] = useState<Record<EmployeeDocumentField, boolean>>({
    aadhaarCardUrl: false,
    panCardUrl: false,
    resumeUrl: false,
    otherDocuments: false,
  });

  const fetchEmployees = async () => {
    setLoading(true);
    setError(null);
    setLeaveSummaryError('');
    try {
      const res = await peopleApi.getEmployees();
      setEmployees(res.items);
      try {
        setLeaveSummary(await peopleApi.getStaffLeaveSummary());
      } catch (summaryError) {
        setLeaveSummary(null);
        setLeaveSummaryError(summaryError instanceof Error ? summaryError.message : 'Unable to load leave summaries.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch employees.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchEmployees();
  }, []);

  const showNotification = (msg: string) => {
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 3500);
  };

  const openDocumentPreview = (event: React.MouseEvent<HTMLAnchorElement>, name: string, url: string) => {
    event.preventDefault();
    void openEmployeeDocumentInNewTab({ name, url }).catch(error => {
      alert(error instanceof Error ? error.message : 'Unable to preview this document.');
    });
  };

  const uploadDocument = async (field: EmployeeDocumentField, file: File): Promise<boolean> => {
    setDocumentUploadError('');
    setUploadingDocuments(current => ({ ...current, [field]: true }));
    try {
      const uploaded = await peopleApi.uploadFile(file);
      if (field === 'otherDocuments') {
        setForm(current => ({
          ...current,
          otherDocuments: [...current.otherDocuments, { name: uploaded.originalName, url: uploaded.url }],
        }));
      } else {
        setForm(current => ({ ...current, [field]: uploaded.url }));
      }
      return true;
    } catch (err) {
      setDocumentUploadError(err instanceof Error ? err.message : 'Document upload failed.');
      return false;
    } finally {
      setUploadingDocuments(current => ({ ...current, [field]: false }));
    }
  };

  const uploadProfileDocument = async (field: Exclude<EmployeeDocumentField, 'otherDocuments'>, file: File) => {
    if (!selectedStaff) return;
    setProfileDocumentError('');
    setProfileDocumentUploading(true);
    try {
      const uploaded = await peopleApi.uploadFile(file);
      const updated = await peopleApi.updateEmployee(selectedStaff.id, { [field]: uploaded.url });
      setEmployees(current => current.map(employee => employee.id === updated.id ? updated : employee));
      setSelectedStaff(updated);
      showNotification(`${uploaded.originalName} added to ${updated.fullName}'s profile.`);
    } catch (err) {
      setProfileDocumentError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setProfileDocumentUploading(false);
    }
  };

  const uploadOtherProfileDocuments = async (files: File[]) => {
    if (!selectedStaff || !files.length) return;
    setProfileDocumentError('');
    setProfileDocumentUploading(true);
    try {
      const documents = [...(selectedStaff.otherDocuments ?? [])];
      for (const file of files) {
        const uploaded = await peopleApi.uploadFile(file);
        documents.push({ name: uploaded.originalName, url: uploaded.url });
      }
      const updated = await peopleApi.updateEmployee(selectedStaff.id, { otherDocuments: documents });
      setEmployees(current => current.map(employee => employee.id === updated.id ? updated : employee));
      setSelectedStaff(updated);
      showNotification(`${files.length} scanned document${files.length === 1 ? '' : 's'} added to ${updated.fullName}'s profile.`);
    } catch (err) {
      setProfileDocumentError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setProfileDocumentUploading(false);
    }
  };

  const documentField = (label: string, field: Exclude<EmployeeDocumentField, 'otherDocuments'>) => (
    <label className="form-label">
      {label}
      <input
        type="file"
        accept={EMPLOYEE_DOCUMENT_ACCEPT}
        className="application-underline form-input mt-1 !py-2 text-xs"
        disabled={uploadingDocuments[field]}
        required={!form[field]}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) void uploadDocument(field, file);
          event.currentTarget.value = '';
        }}
      />
      {uploadingDocuments[field] ? (
        <span className="mt-1 block text-xs text-blue-600">Uploading…</span>
      ) : form[field] ? (
        <a href={form[field]} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-blue-700 hover:underline">
          View uploaded document
        </a>
      ) : null}
    </label>
  );

  const editDocumentField = (label: string, field: Exclude<EmployeeDocumentField, 'otherDocuments'>) => {
    if (!editForm) return null;
    return (
      <div>
        <label className="form-label" htmlFor={`edit-employee-${field}`}>{label}</label>
        <input
          id={`edit-employee-${field}`}
          type="file"
          accept={EMPLOYEE_DOCUMENT_ACCEPT}
          className="form-input mt-1 !py-2 text-xs"
          disabled={editUploadingDocuments[field]}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            setEditError('');
            setEditUploadingDocuments(current => ({ ...current, [field]: true }));
            void peopleApi.uploadFile(file)
              .then(uploaded => setEditForm((current: any) => ({ ...current, [field]: uploaded.url })))
              .catch(error => setEditError(error instanceof Error ? error.message : 'Document upload failed.'))
              .finally(() => setEditUploadingDocuments(current => ({ ...current, [field]: false })));
          }}
        />
        {editUploadingDocuments[field] ? (
          <span className="mt-1 block text-xs text-teal-700">Uploading…</span>
        ) : editForm[field] ? (
          <a href={editForm[field]} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-blue-700 hover:underline">
            View current document
          </a>
        ) : (
          <span className="mt-1 block text-xs font-normal text-slate-400">No document uploaded</span>
        )}
      </div>
    );
  };

  const uploadEditOtherDocuments = (files: File[]) => {
    if (!files.length) return;
    setEditError('');
    setEditUploadingDocuments(current => ({ ...current, otherDocuments: true }));
    void (async () => {
      for (const file of files) {
        const uploaded = await peopleApi.uploadFile(file);
        setEditForm((current: any) => ({
          ...current,
          otherDocuments: [...(current.otherDocuments ?? []), { name: uploaded.originalName, url: uploaded.url }],
        }));
      }
    })()
      .catch(error => setEditError(error instanceof Error ? error.message : 'Document upload failed.'))
      .finally(() => setEditUploadingDocuments(current => ({ ...current, otherDocuments: false })));
  };

  const loadStaffHistory = async (staff: StaffProfile) => {
    const requestId = ++detailRequestId.current;
    setSubLoading(true);
    setSubError('');
    setStaffLeaves([]);
    setStaffLeaveBalances(null);
    setStaffAttendance([]);
    setStaffPerformance([]);
    setStaffPayroll([]);
    try {
      const [leavesRes, attendanceRes, perfRes, payrollRes, leaveBalances] = await Promise.all([
        peopleApi.getStaffLeaves({ staffId: staff.id }),
        peopleApi.getStaffAttendance({ staffId: staff.id }),
        peopleApi.getStaffPerformance({ staffId: staff.id }),
        peopleApi.getStaffPayroll({ staffId: staff.id }),
        peopleApi.getStaffLeaveBalances(staff.id),
      ]);
      if (requestId !== detailRequestId.current) return;
      setStaffLeaves(leavesRes.items);
      setStaffLeaveBalances(leaveBalances);
      setStaffAttendance(attendanceRes.items.filter(record => record.staffId === staff.id));
      setStaffPerformance(perfRes.items);
      setStaffPayroll(payrollRes.items);
    } catch (err) {
      if (requestId === detailRequestId.current) {
        setSubError(err instanceof Error ? err.message : 'Unable to load this employee’s history.');
      }
    } finally {
      if (requestId === detailRequestId.current) setSubLoading(false);
    }
  };

  // When an employee is selected, fetch their attendance, leave, performance, and payroll history.
  const openDetail = (staff: StaffProfile) => {
    setSelectedStaff(staff);
    setDetailOpen(true);
    setSubTab(SUB_TABS[0]);
    void loadStaffHistory(staff);
  };

  // Add new employee
  const handleAddSubmit = async () => {
    setFormError('');
    if (!form.fullName.trim()) { setFormError('Full name is required.'); return; }
    if (!form.jobTitle.trim()) { setFormError('Job title / designation is required.'); return; }
    if (!form.departmentId) { setFormError('Department is required.'); return; }
    if (!form.email.trim()) { setFormError('Email address is required.'); return; }
    if (!form.phone.trim()) { setFormError('Phone number is required.'); return; }
    if (!form.hiredOn) { setFormError('Hired / joining date is required.'); return; }
    if (!form.gender) { setFormError('Gender is required.'); return; }
    if (!form.dateOfBirth) { setFormError('Date of birth is required.'); return; }
    if (!form.address.trim()) { setFormError('Address is required.'); return; }
    if (!form.emergencyContact.trim()) { setFormError('Emergency contact is required.'); return; }
    if (!form.degree.trim() || !form.institution.trim()) { setFormError('Educational qualification and institution are required.'); return; }
    if (!form.aadhaarCardUrl) { setFormError('Aadhaar Card document is required.'); return; }
    if (!form.panCardUrl) { setFormError('PAN Card document is required.'); return; }
    if (!form.resumeUrl) { setFormError('CV / Resume document is required.'); return; }
    if (!form.bankAccountHolderName.trim() || !form.bankAccountNumber.trim() || !form.ifscCode.trim() || !form.bankName.trim() || !form.branchDetails.trim()) {
      setFormError('All bank details are required.');
      return;
    }
    if (form.email && !isValidEmail(form.email)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (form.salary && Number(form.salary) < 0) {
      setFormError('Salary cannot be negative.');
      return;
    }
    if (Object.values(uploadingDocuments).some(Boolean)) {
      setFormError('Wait for document uploads to finish before adding the employee.');
      return;
    }

    setSaving(true);
    try {
      const nextNum =
        employees.reduce((max, employee) => {
          const match = /^EMP-(\d+)$/.exec(employee.employeeCode);
          return match ? Math.max(max, Number(match[1])) : max;
        }, 0) + 1;
      const empCode = `EMP-${String(nextNum).padStart(3, '0')}`;

      const payload: Partial<StaffProfile> = {
        employeeCode: empCode,
        fullName: form.fullName.trim(),
        email: form.email.trim() || undefined,
        phone: form.phone.trim() || undefined,
        jobTitle: form.jobTitle.trim(),
        departmentId: form.departmentId || undefined,
        employmentType: form.employmentType,
        salary: form.salary ? Number(form.salary) : undefined,
        status: form.status,
        hiredOn: form.hiredOn || undefined,
        gender: form.gender,
        dateOfBirth: form.dateOfBirth || undefined,
        address: form.address.trim() || undefined,
        emergencyContact: form.emergencyContact.trim() || undefined,
        qualifications: form.degree ? [{ degree: form.degree, institution: form.institution }] : [],
        aadhaarCardUrl: form.aadhaarCardUrl || undefined,
        panCardUrl: form.panCardUrl || undefined,
        resumeUrl: form.resumeUrl || undefined,
        otherDocuments: form.otherDocuments,
        bankAccountHolderName: form.bankAccountHolderName.trim() || undefined,
        bankAccountNumber: form.bankAccountNumber.trim() || undefined,
        ifscCode: form.ifscCode.trim().toUpperCase() || undefined,
        bankName: form.bankName.trim() || undefined,
        branchDetails: form.branchDetails.trim() || undefined,
      };

      const created = await peopleApi.createEmployee(payload);
      setEmployees(prev => [created, ...prev]);
      setForm({ ...blankForm, otherDocuments: [] });
      setDocumentUploadError('');
      setIsAddOpen(false);
      showNotification(`Employee ${created.fullName} (${created.employeeCode}) added successfully.`);
      if (onRefreshStats) onRefreshStats();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save employee record.');
    } finally {
      setSaving(false);
    }
  };

  // Edit employee
  const startEdit = () => {
    if (!selectedStaff) return;
    const emergencyContact = selectedStaff.emergencyContact || '';
    setEditForm({
      fullName: selectedStaff.fullName,
      email: selectedStaff.email || '',
      phone: selectedStaff.phone || '',
      jobTitle: selectedStaff.jobTitle,
      departmentId: selectedStaff.departmentId || '',
      employmentType: selectedStaff.employmentType || 'Full-time',
      salary: selectedStaff.salary ? String(selectedStaff.salary) : '',
      status: selectedStaff.status,
      hiredOn: selectedStaff.hiredOn || '',
      gender: selectedStaff.gender || 'Female',
      dateOfBirth: selectedStaff.dateOfBirth || '',
      address: selectedStaff.address || '',
      emergencyContact,
      aadhaarCardUrl: selectedStaff.aadhaarCardUrl || '',
      panCardUrl: selectedStaff.panCardUrl || '',
      resumeUrl: selectedStaff.resumeUrl || '',
      otherDocuments: selectedStaff.otherDocuments ?? [],
    });
    setEmergencyContactEdited(false);
    setEditError('');
    setDetailOpen(false);
    setEditUploadingDocuments({
      aadhaarCardUrl: false,
      panCardUrl: false,
      resumeUrl: false,
      otherDocuments: false,
    });
    setEditOpen(true);
  };

  const handleEditSubmit = async () => {
    if (!selectedStaff || !editForm) return;
    setEditError('');
    if (!editForm.fullName.trim()) {
      setEditError('Full name is required.');
      return;
    }
    if (!editForm.jobTitle.trim()) {
      setEditError('Job title is required.');
      return;
    }
    if (editForm.email && !isValidEmail(editForm.email)) {
      setEditError('Valid email format is required.');
      return;
    }
    if (editForm.salary && Number(editForm.salary) < 0) {
      setEditError('Salary cannot be negative.');
      return;
    }
    if (Object.values(editUploadingDocuments).some(Boolean)) {
      setEditError('Wait for document uploads to finish before saving changes.');
      return;
    }

    setSaving(true);
    try {
      const updated = await peopleApi.updateEmployee(selectedStaff.id, {
        fullName: editForm.fullName.trim(),
        email: editForm.email.trim() || null,
        ...(editForm.phone !== (selectedStaff.phone || '')
          ? { phone: editForm.phone.trim() || null }
          : {}),
        jobTitle: editForm.jobTitle.trim(),
        departmentId: editForm.departmentId || null,
        employmentType: editForm.employmentType,
        salary: editForm.salary ? Number(editForm.salary) : null,
        status: editForm.status,
        hiredOn: editForm.hiredOn || null,
        gender: editForm.gender,
        dateOfBirth: editForm.dateOfBirth || null,
        address: editForm.address.trim(),
        ...(emergencyContactEdited ? { emergencyContact: editForm.emergencyContact } : {}),
        ...(editForm.aadhaarCardUrl ? { aadhaarCardUrl: editForm.aadhaarCardUrl } : {}),
        ...(editForm.panCardUrl ? { panCardUrl: editForm.panCardUrl } : {}),
        ...(editForm.resumeUrl ? { resumeUrl: editForm.resumeUrl } : {}),
        otherDocuments: editForm.otherDocuments ?? [],
      });

      setEmployees(prev => prev.map(e => (e.id === updated.id ? updated : e)));
      setSelectedStaff(updated);
      setEditOpen(false);
      showNotification(`Employee ${updated.fullName} updated successfully.`);
      if (onRefreshStats) onRefreshStats();
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update employee.');
    } finally {
      setSaving(false);
    }
  };

  // Toggle status (Active / Inactive)
  const toggleStatus = async (staff: StaffProfile, newStatus: 'Active' | 'Inactive' | 'On Leave') => {
    try {
      const updated = await peopleApi.updateEmployee(staff.id, { status: newStatus });
      setEmployees(prev => prev.map(e => (e.id === updated.id ? updated : e)));
      if (selectedStaff?.id === staff.id) setSelectedStaff(updated);
      showNotification(`Status for ${staff.fullName} updated to ${newStatus}.`);
      if (onRefreshStats) onRefreshStats();
    } catch (err: any) {
      alert(err?.message || 'Failed to update status.');
    }
  };

  const departmentMap = new Map(departments.map(d => [d.id, d.name]));

  // Filtering
  const filteredEmployees = employees.filter(e => {
    const term = search.toLowerCase();
    const matchSearch =
      e.fullName.toLowerCase().includes(term) ||
      (e.email || '').toLowerCase().includes(term) ||
      e.employeeCode.toLowerCase().includes(term) ||
      e.jobTitle.toLowerCase().includes(term);
    const matchDept = deptFilter === 'All' || e.departmentId === deptFilter;
    const matchStatus = statusFilter === 'All' || e.status === statusFilter;
    return matchSearch && matchDept && matchStatus;
  });
  const selectedStaffAttendance = selectedStaff
    ? staffAttendance
      .filter(record => record.staffId === selectedStaff.id)
      .sort((left, right) => right.attendanceDate.localeCompare(left.attendanceDate))
    : [];
  const leaveDaysByEmployee = new Map(
    (leaveSummary?.items ?? []).map(item => [item.staffId, item.leaveDaysByType]),
  );

  const columns: Column<StaffProfile>[] = [
    {
      header: 'Employee',
      render: e => (
        <div className="flex items-center gap-3">
          <Avatar name={e.fullName} color={ACCENT.hr} />
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-100">{e.fullName}</div>
            <div className="text-[11px] text-slate-400">
              {e.employeeCode} {e.email ? `· ${e.email}` : ''}
            </div>
          </div>
        </div>
      ),
    },
    {
      header: 'Department',
      render: e => e.departmentId ? departmentMap.get(e.departmentId) || e.departmentId : '—',
    },
    {
      header: 'Designation / Role',
      render: e => <span className="font-medium text-slate-700 dark:text-slate-200">{e.jobTitle}</span>,
    },
    {
      header: 'Status',
      render: e => <StatusBadge status={e.status} />,
    },
    {
      header: 'Hired Date',
      render: e => <span className="text-xs text-slate-500">{e.hiredOn || '—'}</span>,
    },
    {
      header: `Approved leave days${leaveSummary ? ` (${leaveSummary.year})` : ''}`,
      render: e => {
        const leaveDays = leaveDaysByEmployee.get(e.id) ?? [];
        return leaveSummaryError
          ? <span className="text-xs text-rose-600">Unavailable</span>
          : leaveDays.length
            ? <div className="flex flex-wrap gap-1.5">{leaveDays.map(item => (
              <span key={item.leaveType} className="rounded-full bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-800">
                {item.leaveType}: {item.days}
              </span>
            ))}</div>
            : <span className="text-xs text-slate-400">None</span>;
      },
    },
    {
      header: 'Salary',
      render: e => (
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          {e.salary ? `₹${Number(e.salary).toLocaleString()}` : '—'}
        </span>
      ),
    },
    {
      header: '',
      render: e => (
        <button
          className="p-1.5 rounded hover:bg-teal-50 dark:hover:bg-slate-800 text-slate-400 hover:text-teal-600 transition-colors"
          aria-label={`View details of ${e.fullName}`}
          onClick={ev => {
            ev.stopPropagation();
            openDetail(e);
          }}
          title="View profile"
        >
          <Eye size={15} />
        </button>
      ),
    },
  ];

  const deptOptions = [{ label: 'All Departments', value: 'All' }, ...departments.map(d => ({ label: d.name, value: d.id }))];

  return (
    <div className="flex flex-col gap-4">
      {actionSuccess && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-emerald-800 dark:text-emerald-200 text-sm">
          <CheckCircle2 size={16} className="text-emerald-600" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between text-rose-800 dark:text-rose-200 text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="text-rose-600" />
            <span>{error}</span>
          </div>
          <button onClick={fetchEmployees} className="btn-secondary text-xs py-1 px-2.5">
            Retry
          </button>
        </div>
      )}

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search by name, code, email, title…"
        filters={[
          {
            label: 'Departments',
            value: deptFilter,
            options: ['All', ...departments.map(d => d.name)],
            onChange: v => {
              if (v === 'All') setDeptFilter('All');
              else {
                const found = departments.find(d => d.name === v);
                setDeptFilter(found ? found.id : 'All');
              }
            },
          },
          {
            label: 'Status',
            value: statusFilter,
            options: ['All', 'Active', 'On Leave', 'Inactive'],
            onChange: setStatusFilter,
          },
        ]}
      />

      <div className="card overflow-hidden">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="card-title">Employee Directory ({filteredEmployees.length})</h2>
            {loading && <RefreshCw size={14} className="animate-spin text-teal-600" />}
          </div>
          <button className="btn-primary" onClick={() => setIsAddOpen(true)}>
            <Plus size={14} /> Add Employee
          </button>
        </div>
        <DataTable
          columns={columns}
          rows={filteredEmployees}
          rowKey={e => e.id}
          onRowClick={openDetail}
          emptyTitle="No employee records found"
        />
        {leaveSummaryError && <p role="alert" className="border-t border-rose-100 px-4 py-3 text-xs text-rose-700">Leave totals could not be loaded: {leaveSummaryError}</p>}
      </div>

      {/* Add Employee Modal */}
      <Modal
        open={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Add New Employee"
        submitLabel={saving ? 'Saving...' : 'Add Employee'}
        onSubmit={handleAddSubmit}
        wide
      >
        {formError && (
          <div className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-rose-700 text-xs mb-3 flex items-center gap-2">
            <AlertCircle size={14} />
            <span>{formError}</span>
          </div>
        )}
        <TextField
          label="Full Name"
          value={form.fullName}
          onChange={v => setForm(f => ({ ...f, fullName: v }))}
          required
          wide
          underline
        />
        <TextField
          label="Designation / Role"
          value={form.jobTitle}
          onChange={v => setForm(f => ({ ...f, jobTitle: v }))}
          placeholder="e.g. Program Coordinator"
          required
          underline
        />
        <SelectField
          label="Department"
          value={form.departmentId}
          onChange={v => setForm(f => ({ ...f, departmentId: v }))}
          options={departments.map(d => ({ label: d.name, value: d.id }))}
          required
          underline
        />
        <TextField
          label="Email Address"
          type="email"
          value={form.email}
          onChange={v => setForm(f => ({ ...f, email: v }))}
          required
          underline
        />
        <PhoneField
          label="Phone Number"
          value={form.phone}
          onChange={v => setForm(f => ({ ...f, phone: v }))}
          required
          underline
        />
        <SelectField
          label="Employment Type"
          value={form.employmentType}
          onChange={v => setForm(f => ({ ...f, employmentType: v }))}
          options={['Full-time', 'Part-time', 'Contract', 'Consultant']}
          required
          underline
        />
        <TextField
          label="Monthly Salary (₹)"
          type="number"
          value={form.salary}
          onChange={v => setForm(f => ({ ...f, salary: v }))}
          placeholder="e.g. 40000"
          underline
        />
        <TextField
          label="Hired / Joining Date"
          type="date"
          value={form.hiredOn}
          onChange={v => setForm(f => ({ ...f, hiredOn: v }))}
          required
          underline
        />
        <SelectField
          label="Status"
          value={form.status}
          onChange={v => setForm(f => ({ ...f, status: v as any }))}
          options={['Active', 'On Leave', 'Inactive']}
          required
          underline
        />
        <SelectField
          label="Gender"
          value={form.gender}
          onChange={v => setForm(f => ({ ...f, gender: v }))}
          options={['Female', 'Male', 'Other']}
          required
          underline
        />
        <TextField
          label="Date of Birth"
          type="date"
          value={form.dateOfBirth}
          onChange={v => setForm(f => ({ ...f, dateOfBirth: v }))}
          required
          underline
        />
        <TextField
          label="Address"
          value={form.address}
          onChange={v => setForm(f => ({ ...f, address: v }))}
          wide
          required
          underline
        />
        <PhoneField
          label="Emergency Contact Number"
          value={form.emergencyContact}
          onChange={v => setForm(f => ({ ...f, emergencyContact: v }))}
          required
          underline
        />
        <TextField
          label="Educational Qualification"
          value={form.degree}
          onChange={v => setForm(f => ({ ...f, degree: v }))}
          placeholder="e.g. B.Tech / MBA / MSW"
          required
          underline
        />
        <TextField
          label="Institution / University"
          value={form.institution}
          onChange={v => setForm(f => ({ ...f, institution: v }))}
          placeholder="e.g. Pune University"
          wide
          required
          underline
        />
        <div className="border-t border-slate-200 pt-4">
          <h3 className="mb-3 text-sm font-extrabold text-slate-800">Personal and KYC Documents</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {documentField('Aadhaar Card', 'aadhaarCardUrl')}
            {documentField('PAN Card', 'panCardUrl')}
            {documentField('CV / Resume', 'resumeUrl')}
            <label className="form-label">
              Other Documents
              <input
                type="file"
                accept={EMPLOYEE_DOCUMENT_ACCEPT}
                multiple
                className="application-underline form-input mt-1 !py-2 text-xs"
                disabled={uploadingDocuments.otherDocuments}
                onChange={event => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = '';
                  void (async () => {
                    for (const file of files) {
                      if (!await uploadDocument('otherDocuments', file)) break;
                    }
                  })();
                }}
              />
              {uploadingDocuments.otherDocuments && <span className="mt-1 block text-xs text-blue-600">Uploading…</span>}
              {form.otherDocuments.map(document => (
                <span key={document.url} className="mt-1 flex items-center justify-between gap-2 text-xs">
                  <a href={document.url} target="_blank" rel="noreferrer" className="truncate font-semibold text-blue-700 hover:underline">{document.name}</a>
                  <button type="button" aria-label={`Remove ${document.name}`} title="Remove document" className="people-close-button" onClick={() => setForm(current => ({ ...current, otherDocuments: current.otherDocuments.filter(item => item.url !== document.url) }))}><X size={18} /></button>
                </span>
              ))}
            </label>
          </div>
          {documentUploadError && <p role="alert" className="mt-2 text-xs text-rose-600">{documentUploadError}</p>}
        </div>
        <div className="border-t border-slate-200 pt-4">
          <h3 className="mb-3 text-sm font-extrabold text-slate-800">Bank Details</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Bank Account Holder Name" value={form.bankAccountHolderName} onChange={v => setForm(current => ({ ...current, bankAccountHolderName: v }))} required underline />
            <TextField label="Bank Account Number" value={form.bankAccountNumber} onChange={v => setForm(current => ({ ...current, bankAccountNumber: v }))} required underline />
            <TextField label="IFSC Code" value={form.ifscCode} onChange={v => setForm(current => ({ ...current, ifscCode: v.toUpperCase() }))} required underline />
            <TextField label="Bank Name" value={form.bankName} onChange={v => setForm(current => ({ ...current, bankName: v }))} required underline />
            <TextField label="Branch Details" value={form.branchDetails} onChange={v => setForm(current => ({ ...current, branchDetails: v }))} wide required underline />
          </div>
        </div>
      </Modal>

      {/* Edit Employee Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Employee Profile"
        submitLabel={saving ? 'Updating...' : 'Save Changes'}
        onSubmit={handleEditSubmit}
        wide
      >
        {editError && (
          <div className="col-span-full flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            <AlertCircle size={14} />
            <span>{editError}</span>
          </div>
        )}
        {editForm && (
          <>
        <section className="col-span-full rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="mb-3 border-b border-slate-200 pb-2">
            <h3 className="text-sm font-bold text-slate-800">Personal & contact</h3>
            <p className="mt-1 text-xs text-slate-500">Update the employee’s identity and contact information.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Full name" value={editForm.fullName || ''} onChange={v => setEditForm((f: any) => ({ ...f, fullName: v }))} required />
            <TextField label="Email address" type="email" value={editForm.email || ''} onChange={v => setEditForm((f: any) => ({ ...f, email: v }))} />
            <PhoneField label="Phone number" value={editForm.phone || ''} onChange={v => setEditForm((f: any) => ({ ...f, phone: v }))} underline />
            <div className="sm:col-span-2">
              <PhoneField
                label="Emergency contact number"
                value={editForm.emergencyContact || ''}
                onChange={value => {
                  setEmergencyContactEdited(true);
                  setEditForm((f: any) => ({ ...f, emergencyContact: value }));
                }}
                underline
              />
              {selectedStaff && selectedStaff.emergencyContact && !emergencyContactEdited && !/^[+\d\s().-]+$/.test(selectedStaff.emergencyContact) && (
                <p className="mt-1 text-xs text-slate-500">
                  Saved contact “{selectedStaff.emergencyContact}” will be kept unless you enter a replacement number.
                </p>
              )}
            </div>
            <TextField label="Address" value={editForm.address || ''} onChange={v => setEditForm((f: any) => ({ ...f, address: v }))} wide />
          </div>
        </section>
        <section className="col-span-full rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="mb-3 border-b border-slate-200 pb-2">
            <h3 className="text-sm font-bold text-slate-800">Employment</h3>
            <p className="mt-1 text-xs text-slate-500">Role, department, employment type, status, and salary.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Designation / role" value={editForm.jobTitle || ''} onChange={v => setEditForm((f: any) => ({ ...f, jobTitle: v }))} required />
            <SelectField label="Department" value={editForm.departmentId || ''} onChange={v => setEditForm((f: any) => ({ ...f, departmentId: v }))} options={departments.map(d => ({ label: d.name, value: d.id }))} />
            <SelectField label="Employment type" value={editForm.employmentType || 'Full-time'} onChange={v => setEditForm((f: any) => ({ ...f, employmentType: v }))} options={['Full-time', 'Part-time', 'Contract', 'Consultant']} />
            <SelectField label="Status" value={editForm.status || 'Active'} onChange={v => setEditForm((f: any) => ({ ...f, status: v }))} options={['Active', 'On Leave', 'Inactive']} />
            <TextField label="Monthly salary (₹)" type="number" value={editForm.salary || ''} onChange={v => setEditForm((f: any) => ({ ...f, salary: v }))} />
            <TextField label="Date of birth" type="date" value={editForm.dateOfBirth || ''} onChange={v => setEditForm((f: any) => ({ ...f, dateOfBirth: v }))} />
            <TextField label="Hired / joining date" type="date" value={editForm.hiredOn || ''} onChange={v => setEditForm((f: any) => ({ ...f, hiredOn: v }))} />
          </div>
        </section>
        <section className="col-span-full rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="mb-3 border-b border-slate-200 pb-2">
            <h3 className="text-sm font-bold text-slate-800">Profile documents</h3>
            <p className="mt-1 text-xs text-slate-500">Upload images or documents (up to 10 MB), then save changes to attach them to this profile.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {editDocumentField('Aadhaar Card', 'aadhaarCardUrl')}
            {editDocumentField('PAN Card', 'panCardUrl')}
            {editDocumentField('CV / Resume', 'resumeUrl')}
            <div>
              <label className="form-label" htmlFor="edit-employee-other-documents">Add other documents</label>
              <input
                id="edit-employee-other-documents"
                type="file"
                accept={EMPLOYEE_DOCUMENT_ACCEPT}
                multiple
                className="form-input mt-1 !py-2 text-xs"
                disabled={editUploadingDocuments.otherDocuments}
                onChange={event => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = '';
                  uploadEditOtherDocuments(files);
                }}
              />
              {editUploadingDocuments.otherDocuments && <span className="mt-1 block text-xs text-teal-700">Uploading…</span>}
            </div>
          </div>
          {(editForm.otherDocuments ?? []).length > 0 && (
            <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {(editForm.otherDocuments ?? []).map((document: { name: string; url: string }) => (
                <li key={document.url} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <a href={document.url} target="_blank" rel="noreferrer" className="truncate font-semibold text-blue-700 hover:underline">{document.name}</a>
                  <button
                    type="button"
                    aria-label={`Remove ${document.name}`}
                    title="Remove document"
                    className="people-close-button"
                    onClick={() => setEditForm((current: any) => ({
                      ...current,
                      otherDocuments: current.otherDocuments.filter((item: { url: string }) => item.url !== document.url),
                    }))}
                  >
                    <X size={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
          </>
        )}
      </Modal>

      {/* Employee Detail Drawer */}
      <DetailDrawer
        open={detailOpen && !!selectedStaff}
        onClose={() => setDetailOpen(false)}
        title={selectedStaff?.fullName ?? ''}
        subtitle={selectedStaff ? `${selectedStaff.employeeCode} · ${selectedStaff.jobTitle}` : ''}
        accent={ACCENT.hr}
      >
        {selectedStaff && (
          <>
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedStaff.status} />
                {selectedStaff.status === 'Active' ? (
                  <button
                    onClick={() => toggleStatus(selectedStaff, 'Inactive')}
                    className="text-xs text-rose-600 hover:underline font-semibold"
                  >
                    Deactivate
                  </button>
                ) : (
                  <button
                    onClick={() => toggleStatus(selectedStaff, 'Active')}
                    className="text-xs text-emerald-600 hover:underline font-semibold"
                  >
                    Reactivate
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  className="btn-download text-xs flex items-center gap-1.5"
                  onClick={async () => {
                    try {
                      await printEmployeeReport(selectedStaff, selectedStaff.departmentId ? departmentMap.get(selectedStaff.departmentId) || selectedStaff.departmentId : 'Unassigned');
                    } catch (err) {
                      alert(err instanceof Error ? err.message : 'Unable to create the employee report.');
                    }
                  }}
                  title="Print or save as PDF"
                >
                  <Download size={13} /> Download PDF
                </button>
                <button className="btn-secondary text-xs flex items-center gap-1.5" onClick={startEdit}>
                  <Edit3 size={13} /> Edit Profile
                </button>
              </div>
            </div>

            <SubTabs tabs={SUB_TABS} active={subTab} onChange={setSubTab} accent={ACCENT.hr} />

            {subError && (
              <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle size={15} />
                <span>{subError}</span>
                <button className="ml-auto font-semibold underline" onClick={() => void loadStaffHistory(selectedStaff)}>Retry</button>
              </div>
            )}

            {subTab === 'Personal Details' && (
              (() => {
                const used = staffLeaves
                  .filter(leave => leave.staffId === selectedStaff.id && leave.status === 'Approved')
                  .reduce((sum, leave) => {
                    const days = leave.daysCount;
                    return sum + (typeof days === 'number' && Number.isFinite(days)
                      ? days
                      : countWorkingLeaveDays(leave.startsOn, leave.endsOn));
                  }, 0);
                return <InfoGrid
                  items={[
                  ['Full Name', selectedStaff.fullName],
                  ['Employee Code', selectedStaff.employeeCode],
                  ['Gender', selectedStaff.gender || '—'],
                  ['Date of Birth', selectedStaff.dateOfBirth || '—'],
                  ['Address', selectedStaff.address || '—'],
                  ['Emergency Contact', selectedStaff.emergencyContact || '—'],
                  ['Total Leaves Taken', String(used)],
                  ]}
                />;
              })()
            )}

            {subTab === 'Employment Info' && (
              <InfoGrid
                items={[
                  ['Job Title / Designation', selectedStaff.jobTitle],
                  ['Department', selectedStaff.departmentId ? departmentMap.get(selectedStaff.departmentId) || selectedStaff.departmentId : 'Unassigned'],
                  ['Employment Type', selectedStaff.employmentType],
                  ['Joining Date', selectedStaff.hiredOn || '—'],
                  ['Monthly Salary', selectedStaff.salary ? `₹${Number(selectedStaff.salary).toLocaleString()}` : 'Not Specified'],
                  ['Status', <StatusBadge key="st" status={selectedStaff.status} />],
                ]}
              />
            )}

            {subTab === 'Qualifications' && (
              <div className="flex flex-col gap-3">
                {Array.isArray(selectedStaff.qualifications) && selectedStaff.qualifications.length > 0 ? (
                  selectedStaff.qualifications.map((q: any, i: number) => (
                    <div key={i} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{q.degree || 'Degree/Qualification'}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{q.institution || q.college || ''} {q.skills ? `· Skills: ${Array.isArray(q.skills) ? q.skills.join(', ') : q.skills}` : ''}</div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">No educational qualifications recorded.</p>
                )}
              </div>
            )}

            {subTab === 'Documents & Banking' && (
              <div className="flex flex-col gap-6">
                <div>
                  <SectionTitle>Personal and KYC Documents</SectionTitle>
                  <p className="mb-3 text-xs text-slate-500">Upload scanned copies of signed or physical records. PDF and image files up to 10 MB are supported.</p>
                  <div className="mb-4 grid gap-3 sm:grid-cols-2">
                    {([
                      ['Aadhaar Card', 'aadhaarCardUrl'],
                      ['PAN Card', 'panCardUrl'],
                      ['CV / Resume', 'resumeUrl'],
                    ] as const).map(([label, field]) => (
                      <label key={field} className="text-xs font-semibold text-slate-600">
                        Add / replace {label}
                        <input
                          type="file"
                          accept={EMPLOYEE_DOCUMENT_ACCEPT}
                          disabled={profileDocumentUploading}
                          className="form-input mt-1 !py-2 text-xs"
                          onChange={event => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = '';
                            if (file) void uploadProfileDocument(field, file);
                          }}
                        />
                      </label>
                    ))}
                    <label className="text-xs font-semibold text-slate-600">
                      Add other scanned documents
                      <input
                        type="file"
                        accept={EMPLOYEE_DOCUMENT_ACCEPT}
                        multiple
                        disabled={profileDocumentUploading}
                        className="form-input mt-1 !py-2 text-xs"
                        onChange={event => {
                          const files = Array.from(event.currentTarget.files ?? []);
                          event.currentTarget.value = '';
                          void uploadOtherProfileDocuments(files);
                        }}
                      />
                    </label>
                  </div>
                  {profileDocumentUploading && <p role="status" className="mb-3 text-xs text-teal-700">Uploading scanned document…</p>}
                  {profileDocumentError && <p role="alert" className="mb-3 text-xs text-rose-600">{profileDocumentError}</p>}
                  <InfoGrid
                    items={[
                      ['Aadhaar Card', selectedStaff.aadhaarCardUrl ? <a href={selectedStaff.aadhaarCardUrl} target="_blank" rel="noreferrer" onClick={event => openDocumentPreview(event, 'Aadhaar Card', selectedStaff.aadhaarCardUrl!)} className="font-semibold text-blue-700 hover:underline">View document</a> : 'Not uploaded'],
                      ['PAN Card', selectedStaff.panCardUrl ? <a href={selectedStaff.panCardUrl} target="_blank" rel="noreferrer" onClick={event => openDocumentPreview(event, 'PAN Card', selectedStaff.panCardUrl!)} className="font-semibold text-blue-700 hover:underline">View document</a> : 'Not uploaded'],
                      ['CV / Resume', selectedStaff.resumeUrl ? <a href={selectedStaff.resumeUrl} target="_blank" rel="noreferrer" onClick={event => openDocumentPreview(event, 'CV / Resume', selectedStaff.resumeUrl!)} className="font-semibold text-blue-700 hover:underline">View document</a> : 'Not uploaded'],
                      ['Other Documents', selectedStaff.otherDocuments?.length ? <div className="flex flex-col gap-1">{selectedStaff.otherDocuments.map(document => <a key={document.url} href={document.url} target="_blank" rel="noreferrer" onClick={event => openDocumentPreview(event, document.name, document.url)} className="font-semibold text-blue-700 hover:underline">{document.name}</a>)}</div> : 'Not uploaded'],
                    ]}
                  />
                </div>
                <div>
                  <SectionTitle>Bank Details</SectionTitle>
                  <InfoGrid
                    items={[
                      ['Account Holder Name', selectedStaff.bankAccountHolderName || '—'],
                      ['Account Number', selectedStaff.bankAccountNumber || '—'],
                      ['IFSC Code', selectedStaff.ifscCode || '—'],
                      ['Bank Name', selectedStaff.bankName || '—'],
                      ['Branch Details', selectedStaff.branchDetails || '—'],
                    ]}
                  />
                </div>
              </div>
            )}

            {subTab === 'Leave History' && (
              <div className="flex flex-col gap-3">
                <LeaveBalanceSummary balances={staffLeaveBalances} loading={subLoading} />
                <div className="flex items-center justify-between">
                  <SectionTitle>Leave Requests ({staffLeaves.length})</SectionTitle>
                  {subLoading && <RefreshCw size={13} className="animate-spin text-teal-600" />}
                </div>
                <p className="text-xs text-slate-500">Approved leave requests count toward Total Leaves Taken. Attendance records are listed separately.</p>
                {staffLeaves.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {staffLeaves.map(leave => (
                      <div key={leave.id} className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex justify-between items-start text-xs">
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-100 text-sm">
                            {leave.leaveType} Leave · {leave.daysCount ?? 1} day(s)
                          </div>
                          <div className="text-slate-500 mt-1">
                            {leave.startsOn} to {leave.endsOn}
                          </div>
                          <div className="text-slate-600 dark:text-slate-400 mt-1 italic">
                            "{leave.reason}"
                          </div>
                        </div>
                        <StatusBadge status={leave.status} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No leave requests found for this employee.</p>
                )}
              </div>
            )}

            {subTab === 'Attendance History' && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <SectionTitle>Attendance Records ({selectedStaffAttendance.length})</SectionTitle>
                  <button
                    type="button"
                    disabled={subLoading}
                    onClick={() => void loadStaffHistory(selectedStaff)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw size={12} className={subLoading ? 'animate-spin' : ''} /> Refresh
                  </button>
                </div>
                {subLoading ? (
                  <p role="status" className="text-sm text-slate-500">Loading attendance history…</p>
                ) : selectedStaffAttendance.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {selectedStaffAttendance.map(record => {
                      const checkInMap = record.checkInLatitude != null && record.checkInLongitude != null
                        ? `https://maps.google.com/?q=${record.checkInLatitude},${record.checkInLongitude}`
                        : undefined;
                      const checkOutMap = record.checkOutLatitude != null && record.checkOutLongitude != null
                        ? `https://maps.google.com/?q=${record.checkOutLatitude},${record.checkOutLongitude}`
                        : undefined;
                      return (
                        <div key={record.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">{record.attendanceDate}</span>
                            <StatusBadge status={record.status} />
                          </div>
                          <div className="mt-2 grid gap-1 text-slate-600 sm:grid-cols-2">
                            <span>Shift: {record.attendanceMode || 'Office'}</span>
                            <span>Hours: {record.hoursWorked == null ? '—' : Number(record.hoursWorked).toFixed(2)}</span>
                            <span>Check-in: {formatAttendanceTime(record.checkIn)}</span>
                            <span>Check-out: {formatAttendanceTime(record.checkOut)}</span>
                          </div>
                          {(checkInMap || checkOutMap) && (
                            <div className="mt-2 flex flex-wrap gap-3">
                              {checkInMap && <a href={checkInMap} target="_blank" rel="noreferrer" className="font-semibold text-teal-700 hover:underline">Check-in GPS</a>}
                              {checkOutMap && <a href={checkOutMap} target="_blank" rel="noreferrer" className="font-semibold text-teal-700 hover:underline">Check-out GPS</a>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No attendance records found for this employee.</p>
                )}
              </div>
            )}

            {subTab === 'Performance' && (
              <div className="flex flex-col gap-3">
                <SectionTitle>Performance Reviews ({staffPerformance.length})</SectionTitle>
                {staffPerformance.length > 0 ? (
                  <div className="flex flex-col gap-3">
                    {staffPerformance.map(perf => (
                      <div key={perf.id} className="p-3.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 dark:text-slate-100 text-sm">
                            {perf.reviewPeriod || 'Annual'} Review · {perf.reviewedOn}
                          </span>
                          <span className="badge badge-teal font-bold">{perf.rating} / 5.0</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">
                          {perf.feedback}
                        </p>
                        {perf.strengths && (
                          <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                            <strong>Strengths:</strong> {perf.strengths}
                          </div>
                        )}
                        {perf.improvementAreas && (
                          <div className="text-xs text-amber-700 dark:text-amber-400">
                            <strong>Improvement Areas:</strong> {perf.improvementAreas}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No performance evaluations recorded yet.</p>
                )}
              </div>
            )}

            {subTab === 'Salary & Payroll' && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <SectionTitle>Payroll History ({staffPayroll.length})</SectionTitle>
                  <span className="text-xs text-slate-500">
                    Base Salary: <strong>₹{selectedStaff.salary ? Number(selectedStaff.salary).toLocaleString() : '0'}</strong>
                  </span>
                </div>
                {staffPayroll.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {staffPayroll.map(pay => (
                      <div key={pay.id} className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-100 text-sm">
                            Period: {pay.payrollPeriod}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            Basic: ₹{Number(pay.basicSalary).toLocaleString()} | Allowances: +₹{Number(pay.allowances).toLocaleString()} | Deductions: -₹{Number(pay.deductions).toLocaleString()}
                          </div>
                          {pay.paymentDate && <div className="text-slate-400 mt-0.5">Paid on: {pay.paymentDate}</div>}
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-extrabold text-teal-700 dark:text-teal-400">
                            ₹{Number(pay.netSalary).toLocaleString()}
                          </div>
                          <StatusBadge status={pay.paymentStatus} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No payroll disbursements recorded for this employee.</p>
                )}
              </div>
            )}
          </>
        )}
      </DetailDrawer>
    </div>
  );
}
