import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DataTable, DetailDrawer, InfoGrid, Modal, SelectField, StatusBadge, TextAreaField, TextField, ACCENT, PageTabs, type Column } from '../../../components/people';
import { type Assignment, type VApplication, type Volunteer } from './data';

interface Props { volunteers: Volunteer[]; applications: VApplication[]; assignments: Assignment[]; onAdd: (a: Assignment) => void; onStatus: (id: string, s: Assignment['status']) => void }
const VIEWS = [{ id: 'Project', label: 'Project Assignments' }, { id: 'Event', label: 'Event Assignments' }, { id: 'History', label: 'Assignment History' }];
const displayDate = (value?: string | null) => value
  ? new Date(`${value}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  : 'Not scheduled';

export default function AssignmentsTab({ volunteers, applications, assignments, onAdd, onStatus }: Props) {
  const [view, setView] = useState('Project'); const [open, setOpen] = useState(false); const [selId, setSelId] = useState<string | null>(null);
  const [f, setF] = useState({ volunteerId: volunteers.find(v => v.status === 'Active')?.id ?? '', kind: 'Project', target: '', role: '', date: '', endsOn: '', responsibilities: '' });
  const [formError, setFormError] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v, ...(k === 'kind' || k === 'volunteerId' ? { target: '' } : {}) }));
  const vname = (id: string) => volunteers.find(v => v.id === id)?.name ?? id;
  const sel = assignments.find(a => a.id === selId) ?? null;
  const rows = view === 'History' ? assignments.filter(a => a.status === 'Completed') : assignments.filter(a => a.kind === view && a.status !== 'Completed');
  const selectedVolunteer = volunteers.find(v => v.id === f.volunteerId);
  const targetOptions = applications.reduce<{ label: string; value: string }[]>((options, application) => {
    if (
      selectedVolunteer &&
      application.email.toLowerCase() === selectedVolunteer.email.toLowerCase() &&
      application.status !== 'Rejected' &&
      application.targetKind === f.kind &&
      application.targetId &&
      !options.some(option => option.value === application.targetId)
    ) {
      options.push({ label: application.targetLabel || application.targetId, value: application.targetId });
    }
    return options;
  }, []);

  const submit = () => {
    const target = targetOptions.find(option => option.value === f.target);
    if (!f.role.trim() || !target || !f.date) {
      setFormError('Choose a volunteer, opportunity, role and start date.');
      return;
    }
    if (f.endsOn && f.endsOn < f.date) {
      setFormError('End date cannot be before the start date.');
      return;
    }
    setFormError('');
    onAdd({ id: `AS-${String(assignments.length + 1).padStart(3, '0')}`, volunteerId: f.volunteerId, kind: f.kind as Assignment['kind'], target: target.label, targetId: target.value, role: f.role.trim(), date: new Date(`${f.date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), scheduledOn: f.date, endsOn: f.endsOn || null, status: 'Upcoming', responsibilities: f.responsibilities });
    setOpen(false); setF(p => ({ ...p, role: '', date: '', endsOn: '', responsibilities: '' }));
  };
  const cols: Column<Assignment>[] = [
    { header: 'Volunteer', render: a => <span className="font-semibold text-slate-800">{vname(a.volunteerId)}</span> },
    { header: 'Project / Event', render: a => a.target }, { header: 'Role', render: a => a.role },
    { header: 'Assignment period', render: a => <span className="text-xs">{a.endsOn ? `${a.date} – ${displayDate(a.endsOn)}` : a.date}</span> }, { header: 'Status', render: a => <StatusBadge status={a.status} /> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTabs tabs={VIEWS} active={view} onChange={setView} accent={ACCENT.volunteer} />
        <button className="btn-primary" onClick={() => { setFormError(''); setOpen(true); }}><Plus size={14} /> Assign Volunteer</button>
      </div>
      <div className="card overflow-hidden"><DataTable columns={cols} rows={rows} rowKey={a => a.id} onRowClick={a => setSelId(a.id)} emptyTitle="No assignments here" /></div>
      <Modal open={open} onClose={() => setOpen(false)} title="Assign Volunteer" submitLabel="Assign" onSubmit={submit}>
        <SelectField label="Volunteer" value={f.volunteerId} onChange={set('volunteerId')} options={volunteers.filter(v => v.status === 'Active').map(v => ({ label: `${v.displayId} - ${v.name}`, value: v.id }))} wide />
        <SelectField label="Type" value={f.kind} onChange={set('kind')} options={['Project', 'Event']} />
        <SelectField label={`${f.kind} applied for`} value={f.target} onChange={set('target')} options={[{ label: targetOptions.length ? 'Select an applied-for opportunity' : `No matching ${f.kind.toLowerCase()} applications`, value: '' }, ...targetOptions]} required disabled={!targetOptions.length} wide />
        {!targetOptions.length && <p className="sm:col-span-2 text-xs text-slate-500">The selected volunteer must apply for a {f.kind.toLowerCase()} before an assignment can be created.</p>}
        <TextField label="Role" value={f.role} onChange={set('role')} required />
        <TextField label="Start date" type="date" value={f.date} onChange={set('date')} required />
        <TextField label="End date (projects)" type="date" value={f.endsOn} onChange={set('endsOn')} />
        <TextAreaField label="Responsibilities" value={f.responsibilities} onChange={set('responsibilities')} />
        {formError && <p role="alert" className="text-xs text-rose-700 sm:col-span-2">{formError}</p>}
      </Modal>
      <DetailDrawer open={!!sel} onClose={() => setSelId(null)} title={sel?.target ?? ''} subtitle={sel ? `${sel.id} · ${sel.kind} assignment` : ''} accent={ACCENT.volunteer}>
        {sel && <div className="flex flex-col gap-5">
          <InfoGrid items={[['Volunteer', vname(sel.volunteerId)], ['Project / Event', sel.target], ['Role', sel.role], ['Start date', sel.date], ['Attendance due', displayDate(sel.endsOn || sel.scheduledOn || '')], ['Status', <StatusBadge key="s" status={sel.status} />], ['Responsibilities', sel.responsibilities]]} />
          <SelectField label="Update status" value={sel.status} onChange={v => onStatus(sel.id, v as Assignment['status'])} options={['Upcoming', 'Ongoing', 'Completed']} />
        </div>}
      </DetailDrawer>
    </div>
  );
}
