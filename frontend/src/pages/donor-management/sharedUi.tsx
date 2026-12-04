import React from 'react';
import { X } from 'lucide-react';

export function notifyModule(message: string) {
  window.dispatchEvent(new CustomEvent('ngo:notify', { detail: message }));
}

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function formatMoney(amount: number | string | null | undefined, currency = 'INR'): string {
  const num = Number(amount ?? 0);
  const code = (currency || 'INR').trim().toUpperCase();
  if (code === 'INR') {
    return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  }
  const sym = code === 'USD' ? '$' : code === 'EUR' ? '€' : code === 'GBP' ? '£' : `${code} `;
  return `${sym}${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}${sym.length === 1 ? ` ${code}` : ''}`;
}

export function formatDateShort(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function Dialog({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4" onClick={onClose}>
      <section
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-xl'} max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-bold text-slate-800">{title}</h2>
          <button
            type="button"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function ConfirmDeleteDialog({
  title,
  message,
  busy = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog title={title} onClose={onCancel}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{message}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Deleting…' : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export function StatCard({
  icon,
  label,
  value,
  sub,
  tone = 'teal',
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  tone?: 'teal' | 'blue' | 'green' | 'amber' | 'purple';
}) {
  const toneMap = {
    teal: { bg: '#E6F7F9', color: '#0F766E' },
    blue: { bg: '#E0F2FE', color: '#0369A1' },
    green: { bg: '#DCFCE7', color: '#15803D' },
    amber: { bg: '#FEF3C7', color: '#B45309' },
    purple: { bg: '#F3E8FF', color: '#7C3AED' },
  };
  const theme = toneMap[tone];

  return (
    <div className="stat-card flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="p-2.5 rounded-xl" style={{ background: theme.bg, color: theme.color }}>
          {icon}
        </div>
        <div className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-1 rounded-full">{sub}</div>
      </div>
      <div>
        <div className="text-2xl font-extrabold text-slate-800" style={{ fontFamily: 'Nunito, sans-serif' }}>
          {value}
        </div>
        <div className="text-xs text-slate-500 mt-0.5">{label}</div>
      </div>
    </div>
  );
}

export function StatusBadge({
  label,
  tone = 'teal',
}: {
  label: string;
  tone?: 'teal' | 'blue' | 'amber' | 'green' | 'red' | 'gray' | 'purple';
}) {
  const toneMap = {
    teal: 'badge badge-teal',
    blue: 'badge badge-blue',
    amber: 'badge badge-yellow',
    green: 'badge badge-green',
    red: 'badge badge-red',
    gray: 'badge badge-gray',
    purple: 'badge badge-purple',
  };
  return <span className={toneMap[tone] ?? 'badge badge-teal'}>{label}</span>;
}

export function statusToneFor(status: string): 'teal' | 'blue' | 'amber' | 'green' | 'red' | 'gray' | 'purple' {
  const normalized = (status || '').toLowerCase();
  if (
    ['received', 'sent', 'approved', 'cleared', 'fcra verified', 'disbursed', 'completed', 'active', 'eligible'].includes(
      normalized,
    )
  ) {
    return 'green';
  }
  if (['failed', 'rejected', 'non-compliant', 'ineligible', 'cancelled', 'refunded'].includes(normalized)) {
    return 'red';
  }
  if (['pending', 'pending approval', 'pending compliance review', 'pledged', 'on hold', 'skipped'].includes(normalized)) {
    return 'amber';
  }
  if (['under review', 'under legal review', 'sanctioned', 'applied', 'utilization submitted', 'engaged'].includes(normalized)) {
    return 'blue';
  }
  return 'gray';
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="card-header">
      <div>
        <div className="card-title">{title}</div>
        {subtitle && <div className="text-[11px] text-slate-400 mt-1">{subtitle}</div>}
      </div>
      {actions}
    </div>
  );
}
