import { useState } from 'react';
import axios from 'axios';
import { Pencil, Power, ShieldCheck, Trash2, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

/** Shared controls for Settings > Meta / WhatsApp config cards (status, edit, activate/deactivate, token check). */

const formatDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const TokenDate = ({ value }) => <>{formatDate(value) || 'Not recorded'}</>;

export const StatusBadge = ({ active }) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
      active
        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
        : 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-500/20'
    }`}
  >
    <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-slate-400'}`} />
    {active ? 'Active' : 'Inactive'}
  </span>
);

const iconBtn = 'p-2 rounded-xl border border-transparent transition-all disabled:opacity-40 disabled:cursor-not-allowed';

/**
 * type: 'meta' | 'whatsapp'
 * onChanged(): reload the list (and notify other pages)
 */
export const ConfigCardActions = ({ type, config, token, onEdit, onDelete, onChanged }) => {
  const [busy, setBusy] = useState(null); // 'status' | 'test'
  const [result, setResult] = useState(null); // { ok, message }
  const base = type === 'meta' ? '/api/meta/configs' : '/api/whatsapp/configs';
  const headers = { Authorization: `Bearer ${token}` };
  const label = type === 'meta' ? 'Meta account' : 'WhatsApp number';

  const toggleStatus = async () => {
    const next = !config.is_active;
    const msg = next
      ? `Activate "${config.name}"? It will be used again across the app.`
      : `Deactivate "${config.name}"?\n\nIts token will not be used anywhere (dashboards, sending, syncs, external API) until you activate it again. Nothing is deleted.`;
    if (!window.confirm(msg)) return;
    setBusy('status');
    setResult(null);
    try {
      const res = await axios.patch(`${base}/${config.id}/status`, { is_active: next }, { headers });
      setResult({ ok: true, message: res.data.message });
      onChanged();
    } catch (err) {
      setResult({ ok: false, message: err.response?.data?.message || `Failed to update this ${label}.` });
    } finally {
      setBusy(null);
    }
  };

  const testToken = async () => {
    setBusy('test');
    setResult(null);
    try {
      const res = await axios.post(`${base}/${config.id}/test`, {}, { headers });
      setResult({ ok: res.data.valid, message: res.data.message });
    } catch (err) {
      setResult({ ok: false, message: err.response?.data?.message || 'Could not check the token.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={testToken}
          disabled={busy !== null}
          className={`${iconBtn} text-slate-400 hover:text-blue-500 hover:bg-blue-500/10`}
          title="Check if the token is still working"
        >
          {busy === 'test' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
        </button>
        <button
          onClick={() => onEdit(config)}
          disabled={busy !== null}
          className={`${iconBtn} text-slate-400 hover:text-amber-500 hover:bg-amber-500/10`}
          title="Edit / update token"
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          onClick={toggleStatus}
          disabled={busy !== null}
          className={`${iconBtn} ${config.is_active ? 'text-emerald-500 hover:text-slate-500 hover:bg-slate-500/10' : 'text-slate-400 hover:text-emerald-500 hover:bg-emerald-500/10'}`}
          title={config.is_active ? 'Deactivate' : 'Activate'}
        >
          {busy === 'status' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
        </button>
        <button
          onClick={() => onDelete(config.id)}
          disabled={busy !== null}
          className={`${iconBtn} text-slate-400 hover:text-red-500 hover:bg-red-500/10`}
          title="Delete Connection"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      {result && (
        <div
          className={`basis-full mt-3 flex items-start gap-2 px-3 py-2 rounded-xl text-[11px] font-medium border ${
            result.ok
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              : 'bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400'
          }`}
        >
          {result.ok ? <CheckCircle2 className="w-3.5 h-3.5 mt-px shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" />}
          <span>{result.message}</span>
        </div>
      )}
    </>
  );
};
