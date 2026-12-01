import { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';

type Notice = { id: string; title: string; message: string; isRead: boolean; createdAt: string };
export default function HrProjectNotifications() {
  const [items, setItems] = useState<Notice[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { void apiRequest<{ items: Notice[] }>('/my-hr-notifications').then(r => setItems(r.items ?? [])).catch(e => setError(e instanceof Error ? e.message : 'Unable to load HR notifications.')); }, []);
  async function markRead(id: string) {
    try { await apiRequest(`/my-hr-notifications/${id}/read`, { method: 'PATCH' }); setItems(old => old.map(n => n.id === id ? { ...n, isRead: true } : n)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update notification.'); }
  }
  return <section className="card mb-4"><div className="card-header"><div className="flex items-center gap-2"><Bell size={17} /><h2 className="card-title">Project Planning Notifications</h2></div><span className="badge badge-teal">{items.filter(n => !n.isRead).length} unread</span></div><div className="card-body">
    {error && <p role="alert" className="text-sm text-red-600 mb-2">{error}</p>}
    {!items.length ? <p className="text-sm text-slate-500">No project planning notifications.</p> : <ul className="divide-y divide-slate-100">{items.map(n => <li key={n.id} className="py-3 flex gap-3 items-start"><div className="min-w-0 flex-1"><p className={`text-sm ${n.isRead ? 'font-medium text-slate-600' : 'font-bold text-slate-900'}`}>{n.title}</p><p className="text-sm text-slate-600 mt-1">{n.message}</p><p className="text-xs text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</p></div>{!n.isRead && <button type="button" className="btn-secondary shrink-0" onClick={() => void markRead(n.id)}><Check size={14} /> Mark read</button>}</li>)}</ul>}
  </div></section>;
}
