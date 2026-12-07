import { Users, Building2, ClipboardList, DollarSign, Download, FileText, ExternalLink } from 'lucide-react';
import { ReportGrid, ACCENT } from '../../../components/people';
import type { Department, StaffProfile, HrRequirement } from '../../../services/peopleApi';
import { getEmployeeDocuments, printEmployeeReport } from '../../../lib/employeeReport';

interface Props {
  departments: Department[];
  employees: StaffProfile[];
  requirements: HrRequirement[];
}

export default function ReportsTab({ departments, employees, requirements }: Props) {
  const deptMap = new Map(departments.map(d => [d.id, d.name]));

  const employeeRows = employees.map(e => ({
    'Employee Code': e.employeeCode || '—',
    'Full Name': e.fullName,
    'Email': e.email || '—',
    'Phone': e.phone || '—',
    'Department': (e.departmentId && deptMap.get(e.departmentId)) || 'Unassigned',
    'Job Title': e.jobTitle || 'Staff',
    'Employment Type': e.employmentType || 'Full-time',
    'Status': e.status,
    'Hired Date': e.hiredOn || '—',
    'Base Salary': e.salary ? `₹${e.salary}` : '—',
  }));

  const departmentRows = departments.map(d => {
    const deptEmps = employees.filter(e => e.departmentId === d.id);
    const deptReqs = requirements.filter(r => r.departmentId === d.id);
    return {
      'Department Name': d.name,
      'Department Code': d.code || '—',
      'Total Employees': deptEmps.length,
      'Active Employees': deptEmps.filter(e => e.status === 'Active').length,
      'Open Requirements': deptReqs.filter(r => r.status !== 'Fulfilled' && r.status !== 'Filled' && r.status !== 'Cancelled').length,
      'Description': d.description || '—',
    };
  });

  const requirementRows = requirements.map(r => ({
    'Requirement ID': r.id,
    'Role / Title': r.title,
    'Designation': r.designation || r.title,
    'Department': (r.departmentId && deptMap.get(r.departmentId)) || 'Unassigned',
    'Openings': r.openings,
    'Urgency': r.urgency,
    'Experience Required (Yrs)': r.experienceYears ?? 0,
    'Qualification': r.qualification || '—',
    'Status': r.status,
    'Opened On': r.openedOn || '—',
    'Closing Date': r.closesOn || '—',
  }));

  const payrollSummaryRows = employees
    .filter(e => e.salary && e.salary > 0)
    .map(e => ({
      'Employee Code': e.employeeCode || '—',
      'Full Name': e.fullName,
      'Department': (e.departmentId && deptMap.get(e.departmentId)) || 'Unassigned',
      'Designation': e.jobTitle || 'Staff',
      'Status': e.status,
      'Basic Salary': e.salary ?? 0,
      'Estimated Annual CTC': (e.salary ?? 0) * 12,
    }));

  return (
    <div className="flex flex-col gap-5">
      <section className="card overflow-hidden">
        <div className="card-header">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-slate-100 p-2.5 text-slate-700"><FileText size={18} /></div>
            <div>
              <h2 className="card-title">Employee reports & scanned documents</h2>
              <p className="mt-1 text-xs text-slate-500">Create an individual PDF report or open the scanned soft copies stored in each employee profile.</p>
            </div>
          </div>
        </div>
        {employees.length ? (
          <div className="divide-y divide-slate-100">
            {employees.map(employee => {
              const documents = getEmployeeDocuments(employee);
              const departmentName = (employee.departmentId && deptMap.get(employee.departmentId)) || 'Unassigned';
              return (
                <div key={employee.id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-52">
                    <div className="font-semibold text-slate-800">{employee.fullName}</div>
                    <div className="text-xs text-slate-500">{employee.employeeCode} · {employee.jobTitle} · {departmentName}</div>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    {documents.length ? documents.map(document => (
                      <a
                        key={`${employee.id}-${document.url}`}
                        href={document.url}
                        download
                        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-teal-300 hover:text-teal-700"
                        title={`Download ${document.name}`}
                      >
                        <ExternalLink size={12} />
                        <span className="max-w-40 truncate">{document.name}</span>
                      </a>
                    )) : <span className="text-xs text-amber-700">No scanned copies uploaded yet</span>}
                  </div>
                  <button
                    className="btn-download shrink-0 text-xs"
                    onClick={async () => {
                      try {
                        await printEmployeeReport(employee, departmentName);
                      } catch (error) {
                        alert(error instanceof Error ? error.message : 'Unable to create the employee report.');
                      }
                    }}
                    title="Print or save as PDF"
                  >
                    <Download size={14} /> Employee PDF
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="px-5 pb-5 text-sm text-slate-500">No employee records are available.</p>
        )}
      </section>
      <ReportGrid
        accent={ACCENT.hr}
        reports={[
        {
          title: 'Employee Directory Report',
          description: 'Export all employee profiles, departments, job designations, status, and contact details.',
          icon: <Users size={18} />,
          rows: employeeRows,
        },
        {
          title: 'Department Headcount Report',
          description: 'Departmental staff distribution, active headcount, and hiring requirements overview.',
          icon: <Building2 size={18} />,
          rows: departmentRows,
        },
        {
          title: 'HR Requirements & Hiring Pipeline',
          description: 'Hiring needs, open positions, experience requirements, urgency levels, and closure targets.',
          icon: <ClipboardList size={18} />,
          rows: requirementRows,
        },
        {
          title: 'Compensation & Payroll Estimate',
          description: 'Salary structures and compensation data for all active organization staff.',
          icon: <DollarSign size={18} />,
          rows: payrollSummaryRows,
        },
        ]}
      />
    </div>
  );
}
