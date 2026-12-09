import { useState, type FormEvent } from 'react';
import { DataTable, PageTabs, SelectField, StatusBadge, TextField, ACCENT, type Column } from '../../../components/people';
import { type Assignment, type AttendanceRec, type Volunteer } from './data';

interface Props {
  volunteers: Volunteer[];
  assignments: Assignment[];
  records: AttendanceRec[];
  onMark: (record: AttendanceRec) => void | Promise<void>;
}

const VIEWS = [
  { id: 'mark', label: 'Mark Attendance' },
  { id: 'missing', label: 'Missing Attendance' },
  { id: 'history', label: 'Attendance History' },
  { id: 'Event', label: 'Event Attendance' },
  { id: 'Project', label: 'Project Attendance' },
  { id: 'Unlinked', label: 'Unlinked Records' },
];

const assignmentDate = (assignment: Assignment) => assignment.endsOn || assignment.scheduledOn || '';
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const displayDate = (date: string) => {
  if (!date) return 'No scheduled date';
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function AttendanceTab({ volunteers, assignments, records, onMark }: Props) {
  const [view, setView] = useState('mark');
  const [volunteerId, setVolunteerId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [status, setStatus] = useState<AttendanceRec['status']>('Present');
  const [hours, setHours] = useState('4');
  const [formError, setFormError] = useState('');
  const name = (id: string) => volunteers.find(volunteer => volunteer.id === id)?.name ?? id;
  const eligibleAssignments = assignments.filter(assignment =>
    ['Ongoing', 'Completed'].includes(assignment.status) && assignmentDate(assignment),
  );
  const volunteerAssignments = eligibleAssignments.filter(assignment => assignment.volunteerId === volunteerId);
  const selectedVolunteer = volunteers.find(volunteer => volunteer.id === volunteerId);
  const selectedAssignment = volunteerAssignments.find(assignment => assignment.id === assignmentId);
  const missingAssignments = eligibleAssignments.filter(assignment =>
    assignmentDate(assignment) < localToday() &&
    !records.some(record =>
      record.assignmentId === assignment.id &&
      record.attendanceDate === assignmentDate(assignment),
    ),
  );
  const rows = view === 'history' ? records : records.filter(record => record.kind === view);
  const cols: Column<AttendanceRec>[] = [
    { header: 'Date', render: record => <span className="text-xs">{record.date}</span> },
    { header: 'Volunteer', render: record => <span className="font-semibold text-slate-800">{name(record.volunteerId)}</span> },
    { header: 'Type', render: record => record.kind },
    { header: 'Project / Event', render: record => record.target },
    { header: 'Hours', render: record => record.hours },
    { header: 'Status', render: record => <StatusBadge status={record.status} /> },
  ];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    if (!selectedVolunteer) {
      setFormError('Choose a volunteer first.');
      return;
    }
    if (!selectedAssignment || selectedAssignment.volunteerId !== volunteerId) {
      setFormError('Choose an active or completed assignment for the selected volunteer.');
      return;
    }
    const scheduledOn = assignmentDate(selectedAssignment);
    if (scheduledOn > localToday()) {
      setFormError('Attendance can only be recorded on or after the assignment date.');
      return;
    }
    if (status !== 'Absent' && (!Number.isFinite(Number(hours)) || Number(hours) < 0)) {
      setFormError('Enter a valid non-negative number of attendance hours.');
      return;
    }
    void onMark({
      id: `AT-${String(records.length + 1).padStart(3, '0')}`,
      volunteerId,
      assignmentId: selectedAssignment.id,
      attendanceDate: scheduledOn,
      date: displayDate(scheduledOn),
      kind: selectedAssignment.kind,
      target: selectedAssignment.target,
      status,
      hours: status === 'Absent' ? 0 : Number(hours) || 0,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageTabs tabs={VIEWS} active={view} onChange={setView} accent={ACCENT.volunteer} />
      {view === 'mark' && (
        <form className="card card-body grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-6" onSubmit={submit}>
          <SelectField
            label="Volunteer"
            value={volunteerId}
            onChange={value => { setVolunteerId(value); setAssignmentId(''); }}
            options={[
              { label: 'Choose volunteer…', value: '' },
              ...volunteers.map(volunteer => ({
                label: `${volunteer.displayId} · ${volunteer.name}`,
                value: volunteer.id,
              })),
            ]}
            required
          />
          <SelectField
            label="Event / project assignment"
            value={assignmentId}
            onChange={setAssignmentId}
            disabled={!volunteerId}
            options={[
              { label: volunteerId ? 'Choose assignment…' : 'Select a volunteer first', value: '' },
              ...volunteerAssignments.map(assignment => ({
                label: `${assignment.kind} · ${assignment.target} · ${displayDate(assignmentDate(assignment))}`,
                value: assignment.id,
              })),
            ]}
            required
          />
          <div className="text-xs text-slate-600">
            {selectedAssignment ? `Attendance date: ${displayDate(assignmentDate(selectedAssignment))}` : volunteerId && !volunteerAssignments.length ? 'This volunteer has no active or completed assignments.' : 'Attendance is recorded against an assignment, not a calendar day.'}
          </div>
          <SelectField label="Status" value={status} onChange={value => setStatus(value as AttendanceRec['status'])} options={['Present', 'Late', 'Absent']} />
          <TextField label="Hours" type="number" step="0.5" value={hours} onChange={setHours} disabled={status === 'Absent'} />
          {formError && <p role="alert" className="text-xs text-rose-700 sm:col-span-2 lg:col-span-3">{formError}</p>}
          <button className="btn-primary justify-center" type="submit">Mark attendance</button>
        </form>
      )}
      {view === 'missing' ? (
        <div className="card overflow-hidden">
          <div className="card-header">
            <h2 className="card-title">Assignments missing attendance</h2>
            <p className="mt-1 text-xs text-slate-500">Past event/project assignments with no attendance record yet.</p>
          </div>
          {missingAssignments.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>{['Volunteer', 'Type', 'Event / project', 'Scheduled date', 'Status'].map(header => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {missingAssignments.map(assignment => (
                    <tr key={assignment.id}>
                      <td className="px-4 py-3 font-semibold">{name(assignment.volunteerId)}</td>
                      <td className="px-4 py-3">{assignment.kind}</td>
                      <td className="px-4 py-3">{assignment.target}</td>
                      <td className="px-4 py-3">{displayDate(assignmentDate(assignment))}</td>
                      <td className="px-4 py-3"><StatusBadge status="Missing" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="p-5 text-sm text-slate-500">All completed assignments have attendance recorded.</p>}
        </div>
      ) : view !== 'mark' ? (
        <div className="card overflow-hidden">
          <div className="card-header"><h2 className="card-title">{VIEWS.find(item => item.id === view)?.label}</h2></div>
          <DataTable columns={cols} rows={rows} rowKey={record => record.id} emptyTitle="No attendance records" />
        </div>
      ) : null}
    </div>
  );
}
