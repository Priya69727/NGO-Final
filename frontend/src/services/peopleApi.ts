import { apiRequest, apiList, apiCreate, apiUpdate, apiDelete, type ApiList } from './apiClient';

export interface Department {
  id: string;
  name: string;
  code?: string;
  description?: string;
  createdAt?: string;
}

export interface HrProjectOption {
  id: string;
  name: string;
}

export interface HrDashboardData {
  totalEmployees: number;
  activeEmployees: number;
  inactiveEmployees: number;
  openRequirements: number;
  pendingLeaves: number;
  totalApplicants: number;
  attendanceSummary: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    totalRecorded: number;
  };
  departmentDistribution: {
    departmentId: string;
    name: string;
    count: number;
  }[];
}

export interface InternDashboardData {
  totalInterns: number;
  activeInterns: number;
  completedInternships: number;
  totalApplications: number;
  newApplications: number;
  applicationsUnderReview: number;
  shortlisted: number;
  selected: number;
  departmentDistribution: {
    departmentId: string;
    name: string;
    count: number;
  }[];
}

export interface VolunteerDashboardData {
  totalVolunteers: number;
  activeVolunteers: number;
  totalApplications: number;
  newApplications: number;
  underReviewApplications: number;
  approvedApplications: number;
  activeAssignments: number;
  totalHours: number;
}

export interface StaffProfile {
  id: string;
  userId?: string | null;
  employeeCode: string;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  jobTitle: string;
  departmentId?: string | null;
  employmentType: string;
  hiredOn?: string | null;
  managerId?: string | null;
  salary?: number | null;
  status: 'Active' | 'On Leave' | 'Inactive';
  gender?: string | null;
  dateOfBirth?: string | null;
  address?: string;
  emergencyContact?: string;
  qualifications?: any;
  aadhaarCardUrl?: string | null;
  panCardUrl?: string | null;
  resumeUrl?: string | null;
  otherDocuments?: { name: string; url: string }[];
  bankAccountHolderName?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  bankName?: string | null;
  branchDetails?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface HrRequirement {
  id: string;
  title: string;
  departmentId?: string | null;
  urgency: 'Low' | 'Medium' | 'High' | 'Critical';
  openings: number;
  status: 'Draft' | 'Pending Approval' | 'Approved' | 'In Progress' | 'Open' | 'Shortlisting' | 'On Hold' | 'Fulfilled' | 'Filled' | 'Rejected' | 'Cancelled';
  description: string;
  requiredSkills: string;
  openedOn: string;
  closesOn?: string | null;
  experienceYears?: number;
  qualification?: string;
  designation?: string;
  assignedHrId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface HrApplicant {
  id: string;
  requirementId?: string | null;
  fullName: string;
  email: string;
  phone?: string;
  qualification?: string;
  experienceYears?: number;
  skills?: string[];
  resumeUrl?: string | null;
  status: 'Applied' | 'Under Review' | 'Shortlisted' | 'Interview Scheduled' | 'Selected' | 'Rejected' | 'Hired';
  interviewDate?: string | null;
  interviewNotes?: string;
  rating?: number | null;
  notes?: string;
  customAnswers?: ApplicationAnswer[];
  createdAt?: string;
  updatedAt?: string;
}

export type ApplicationFieldType = 'text' | 'textarea' | 'number' | 'date' | 'select';

export interface ApplicationFormField {
  key: string;
  label: string;
  type: ApplicationFieldType;
  required: boolean;
  options?: string[];
}

export interface ApplicationAnswer {
  key: string;
  label: string;
  type: ApplicationFieldType;
  value: string;
}

export interface AttendanceFieldVisit {
  id: string;
  staffAttendanceId?: string | null;
  internAttendanceId?: string | null;
  startedAt: string;
  endedAt?: string | null;
  startLatitude: number;
  startLongitude: number;
  startLocation: string;
  endLatitude?: number | null;
  endLongitude?: number | null;
  endLocation?: string;
  clientOrganization: string;
  visitPurpose: string;
  visitPhotoUrl: string;
  dailyReport: string;
}

export interface AttendanceWorkSession {
  id: string;
  staffAttendanceId?: string | null;
  internAttendanceId?: string | null;
  workLocation: 'Office' | 'Field Work';
  startedAt: string;
  endedAt?: string | null;
  startLatitude?: number | null;
  startLongitude?: number | null;
  startLocation?: string;
  endLatitude?: number | null;
  endLongitude?: number | null;
  endLocation?: string;
  fieldVisitId?: string | null;
}

export interface StaffAttendanceRecord {
  id: string;
  staffId: string;
  attendanceDate: string;
  checkIn?: string | null;
  checkOut?: string | null;
  status: 'Present' | 'Absent' | 'Half Day' | 'Late' | 'Leave' | 'Holiday';
  isLate?: boolean;
  checkInLatitude?: number | null;
  checkInLongitude?: number | null;
  checkInLocation?: string;
  checkOutLatitude?: number | null;
  checkOutLongitude?: number | null;
  checkOutLocation?: string;
  hoursWorked?: number;
  attendanceMode?: 'Office' | 'Field Visit' | 'Hybrid';
  officeHours?: number;
  fieldHours?: number;
  clientOrganization?: string;
  visitPurpose?: string;
  visitPhotoUrl?: string | null;
  dailyReport?: string;
  fieldVisits?: AttendanceFieldVisit[];
  workSessions?: AttendanceWorkSession[];
  notes?: string;
  createdAt?: string;
}

export interface MyAttendanceRecord {
  id: string;
  checkIn?: string | null;
  checkOut?: string | null;
  status: StaffAttendanceRecord['status'];
  isLate?: boolean;
  checkInLatitude?: number | null;
  checkInLongitude?: number | null;
  checkInLocation?: string;
  checkOutLatitude?: number | null;
  checkOutLongitude?: number | null;
  checkOutLocation?: string;
  hoursWorked?: number;
  attendanceMode?: 'Office' | 'Field Visit' | 'Hybrid';
  officeHours?: number;
  fieldHours?: number;
  clientOrganization?: string;
  visitPurpose?: string;
  visitPhotoUrl?: string | null;
  dailyReport?: string;
  fieldVisits?: AttendanceFieldVisit[];
  workSessions?: AttendanceWorkSession[];
}

export interface MyAttendanceSnapshot {
  personType: 'Employee' | 'Intern';
  personId: string;
  personName: string;
  attendanceDate: string;
  isWorkingDay: boolean;
  nonWorkingReason: string | null;
  record: MyAttendanceRecord | null;
  monthlySummary: MyAttendanceMonthlySummary;
}

export interface MyAttendanceMonthlySummary {
  month: string;
  workingDaysElapsed: number;
  presentDays: number;
  lateDays: number;
  halfDays: number;
  leaveDays: number;
  leaveDaysByType: Array<{ leaveType: string; days: number }>;
  absentDays: number;
  unmarkedDays: number;
  attendanceRate: number;
  dailyAttendance: MyAttendanceDailyEntry[];
}

export interface MyAttendanceDailyEntry {
  date: string;
  status: 'Present' | 'Late' | 'Half Day' | 'Absent' | 'Leave' | 'Holiday' | 'Not marked';
  nonWorkingReason?: string | null;
  attendanceMode?: 'Office' | 'Field Visit' | 'Hybrid' | null;
  checkIn?: string | null;
  checkOut?: string | null;
  hoursWorked?: number | null;
}

export interface MyPeopleProfile {
  personType: 'Employee' | 'Intern';
  fullName: string;
  email: string;
  status?: string | null;
  employeeCode?: string | null;
  jobTitle?: string | null;
  employmentType?: string | null;
  internCode?: string | null;
  projectName?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  departmentName?: string | null;
  mentorName?: string | null;
  certificateStatus?: string | null;
  mentorFeedback?: Array<{ id: string; feedbackDate: string; rating?: number | null; feedback: string }>;
  internTasks?: Array<{ id: string; title: string; projectName?: string; status: string; dueDate?: string | null; description?: string }>;
}

export interface StaffLeaveApplication {
  id: string;
  staffId: string;
  leaveType: string;
  startsOn: string;
  endsOn: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  decisionNotes?: string;
  daysCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface InternLeaveApplication {
  id: string;
  internId: string;
  leaveType: string;
  startsOn: string;
  endsOn: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  decisionNotes?: string;
  daysCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface MyLeaveApplication {
  id: string;
  leaveType: string;
  startsOn: string;
  endsOn: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  daysCount: number;
  decisionNotes?: string;
  createdAt?: string;
}

export interface EmployeeLeaveBalanceBucket {
  allowance: number;
  approvedDays: number;
  remaining: number;
  overBy: number;
}

export interface EmployeeLeaveBalances {
  year: number;
  sick: EmployeeLeaveBalanceBucket;
  casual: EmployeeLeaveBalanceBucket;
}

export interface EmployeeLeaveSummary {
  year: number;
  items: Array<{
    staffId: string;
    leaveDaysByType: Array<{ leaveType: string; days: number }>;
  }>;
}

export interface SelfLeaveSubmission {
  leaveType: string;
  startsOn: string;
  endsOn: string;
  reason: string;
}

export interface StaffPerformanceReview {
  id: string;
  staffId: string;
  reviewerId?: string | null;
  reviewedOn: string;
  rating: number;
  scores?: Record<string, number>;
  feedback: string;
  reviewPeriod?: string;
  strengths?: string;
  improvementAreas?: string;
  createdAt?: string;
}

export interface StaffPayrollRecord {
  id: string;
  staffId: string;
  projectId?: string | null;
  payrollPeriod: string;
  basicSalary: number;
  allowances: number;
  deductions: number;
  netSalary: number;
  paymentStatus: 'Pending' | 'Processing' | 'Paid' | 'On Hold';
  paymentDate?: string | null;
  paymentMethod: string;
  transactionReference?: string | null;
  monthlySalary?: number;
  totalWorkingDays?: number;
  totalPresentDays?: number;
  approvedLeaveDays?: number;
  unauthorizedAbsentDays?: number;
  halfDayCount?: number;
  halfDayDeduction?: number;
  perDaySalary?: number;
  totalSalaryDeduction?: number;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InternApplication {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  areaOfInterest: string;
  appliedOn: string;
  status: 'New' | 'Applied' | 'Under Review' | 'Shortlisted' | 'Selected' | 'Accepted' | 'Rejected' | 'Withdrawn' | 'Completed';
  assignedProjectId?: string | null;
  notes?: string;
  college?: string;
  degree?: string;
  graduationYear?: number | null;
  cgpa?: number | null;
  skills?: string[];
  resumeUrl?: string | null;
  preferredDepartmentId?: string | null;
  durationWeeks?: number;
  reviewerRemarks?: string;
  customAnswers?: ApplicationAnswer[];
  createdAt?: string;
  updatedAt?: string;
}

export interface InternProfile {
  id: string;
  applicationId: string;
  internCode?: string;
  mentorStaffId?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  status: 'Active' | 'Completed' | 'On Hold';
  projectName: string;
  progress: number;
  attendancePercent: number;
  finalFeedback?: string;
  certificateStatus: 'Pending' | 'Generated' | 'Issued' | 'Not Eligible';
  fullName?: string;
  email?: string;
  phone?: string;
  college?: string;
  departmentId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface InternTask {
  id: string;
  internId: string;
  title: string;
  projectName?: string;
  status: 'Not Started' | 'To Do' | 'In Progress' | 'Under Review' | 'Completed' | 'Done' | 'On Hold';
  dueDate?: string | null;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  description?: string;
  progress?: number;
  mentorFeedback?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InternAttendanceRecord {
  id: string;
  internId: string;
  attendanceDate: string;
  status: 'Present' | 'Absent' | 'Half Day' | 'Late' | 'Leave' | 'Holiday';
  checkIn?: string | null;
  checkOut?: string | null;
  isLate?: boolean;
  checkInLatitude?: number | null;
  checkInLongitude?: number | null;
  checkInLocation?: string;
  checkOutLatitude?: number | null;
  checkOutLongitude?: number | null;
  checkOutLocation?: string;
  hoursWorked?: number;
  attendanceMode?: 'Office' | 'Field Visit' | 'Hybrid';
  officeHours?: number;
  fieldHours?: number;
  clientOrganization?: string;
  visitPurpose?: string;
  visitPhotoUrl?: string | null;
  dailyReport?: string;
  note?: string;
  createdAt?: string;
}

export interface InternFeedbackRecord {
  id: string;
  internId: string;
  feedbackDate: string;
  rating?: number | null;
  scores?: Record<string, number>;
  feedback: string;
  createdAt?: string;
}

export interface InternCertificateRecord {
  id: string;
  internId: string;
  certificateNumber: string;
  issuedOn: string;
  fileUrl?: string | null;
  finalEvaluation?: string;
  createdAt?: string;
}

export interface VolunteerApplication {
  id: string;
  fullName: string;
  email: string;
  targetKind?: 'Project' | 'Event' | 'General';
  targetId?: string | null;
  targetLabel?: string;
  phone?: string;
  skills?: string[];
  motivation?: string;
  customAnswers?: ApplicationAnswer[];
  status: 'New' | 'Applied' | 'Under Review' | 'Approved' | 'Rejected';
  appliedOn: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface VolunteerProfile {
  id: string;
  userId?: string | null;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  skills?: string[];
  availability?: string;
  status: 'Applicant' | 'Applied' | 'Under Review' | 'Approved' | 'Active' | 'Inactive' | 'Rejected';
  joinedOn?: string | null;
  city?: string;
  age?: number | null;
  applicationId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface VolunteerAssignment {
  id: string;
  volunteerId: string;
  projectId?: string | null;
  roleTitle: string;
  startsOn?: string | null;
  endsOn?: string | null;
  status: 'Pending' | 'Active' | 'Completed' | 'Cancelled';
  eventId?: string | null;
  assignmentKind?: 'Project' | 'Event' | 'Activity';
  targetLabel?: string;
  responsibilities?: string;
  createdAt?: string;
}

export interface VolunteerAttendanceRecord {
  id: string;
  volunteerId: string;
  assignmentId?: string | null;
  attendanceDate: string;
  status: 'Present' | 'Absent' | 'Half Day' | 'Late' | 'Leave' | 'Holiday';
  hours: number;
  assignmentKind?: 'Project' | 'Event' | 'Activity';
  targetLabel?: string;
  notes?: string;
  createdAt?: string;
}

export interface VolunteerFeedbackRecord {
  id: string;
  volunteerId: string;
  reviewerId?: string | null;
  reviewedOn: string;
  rating?: number | null;
  scores?: Record<string, number>;
  feedback: string;
  createdAt?: string;
}

export interface VolunteerRecognition {
  id: string;
  volunteerId: string;
  title: string;
  recognitionType: 'Certificate' | 'Award' | 'Recognition';
  issuedOn: string;
  createdAt?: string;
}

export type PeopleAssigneeType = 'Employee' | 'Intern' | 'Volunteer';
export type PeopleTaskStatus = 'Not Started' | 'In Progress' | 'On Hold' | 'Completed' | 'Overdue';
export type PeopleTaskPriority = 'Low' | 'Medium' | 'High' | 'Critical';

export interface PeopleTask {
  id: string;
  title: string;
  description: string;
  assignedBy?: string | null;
  assignedByName?: string | null;
  staffId?: string | null;
  internId?: string | null;
  volunteerId?: string | null;
  assigneeName?: string | null;
  assigneeEmail?: string | null;
  startsOn: string;
  dueDate: string;
  priority: PeopleTaskPriority;
  status: PeopleTaskStatus;
  departmentId?: string | null;
  departmentName?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PeopleOpportunity {
  id: string;
  slug: string;
  opportunityType: 'Job' | 'Internship' | 'Volunteer';
  title: string;
  description: string;
  requirements: string;
  departmentId?: string | null;
  location: string;
  employmentType: string;
  closesOn?: string | null;
  applicationFields: ApplicationFormField[];
  status: 'Draft' | 'Published' | 'Closed' | 'Expired';
  createdAt?: string;
}

export interface PeopleCalendarEvent {
  id: string;
  eventType: string;
  title: string;
  assignedPerson?: string | null;
  assignedBy?: string | null;
  personId?: string | null;
  personType?: string | null;
  startDate: string;
  dueDate?: string | null;
  status: string;
  priority?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  relatedProject?: string | null;
  description?: string;
  link?: string;
}

// -------------------------------------------------------------
// API Calls
// -------------------------------------------------------------

function queryString(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return query.size ? `?${query.toString()}` : '';
}

export const peopleApi = {
  // Dashboards
  getHrDashboard: () => apiRequest<HrDashboardData>('/people/hr/dashboard'),
  getInternDashboard: () => apiRequest<InternDashboardData>('/people/intern/dashboard'),
  getVolunteerDashboard: () => apiRequest<VolunteerDashboardData>('/people/volunteer/dashboard'),

  // Departments
  getDepartments: () => apiList<Department>('departments', { limit: 200 }),

  // Staff / Employees
  getEmployees: (params: Record<string, any> = {}) => apiList<StaffProfile>('staff', { limit: 200, ...params }),
  getEmployee: (id: string) => apiRequest<StaffProfile>(`/staff/${id}`),
  createEmployee: (data: Partial<StaffProfile>) => apiCreate<StaffProfile>('staff', data),
  updateEmployee: (id: string, data: Partial<StaffProfile>) => apiUpdate<StaffProfile>('staff', id, data),
  deleteEmployee: (id: string) => apiDelete('staff', id),

  // HR Requirements
  getRequirements: (params: Record<string, any> = {}) => apiList<HrRequirement>('hr-requirements', { limit: 200, ...params }),
  createRequirement: (data: Partial<HrRequirement>) => apiCreate<HrRequirement>('hr-requirements', data),
  updateRequirement: (id: string, data: Partial<HrRequirement>) => apiUpdate<HrRequirement>('hr-requirements', id, data),
  deleteRequirement: (id: string) => apiDelete('hr-requirements', id),

  // HR Applicants / Recruitment
  getApplicants: (params: Record<string, any> = {}) => apiList<HrApplicant>('hr-applicants', { limit: 200, ...params }),
  createApplicant: (data: Partial<HrApplicant>) => apiCreate<HrApplicant>('hr-applicants', data),
  updateApplicant: (id: string, data: Partial<HrApplicant>) => apiUpdate<HrApplicant>('hr-applicants', id, data),
  deleteApplicant: (id: string) => apiDelete('hr-applicants', id),
  convertApplicantToEmployee: (applicantId: string, details: { salary?: number; jobTitle?: string; departmentId?: string; hiredOn?: string } = {}) =>
    apiRequest<{ employee: StaffProfile; applicant: HrApplicant; message: string }>('/people/recruitment/convert-applicant', {
      method: 'POST',
      body: JSON.stringify({ applicantId, ...details }),
    }),

  // Staff Attendance
  getStaffAttendance: (params: Record<string, any> = {}) => apiList<StaffAttendanceRecord>('staff-attendance', { limit: 200, ...params }),
  getStaffAttendanceFieldVisits: (attendanceIds: string[]) => {
    const params = new URLSearchParams();
    attendanceIds.forEach(id => params.append('attendanceIds', id));
    return apiRequest<{ items: AttendanceFieldVisit[] }>(`/people/hr/attendance-field-visits?${params.toString()}`);
  },
  recordStaffAttendance: (data: Partial<StaffAttendanceRecord>) => apiCreate<StaffAttendanceRecord>('staff-attendance', data),
  updateStaffAttendance: (id: string, data: Partial<StaffAttendanceRecord>) => apiUpdate<StaffAttendanceRecord>('staff-attendance', id, data),
  getMyAttendance: () => apiRequest<MyAttendanceSnapshot>('/people/my-attendance'),
  getMyPeopleProfile: () => apiRequest<MyPeopleProfile>('/people/my-profile'),
  getMyLeaveApplications: () => apiRequest<{
    items: MyLeaveApplication[];
    total: number;
    leaveBalances: EmployeeLeaveBalances | null;
  }>('/people/my-leave-applications'),
  submitMyLeaveApplication: (data: SelfLeaveSubmission) =>
    apiRequest<MyLeaveApplication>('/people/my-leave-applications', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  checkInMyAttendance: (data: {
    latitude?: number;
    longitude?: number;
    mode: 'Office' | 'Field Visit';
    clientOrganization?: string;
    visitPurpose?: string;
    visitPhotoUrl?: string;
    dailyReport?: string;
  }) => apiRequest<{ recordId: string; checkIn: string; status: StaffAttendanceRecord['status']; isLate: boolean }>(
    '/people/my-attendance/check-in',
    { method: 'POST', body: JSON.stringify(data) },
  ),
  switchMyAttendanceLocation: (data: {
    workLocation: 'Office' | 'Field Work';
    latitude?: number;
    longitude?: number;
    clientOrganization?: string;
    visitPurpose?: string;
    visitPhotoUrl?: string;
    dailyReport?: string;
  }) => apiRequest<{ sessionId: string; switchedAt: string; workLocation: 'Office' | 'Field Work'; attendanceMode: 'Office' | 'Field Visit' | 'Hybrid' }>(
    '/people/my-attendance/switch-location',
    { method: 'POST', body: JSON.stringify(data) },
  ),
  startMyAttendanceFieldVisit: (data: {
    latitude: number;
    longitude: number;
    clientOrganization: string;
    visitPurpose: string;
    visitPhotoUrl: string;
    dailyReport: string;
  }) => apiRequest<{ visitId: string; startedAt: string }>(
    '/people/my-attendance/field-visits/start',
    { method: 'POST', body: JSON.stringify(data) },
  ),
  endMyAttendanceFieldVisit: (data: { latitude: number; longitude: number }) =>
    apiRequest<{ visitId: string; endedAt: string; hoursWorked: number }>(
      '/people/my-attendance/field-visits/end',
      { method: 'POST', body: JSON.stringify(data) },
    ),
  checkOutMyAttendance: (data: {
    latitude?: number;
    longitude?: number;
    officeHours?: number;
    fieldHours?: number;
  }) =>
    apiRequest<{
      recordId: string;
      checkOut: string;
      hoursWorked: number;
      status: StaffAttendanceRecord['status'];
      officeHours?: number | null;
      fieldHours?: number | null;
    }>(
      '/people/my-attendance/check-out',
      { method: 'POST', body: JSON.stringify(data) },
    ),

  // Staff Leaves
  getStaffLeaves: (params: Record<string, any> = {}) => apiList<StaffLeaveApplication>('staff-leave-applications', { limit: 200, ...params }),
  getStaffLeaveSummary: () => apiRequest<EmployeeLeaveSummary>('/people/hr/employees/leave-summary'),
  getStaffLeaveBalances: (staffId: string) =>
    apiRequest<EmployeeLeaveBalances>(`/people/hr/employees/${encodeURIComponent(staffId)}/leave-balances`),
  submitStaffLeave: (data: Partial<StaffLeaveApplication>) => apiCreate<StaffLeaveApplication>('staff-leave-applications', data),
  updateStaffLeave: (id: string, data: Partial<StaffLeaveApplication>) => apiUpdate<StaffLeaveApplication>('staff-leave-applications', id, data),
  getInternLeaves: (params: Record<string, any> = {}) => apiList<InternLeaveApplication>('intern-leave-applications', { limit: 200, ...params }),
  updateInternLeave: (id: string, data: Partial<InternLeaveApplication>) => apiUpdate<InternLeaveApplication>('intern-leave-applications', id, data),

  // Staff Performance
  getStaffPerformance: (params: Record<string, any> = {}) => apiList<StaffPerformanceReview>('staff-performance-reviews', { limit: 200, ...params }),
  createStaffPerformance: (data: Partial<StaffPerformanceReview>) => apiCreate<StaffPerformanceReview>('staff-performance-reviews', data),

  // Staff Payroll & Finance
  getStaffPayroll: (params: Record<string, any> = {}) => apiList<StaffPayrollRecord>('staff-payroll', { limit: 200, ...params }),
  createStaffPayroll: (data: Partial<StaffPayrollRecord>) => apiCreate<StaffPayrollRecord>('staff-payroll', data),
  updateStaffPayroll: (id: string, data: Partial<StaffPayrollRecord>) => apiUpdate<StaffPayrollRecord>('staff-payroll', id, data),
  getHrProjectOptions: () => apiRequest<{ items: HrProjectOption[] }>('/people/hr/project-options'),
  getPayrollDeductionSummary: (staffId: string, period: string) =>
    apiRequest<{
      employeeId: string;
      employeeName: string;
      monthlySalary: number;
      contractualMonthlySalary: number;
      calendarDaysInMonth: number;
      employedDaysInMonth: number;
      workingDaysInMonth: number;
      employedWorkingDaysInMonth: number;
      totalWorkingDays: number;
      totalPresentDays: number;
      approvedLeaveDays: number;
      unauthorizedAbsentDays: number;
      halfDayCount: number;
      halfDayDeduction: number;
      perDaySalary: number;
      totalSalaryDeduction: number;
      finalNetSalary: number;
      calculation: string;
      allocatedLeaves: number;
      leavesUsed: number;
      remainingLeaves: number;
    }>(`/people/hr/payroll-deduction-summary?staffId=${encodeURIComponent(staffId)}&period=${encodeURIComponent(period)}`),

  // Intern Applications
  getInternApplications: (params: Record<string, any> = {}) => apiList<InternApplication>('intern-applications', { limit: 200, ...params }),
  createInternApplication: (data: Partial<InternApplication>) => apiCreate<InternApplication>('intern-applications', data),
  updateInternApplication: (id: string, data: Partial<InternApplication>) => apiUpdate<InternApplication>('intern-applications', id, data),
  deleteInternApplication: (id: string) => apiDelete('intern-applications', id),
  selectInternApplicant: (applicationId: string, details: { mentorStaffId?: string; departmentId?: string; projectName?: string; startsOn?: string; endsOn?: string } = {}) =>
    apiRequest<{ intern: InternProfile; application: InternApplication; message: string }>('/people/intern/select-applicant', {
      method: 'POST',
      body: JSON.stringify({ applicationId, ...details }),
    }),

  // Intern Profiles
  getInternProfiles: (params: Record<string, any> = {}) => apiList<InternProfile>('intern-profiles', { limit: 200, ...params }),
  getInternProfile: (id: string) => apiRequest<InternProfile>(`/intern-profiles/${id}`),
  updateInternProfile: (id: string, data: Partial<InternProfile>) => apiUpdate<InternProfile>('intern-profiles', id, data),

  // Intern Tasks
  getInternTasks: (params: Record<string, any> = {}) => apiList<InternTask>('intern-tasks', { limit: 200, ...params }),
  createInternTask: (data: Partial<InternTask>) => apiCreate<InternTask>('intern-tasks', data),
  updateInternTask: (id: string, data: Partial<InternTask>) => apiUpdate<InternTask>('intern-tasks', id, data),
  deleteInternTask: (id: string) => apiDelete('intern-tasks', id),
  archiveInternTaskHistory: () => apiRequest<{ archived: number; reports: string[] }>('/people/intern/task-history/archive', { method: 'POST' }),
  getInternTaskHistory: (id: string) => apiRequest<{ items: Array<Record<string, string | null>> }>(`/people/intern/task-history/${encodeURIComponent(id)}`),

  // Intern Attendance, Feedback, Certificates
  getInternAttendance: (params: Record<string, any> = {}) => apiList<InternAttendanceRecord>('intern-attendance', { limit: 200, ...params }),
  recordInternAttendance: (data: Partial<InternAttendanceRecord>) => apiCreate<InternAttendanceRecord>('intern-attendance', data),
  createInternAttendance: (data: Partial<InternAttendanceRecord>) => apiCreate<InternAttendanceRecord>('intern-attendance', data),
  getInternFeedback: (params: Record<string, any> = {}) => apiList<InternFeedbackRecord>('intern-feedback', { limit: 200, ...params }),
  createInternFeedback: (data: Partial<InternFeedbackRecord>) => apiCreate<InternFeedbackRecord>('intern-feedback', data),
  getInternCertificates: (params: Record<string, any> = {}) => apiList<InternCertificateRecord>('intern-certificates', { limit: 200, ...params }),
  createInternCertificate: (data: Partial<InternCertificateRecord>) => apiCreate<InternCertificateRecord>('intern-certificates', data),

  // Volunteers
  getVolunteerApplications: (params: Record<string, any> = {}) => apiList<VolunteerApplication>('volunteer-applications', { limit: 200, ...params }),
  createVolunteerApplication: (data: Partial<VolunteerApplication>) => apiCreate<VolunteerApplication>('volunteer-applications', data),
  updateVolunteerApplication: (id: string, data: Partial<VolunteerApplication>) => apiUpdate<VolunteerApplication>('volunteer-applications', id, data),
  approveVolunteerApplicant: (applicationId: string) =>
    apiRequest<{ volunteer: VolunteerProfile; application: VolunteerApplication; message: string }>('/people/volunteer/approve-applicant', {
      method: 'POST',
      body: JSON.stringify({ applicationId }),
    }),
  getVolunteers: (params: Record<string, any> = {}) => apiList<VolunteerProfile>('volunteers', { limit: 200, ...params }),
  getVolunteer: (id: string) => apiRequest<VolunteerProfile>(`/volunteers/${id}`),
  updateVolunteer: (id: string, data: Partial<VolunteerProfile>) => apiUpdate<VolunteerProfile>('volunteers', id, data),

  // Volunteer Assignments
  getVolunteerAssignments: (params: Record<string, any> = {}) => apiList<VolunteerAssignment>('volunteer-assignments', { limit: 200, ...params }),
  createVolunteerAssignment: (data: Partial<VolunteerAssignment>) => apiCreate<VolunteerAssignment>('volunteer-assignments', data),
  updateVolunteerAssignment: (id: string, data: Partial<VolunteerAssignment>) => apiUpdate<VolunteerAssignment>('volunteer-assignments', id, data),
  deleteVolunteerAssignment: (id: string) => apiDelete('volunteer-assignments', id),

  // Volunteer Attendance, Feedback, Recognitions
  getVolunteerAttendance: (params: Record<string, any> = {}) => apiList<VolunteerAttendanceRecord>('volunteer-attendance', { limit: 200, ...params }),
  recordVolunteerAttendance: (data: Partial<VolunteerAttendanceRecord>) => apiCreate<VolunteerAttendanceRecord>('volunteer-attendance', data),
  getVolunteerFeedback: (params: Record<string, any> = {}) => apiList<VolunteerFeedbackRecord>('volunteer-feedback', { limit: 200, ...params }),
  createVolunteerFeedback: (data: Partial<VolunteerFeedbackRecord>) => apiCreate<VolunteerFeedbackRecord>('volunteer-feedback', data),
  getVolunteerRecognitions: (params: Record<string, any> = {}) => apiList<VolunteerRecognition>('volunteer-recognitions', { limit: 200, ...params }),
  createVolunteerRecognition: (data: Partial<VolunteerRecognition>) => apiCreate<VolunteerRecognition>('volunteer-recognitions', data),

  // Shared People workspace
  getPeopleTasks: (params: Record<string, string | number | undefined> = {}) =>
    apiRequest<{ items: PeopleTask[]; total: number }>(`/people/tasks${queryString(params)}`),
  createPeopleTask: (data: {
    title: string; description: string; assigneeType: PeopleAssigneeType; assigneeId: string;
    startDate: string; dueDate: string; priority: PeopleTaskPriority; status: Exclude<PeopleTaskStatus, 'Overdue'>;
    departmentId?: string; projectId?: string;
  }) => apiRequest<PeopleTask>('/people/tasks', { method: 'POST', body: JSON.stringify(data) }),
  updatePeopleTask: (id: string, data: Partial<{
    title: string; description: string; assigneeType: PeopleAssigneeType; assigneeId: string;
    startDate: string; dueDate: string; priority: PeopleTaskPriority; status: Exclude<PeopleTaskStatus, 'Overdue'>;
    departmentId: string | null; projectId: string | null;
  }>) => apiRequest<PeopleTask>(`/people/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(data) }),
  getPeopleTaskHistory: (id: string) => apiRequest<{ items: Array<Record<string, string | null>> }>(`/people/tasks/${encodeURIComponent(id)}/history`),
  getPeopleCalendar: (params: Record<string, string | undefined> = {}) =>
    apiRequest<{ items: PeopleCalendarEvent[]; total: number }>(`/people/calendar${queryString(params)}`),
  getPeopleOpportunities: () => apiRequest<{ items: PeopleOpportunity[]; total: number }>('/people/opportunities'),
  createPeopleOpportunity: (data: Omit<PeopleOpportunity, 'id' | 'slug' | 'createdAt'>) =>
    apiRequest<PeopleOpportunity>('/people/opportunities', { method: 'POST', body: JSON.stringify(data) }),
  updatePeopleOpportunity: (id: string, data: Partial<Omit<PeopleOpportunity, 'id' | 'slug' | 'createdAt'>>) =>
    apiRequest<PeopleOpportunity>(`/people/opportunities/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(data) }),
  getPublicOpportunity: (slug: string) => apiRequest<Omit<PeopleOpportunity, 'id' | 'status'>>(`/public/opportunities/${encodeURIComponent(slug)}`),
  applyToPublicOpportunity: (slug: string, data: {
    fullName: string; email: string; phone: string; message?: string; college?: string; degree?: string;
    skills?: string[]; experienceYears?: number; fieldAnswers?: Record<string, string>;
  }) => apiRequest<{ message: string; applicationId: string }>(`/public/opportunities/${encodeURIComponent(slug)}/applications`, {
    method: 'POST', body: JSON.stringify(data),
  }),

  // Uploads
  uploadFile: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch('/api/uploads', {
      method: 'POST',
      body: formData,
      credentials: 'include',
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Upload failed' }));
      throw new Error(err.detail || 'Upload failed');
    }
    return response.json() as Promise<{ url: string; filename: string; originalName: string; size: number }>;
  },
};
