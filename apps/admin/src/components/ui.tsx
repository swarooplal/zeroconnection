import type { ReactNode } from 'react';
import { errorText } from '../api';

export const ErrorBox = ({ error }: { error: unknown }) => (error ? <div className="err" role="alert">{errorText(error)}</div> : null);

export function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="toggle">
      <span>
        {label}
        {hint && <span className="muted small" style={{ display: 'block' }}>{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Confirm({ title, body, confirmLabel = 'Delete', busy, onConfirm, onCancel }: { title: string; body: string; confirmLabel?: string; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal">
        <h2>{title}</h2>
        <p className="muted">{body}</p>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="btn danger" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export const Loading = () => <div className="empty">Loading…</div>;

export function Pager({ page, count, onPage }: { page: number; count: number; onPage: (p: number) => void }) {
  return (
    <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
      <button className="btn secondary small" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="muted small">Page {page}</span>
      <button className="btn secondary small" disabled={count < 50} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}
