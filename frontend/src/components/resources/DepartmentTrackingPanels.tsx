import { useEffect, useState } from 'react';
import { apiList, apiRequest, downloadApiFile } from '../../services/apiClient';
import { DEPARTMENTS } from '@/data/departmentTemplates';

type Module = 'budget' | 'resource';
type RecordOption = { id: string; label: string; ownerType: 'budget-item' | 'expense' | 'resource' };
type TrackingRow = {
  id: string; module: Module; department: string; subfield: string;
  expectedValue: number; allocatedValue: number; actualValue: number;
  unit: string; periodType: string; periodStart: string; notes: string;
};
type Attachment = { id: string; fileName: string; contentType: string; fileSize: number; createdAt: string; caption?: string };

const today = () => new Date().toISOString().slice(0, 10);
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(n || 0));

export function DepartmentTrackingPanel({ projectId, module }: { projectId: string; module: Module }) {
  const [rows, setRows] = useState<TrackingRow[]>([]);
  const [department, setDepartment] = useState(DEPARTMENTS[0].name);
  const [subfield, setSubfield] = useState('');
  const [periodType, setPeriodType] = useState('monthly');
  const [periodStart, setPeriodStart] = useState(today());
  const [expected, setExpected] = useState('0');
  const [allocated, setAllocated] = useState('0');
  const [actual, setActual] = useState('0');
  const [unit, setUnit] = useState(module === 'budget' ? 'INR' : 'units');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selectedDepartment = DEPARTMENTS.find(d => d.name === department) ?? DEPARTMENTS[0];

  async function load() {
    if (!projectId) return;
    const result = await apiRequest<{ items: TrackingRow[] }>(`/department-tracking?project_id=${encodeURIComponent(projectId)}&module=${module}`);
    setRows(result.items ?? []);
  }
  useEffect(() => { void load().catch(e => setError(e instanceof Error ? e.message : 'Unable to load tracking data.')); }, [projectId, module]);

  async function save() {
    if (!subfield.trim()) { setError('Choose or enter a subfield.'); return; }
    const values = [expected, allocated, actual].map(Number);
    if (values.some(v => !Number.isFinite(v) || v < 0)) { setError('Enter valid non-negative values.'); return; }
    setBusy(true); setError('');
    try {
      await apiRequest('/department-tracking', { method: 'POST', body: JSON.stringify({ projectId, module, department, subfield, periodType, periodStart, expectedValue: values[0], allocatedValue: values[1], actualValue: values[2], unit, notes }) });
      setExpected('0'); setAllocated('0'); setActual('0'); setNotes(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save update.'); }
    finally { setBusy(false); }
  }

  return <section className="card mt-5">
    <div className="card-header"><div><h2 className="card-title">Department-wise {module === 'budget' ? 'Budget' : 'Resource'} Tracking</h2><p className="text-xs text-slate-500 mt-1">Keep a dated history of department and subfield updates.</p></div></div>
    <div className="card-body space-y-4">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="text-xs font-semibold text-slate-600">Department<select className="form-input mt-1" value={department} onChange={e => { setDepartment(e.target.value); setSubfield(''); }}>
          {DEPARTMENTS.map(d => <option key={d.key} value={d.name}>{d.name}</option>)}
        </select></label>
        <label className="text-xs font-semibold text-slate-600">
        Subfield
        <input
            type="text"
            className="form-input mt-1"
            value={subfield}
            onChange={e => setSubfield(e.target.value)}
            placeholder="Enter subfield"
        />
        </label>
        <label className="text-xs font-semibold text-slate-600">Reporting frequency<select className="form-input mt-1" value={periodType} onChange={e => setPeriodType(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
        <label className="text-xs font-semibold text-slate-600">Period start<input type="date" className="form-input mt-1" value={periodStart} onChange={e => setPeriodStart(e.target.value)} /></label>
        <label className="text-xs font-semibold text-slate-600">Expected {module === 'budget' ? '(₹)' : `(${unit})`}<input type="number" min="0" className="form-input mt-1" value={expected} onChange={e => setExpected(e.target.value)} /></label>
        <label className="text-xs font-semibold text-slate-600">Allocated {module === 'budget' ? '(₹)' : `(${unit})`}<input type="number" min="0" className="form-input mt-1" value={allocated} onChange={e => setAllocated(e.target.value)} /></label>
        <label className="text-xs font-semibold text-slate-600">Actual {module === 'budget' ? 'spent (₹)' : `used (${unit})`}<input type="number" min="0" className="form-input mt-1" value={actual} onChange={e => setActual(e.target.value)} /></label>
        <label className="text-xs font-semibold text-slate-600">Unit<input className="form-input mt-1" value={unit} onChange={e => setUnit(e.target.value)} /></label>
      </div>
      <label className="block text-xs font-semibold text-slate-600">Remarks<textarea className="form-input mt-1 min-h-16" value={notes} onChange={e => setNotes(e.target.value)} /></label>
      <button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save reporting update'}</button>
      <div className="overflow-x-auto">
        <table className="w-full text-sm"><thead><tr className="text-left border-b text-slate-500"><th className="p-2">Period</th><th className="p-2">Department / Subfield</th><th className="p-2">Expected</th><th className="p-2">Allocated</th><th className="p-2">Actual</th><th className="p-2">Variance</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id} className="border-b border-slate-100"><td className="p-2">{row.periodType} · {String(row.periodStart).slice(0, 10)}</td><td className="p-2"><b>{row.department}</b><div className="text-xs text-slate-500">{row.subfield}</div></td><td className="p-2">{module === 'budget' ? money(row.expectedValue) : `${row.expectedValue} ${row.unit}`}</td><td className="p-2">{module === 'budget' ? money(row.allocatedValue) : `${row.allocatedValue} ${row.unit}`}</td><td className="p-2">{module === 'budget' ? money(row.actualValue) : `${row.actualValue} ${row.unit}`}</td><td className="p-2">{module === 'budget' ? money(row.allocatedValue - row.actualValue) : `${row.allocatedValue - row.actualValue} ${row.unit}`}</td></tr>)}
          {!rows.length && <tr><td colSpan={6} className="p-5 text-center text-slate-400">No department updates recorded yet.</td></tr>}</tbody></table>
      </div>
    </div>
  </section>;
}

export function RecordAttachmentsPanel({ projectId, records }: { projectId: string; records: RecordOption[] }) {
  const [recordKey, setRecordKey] = useState('');
  const [items, setItems] = useState<Attachment[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = records.find(r => `${r.ownerType}:${r.id}` === recordKey);
  useEffect(() => { if (!records.some(r => `${r.ownerType}:${r.id}` === recordKey)) setRecordKey(records[0] ? `${records[0].ownerType}:${records[0].id}` : ''); }, [records, recordKey]);
  async function load() {
    if (!selected) { setItems([]); return; }
    const result = await apiRequest<{ items: Attachment[] }>(`/project-records/${selected.ownerType}/${selected.id}/attachments`);
    setItems(result.items ?? []);
  }
  useEffect(() => { void load().catch(e => setError(e instanceof Error ? e.message : 'Unable to load attachments.')); }, [recordKey, records.length]);
  async function upload() {
    if (!selected || !file) { setError('Choose a record and a file.'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('Each file must be 10 MB or smaller.'); return; }
    const data = new FormData(); data.append('file', file); data.append('caption', caption);
    setBusy(true); setError('');
    try { await apiRequest(`/project-records/${selected.ownerType}/${selected.id}/attachments`, { method: 'POST', body: data }); setFile(null); setCaption(''); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Upload failed.'); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm('Delete this attachment?')) return;
    try { await apiRequest(`/project-attachments/${id}`, { method: 'DELETE' }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete attachment.'); }
  }
  return <section className="card mt-5"><div className="card-header"><div><h2 className="card-title">Bills, Photos & Supporting Documents</h2><p className="text-xs text-slate-500 mt-1">Attach evidence to a specific budget, expense or resource record.</p></div></div>
    <div className="card-body space-y-3">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <label className="block text-xs font-semibold text-slate-600">Select record<select className="form-input mt-1" value={recordKey} onChange={e => setRecordKey(e.target.value)}><option value="">Select a record</option>{records.map(r => <option key={`${r.ownerType}:${r.id}`} value={`${r.ownerType}:${r.id}`}>{r.label}</option>)}</select></label>
      {selected && <>
        <div className="grid sm:grid-cols-2 gap-3"><label className="text-xs font-semibold text-slate-600">Upload PDF, photo, Word or Excel file<input className="form-input mt-1" type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label><label className="text-xs font-semibold text-slate-600">Caption / description<input className="form-input mt-1" value={caption} onChange={e => setCaption(e.target.value)} placeholder="e.g. Original purchase bill" /></label></div>
        <button type="button" className="btn-primary" disabled={!file || busy} onClick={() => void upload()}>{busy ? 'Uploading…' : 'Upload attachment'}</button>
        <ul className="divide-y divide-slate-100">{items.map(item => <li key={item.id} className="py-2 flex items-center gap-3"><div className="min-w-0 flex-1"><p className="text-sm font-semibold truncate">{item.fileName}</p><p className="text-xs text-slate-500">{item.caption || item.contentType} · {(item.fileSize / 1024).toFixed(0)} KB · {new Date(item.createdAt).toLocaleString()}</p></div><button type="button" className="btn-secondary" onClick={() => void downloadApiFile(`/project-attachments/${item.id}/download`, item.fileName)}>View / Download</button><button type="button" className="text-xs text-red-600" onClick={() => void remove(item.id)}>Delete</button></li>)}{!items.length && <li className="py-4 text-sm text-slate-400">No attachments uploaded for this record.</li>}</ul>
      </>}
      {!records.length && <p className="text-sm text-slate-400">Create a budget, expense or resource record first to attach documents.</p>}
    </div>
  </section>;
}
