import { useId } from 'react';

interface Base { hideLabel?: boolean; label: string; value: string; onChange: (v: string) => void; required?: boolean; wide?: boolean; placeholder?: string; disabled?: boolean; step?: string | number; underline?: boolean }

function RequiredMarker() {
  return <span className="ml-1 text-rose-600" aria-hidden="true">*</span>;
}

export function TextField({ label, value, onChange, required, wide, type = 'text', placeholder, disabled, step, underline }: Base & { type?: string }) {
  const id = useId();
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label className="form-label" htmlFor={id}>{label}{required && <RequiredMarker />}</label>
      <input id={id} className={`form-input${underline ? ' application-underline' : ''}`} type={type} maxLength={type === 'email' ? 254 : undefined} step={step} required={required} aria-required={required} placeholder={placeholder} disabled={disabled} value={value} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

type SelectOption = string | { label: string; value: string };

export function SelectField({ label, value, onChange, options, required, wide, hideLabel, disabled, underline }: Base & { options: SelectOption[] }) {
  const id = useId();
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label className={hideLabel ? 'sr-only' : 'form-label'} htmlFor={id}>{label}{required && <RequiredMarker />}</label>
      <select id={id} className={`form-input${underline ? ' application-underline' : ''}`} required={required} aria-required={required} disabled={disabled} value={value} onChange={e => onChange(e.target.value)}>
        {options.map(option => {
          const item = typeof option === 'string' ? { label: option, value: option } : option;
          return <option key={item.value} value={item.value}>{item.label}</option>;
        })}
      </select>
    </div>
  );
}

export function TextAreaField({ label, value, onChange, required, wide = true, placeholder, disabled, underline }: Base) {
  const id = useId();
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label className="form-label" htmlFor={id}>{label}{required && <RequiredMarker />}</label>
      <textarea id={id} className={`form-input min-h-[80px]${underline ? ' application-underline' : ''}`} required={required} aria-required={required} disabled={disabled} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
    </div>
  );
}
