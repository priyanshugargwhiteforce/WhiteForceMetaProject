import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  KeyRound, Plus, Copy, Check, RotateCw, Ban, ScrollText, Pencil, X,
  ShieldCheck, AlertTriangle, BookOpen, MessageCircle, Lock
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const card = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-sm';
const input = 'w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500';
const label = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1';

const formatDate = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const toLocalInput = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const CopyButton = ({ value, small = false }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
      className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-blue-600 hover:border-blue-500/50 transition-all ${small ? 'px-1.5 py-1' : 'px-2.5 py-1.5 text-xs font-semibold'}`}
      title="Copy"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
      {!small && <span>{copied ? 'Copied' : 'Copy'}</span>}
    </button>
  );
};

const Modal = ({ title, icon: Icon, onClose, children, footer, wide = false }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-t-2xl sm:rounded-2xl w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} max-h-[92vh] flex flex-col shadow-2xl overflow-hidden`}>
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">{Icon && <Icon className="w-5 h-5 text-blue-500" />}{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-slate-200 dark:border-white/10 flex justify-end gap-3 bg-slate-50 dark:bg-slate-800/60">{footer}</div>}
      </div>
    </div>
  );
};

const emptyForm = { name: '', whatsapp_config_ids: [], allow_write: false, allowed_ips: '', expires_at: '' };

const ApiKeys = () => {
  const { token } = useAuth();
  const headers = { Authorization: `Bearer ${token}` };
  const [clients, setClients] = useState([]);
  const [numbers, setNumbers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null); // null | 'new' | client
  const [saving, setSaving] = useState(false);
  const [credentials, setCredentials] = useState(null); // { api_key, api_secret, title }
  const [logsFor, setLogsFor] = useState(null);
  const [logs, setLogs] = useState([]);
  const [showDocs, setShowDocs] = useState(false);

  // Fetches data only; state is applied in promise callbacks
  const fetchAll = useCallback(() => {
    const auth = { headers: { Authorization: `Bearer ${token}` } };
    return Promise.all([axios.get('/api/api-clients', auth), axios.get('/api/api-clients/whatsapp-numbers', auth)]);
  }, [token]);

  const applyResult = useCallback((promise) => promise
    .then(([c, n]) => {
      setClients(c.data.clients || []);
      setNumbers(n.data.numbers || []);
      setError('');
    })
    .catch((err) => setError(err.response?.data?.message || 'Failed to load API keys.'))
    .finally(() => setLoading(false)), []);

  const load = useCallback(() => applyResult(fetchAll()), [applyResult, fetchAll]);

  useEffect(() => {
    applyResult(fetchAll());
  }, [applyResult, fetchAll]);

  const numberName = (id) => {
    const n = numbers.find((x) => x.id === id);
    return n ? `${n.name} (${n.phone_number_id})${n.is_active === false ? ' [inactive]' : ''}` : `#${id}`;
  };

  const openNew = () => { setForm(emptyForm); setEditing('new'); };
  const openEdit = (c) => {
    setForm({ name: c.name, whatsapp_config_ids: c.whatsapp_config_ids, allow_write: c.allow_write, allowed_ips: (c.allowed_ips || []).join(', '), expires_at: toLocalInput(c.expires_at) });
    setEditing(c);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...form, expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null };
      if (editing === 'new') {
        const res = await axios.post('/api/api-clients', payload, { headers });
        setCredentials({ api_key: res.data.api_key, api_secret: res.data.api_secret, title: `API key created: ${res.data.client.name}` });
      } else {
        await axios.put(`/api/api-clients/${editing.id}`, payload, { headers });
      }
      setEditing(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save API key.');
    } finally {
      setSaving(false);
    }
  };

  const rotate = async (c) => {
    if (!window.confirm(`Generate a new secret for "${c.name}"?\n\nThe current secret stops working immediately.`)) return;
    try {
      const res = await axios.post(`/api/api-clients/${c.id}/rotate`, {}, { headers });
      setCredentials({ api_key: res.data.api_key, api_secret: res.data.api_secret, title: `New secret for: ${c.name}` });
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to rotate secret.');
    }
  };

  const revoke = async (c) => {
    if (!window.confirm(`Revoke "${c.name}"?\n\nAll requests with this key will be refused immediately. This cannot be undone.`)) return;
    try {
      await axios.post(`/api/api-clients/${c.id}/revoke`, {}, { headers });
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to revoke key.');
    }
  };

  const openLogs = async (c) => {
    setLogsFor(c);
    setLogs([]);
    try {
      const res = await axios.get(`/api/api-clients/${c.id}/logs?limit=200`, { headers });
      setLogs(res.data.logs || []);
    } catch {
      setLogs([]);
    }
  };

  const toggleNumber = (id) => setForm((f) => ({
    ...f,
    whatsapp_config_ids: f.whatsapp_config_ids.includes(id) ? f.whatsapp_config_ids.filter((x) => x !== id) : [...f.whatsapp_config_ids, id]
  }));

  const baseUrl = `${window.location.origin}/api/v1`;

  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-7xl mx-auto space-y-4">
      <div className={`${card} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><KeyRound className="w-5 h-5 text-blue-500" /> API Keys</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Give other apps WhatsApp access without ever sharing the Meta access token.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowDocs(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"><BookOpen className="w-4 h-4" /> How to use</button>
          <button onClick={openNew} disabled={!numbers.length} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium shadow-sm"><Plus className="w-4 h-4" /> Create API Key</button>
        </div>
      </div>

      <div className="flex items-start gap-2 p-3 rounded-xl border border-blue-500/20 bg-blue-500/5 text-xs text-slate-700 dark:text-slate-300">
        <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
        <span>Apps call <span className="font-mono font-semibold">{baseUrl}</span> with their API key and a signed request. This server adds the access token and calls Meta for them, so the token never leaves the server. Revoking a key stops access immediately.</span>
      </div>

      {error && <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-sm text-rose-600 dark:text-rose-400">{error}</div>}

      <div className={`${card} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400">
                <th className="px-4 py-3 font-semibold">Name / API Key</th>
                <th className="px-4 py-3 font-semibold">WhatsApp numbers</th>
                <th className="px-4 py-3 font-semibold">Access</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Last used</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading…</td></tr>
              ) : clients.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">No API keys yet. Click “Create API Key”.</td></tr>
              ) : clients.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 dark:border-white/5 align-top">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <code className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">{c.key_id}</code>
                      <CopyButton value={c.key_id} small />
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Secret {c.secret_hint} · created {formatDate(c.created_at)}{c.created_by_name ? ` by ${c.created_by_name}` : ''}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                    {c.whatsapp_config_ids.map((id) => <div key={id} className="flex items-center gap-1"><MessageCircle className="w-3 h-3 text-emerald-500" />{numberName(id)}</div>)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${c.allow_write ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'}`}>{c.allow_write ? 'Read + Write' : 'Read only'}</span>
                    {c.allowed_ips?.length > 0 && <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1"><Lock className="w-3 h-3" />{c.allowed_ips.length} IP{c.allowed_ips.length > 1 ? 's' : ''} only</div>}
                    {c.expires_at && <div className="text-[11px] text-slate-500 mt-1">Expires {formatDate(c.expires_at)}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${c.status === 'active' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'}`}>{c.status}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {formatDate(c.last_used_at)}
                    {c.last_used_ip && <div className="text-[11px] text-slate-400">{c.last_used_ip}</div>}
                    <div className="text-[11px] text-slate-400">{c.request_count} requests</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => openLogs(c)} title="Request log" className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"><ScrollText className="w-4 h-4" /></button>
                      {c.status === 'active' && (
                        <>
                          <button onClick={() => openEdit(c)} title="Edit" className="p-1.5 rounded text-blue-600 hover:bg-blue-500/10"><Pencil className="w-4 h-4" /></button>
                          <button onClick={() => rotate(c)} title="New secret" className="p-1.5 rounded text-amber-600 hover:bg-amber-500/10"><RotateCw className="w-4 h-4" /></button>
                          <button onClick={() => revoke(c)} title="Revoke" className="p-1.5 rounded text-rose-600 hover:bg-rose-500/10"><Ban className="w-4 h-4" /></button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <Modal
          title={editing === 'new' ? 'Create API Key' : `Edit: ${editing.name}`}
          icon={KeyRound}
          onClose={() => !saving && setEditing(null)}
          footer={(
            <>
              <button onClick={() => setEditing(null)} disabled={saving} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-600 dark:text-slate-300">Cancel</button>
              <button onClick={save} disabled={saving || !form.name.trim() || !form.whatsapp_config_ids.length} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold">{saving ? 'Saving…' : editing === 'new' ? 'Create Key' : 'Save Changes'}</button>
            </>
          )}
        >
          <div className="space-y-4">
            <div>
              <label className={label}>Name (who / which app uses this key)</label>
              <input className={input} value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. CRM App - Sales Team" />
            </div>
            <div>
              <label className={label}>WhatsApp numbers this key may use</label>
              <div className="space-y-2">
                {numbers.map((n) => (
                  <label key={n.id} className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer ${form.whatsapp_config_ids.includes(n.id) ? 'border-emerald-500/60 bg-emerald-500/5' : 'border-slate-200 dark:border-white/10'}`}>
                    <input type="checkbox" checked={form.whatsapp_config_ids.includes(n.id)} onChange={() => toggleNumber(n.id)} className="w-4 h-4" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {n.name}
                        {n.is_active === false && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-500/10 text-slate-500 align-middle">Inactive</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">Phone ID {n.phone_number_id} · WABA {n.waba_id}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className={label}>Permission</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[{ v: false, t: 'Read only', d: 'Number info, templates, media (GET)' }, { v: true, t: 'Read + Write', d: 'Also send messages, create templates, edit profile' }].map((o) => (
                  <button type="button" key={String(o.v)} onClick={() => setForm({ ...form, allow_write: o.v })} className={`text-left p-3 rounded-xl border ${form.allow_write === o.v ? 'border-blue-500/60 bg-blue-500/5' : 'border-slate-200 dark:border-white/10'}`}>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">{o.t}</div>
                    <div className="text-[11px] text-slate-500">{o.d}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={label}>Allowed IPs (optional, comma separated)</label>
                <input className={input} value={form.allowed_ips} onChange={(e) => setForm({ ...form, allowed_ips: e.target.value })} placeholder="e.g. 203.0.113.10" />
              </div>
              <div>
                <label className={label}>Expires on (optional)</label>
                <input type="datetime-local" className={input} value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Blocked for every key: webhook / subscribed_apps changes, number registration, verification codes, deleting anything, and any other WhatsApp account.</p>
          </div>
        </Modal>
      )}

      {credentials && (
        <Modal
          title={credentials.title}
          icon={ShieldCheck}
          onClose={() => { if (window.confirm('Have you saved the API secret? It will not be shown again.')) setCredentials(null); }}
          footer={<button onClick={() => { if (window.confirm('Have you saved the API secret? It will not be shown again.')) setCredentials(null); }} className="px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">I have saved it</button>}
        >
          <div className="space-y-4">
            <div className="flex items-start gap-2 p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Copy the <b>API secret</b> now and share it only through a secure channel. It is shown <b>only once</b>. If it is lost, use “New secret”.</span>
            </div>
            {[['Base URL', baseUrl], ['API Key', credentials.api_key], ['API Secret', credentials.api_secret]].map(([k, v]) => (
              <div key={k}>
                <label className={label}>{k}</label>
                <div className="flex gap-2">
                  <code className="flex-1 font-mono text-xs break-all p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white">{v}</code>
                  <CopyButton value={v} />
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {logsFor && (
        <Modal title={`Request log: ${logsFor.name}`} icon={ScrollText} onClose={() => setLogsFor(null)} wide>
          {logs.length === 0 ? <p className="text-sm text-slate-500">No requests yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/10"><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Request</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">IP</th><th className="py-2">Note</th></tr></thead>
                <tbody>
                  {logs.map((l, i) => (
                    <tr key={i} className="border-b border-slate-100 dark:border-white/5 text-slate-700 dark:text-slate-300">
                      <td className="py-1.5 pr-3 whitespace-nowrap">{formatDate(l.created_at)}</td>
                      <td className="py-1.5 pr-3 font-mono break-all">{l.method} {l.path}</td>
                      <td className={`py-1.5 pr-3 font-bold ${l.status < 300 ? 'text-emerald-600' : l.status < 500 ? 'text-amber-600' : 'text-rose-600'}`}>{l.status}</td>
                      <td className="py-1.5 pr-3">{l.ip}</td>
                      <td className="py-1.5">{l.note || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      {showDocs && (
        <Modal title="How other apps use the API" icon={BookOpen} onClose={() => setShowDocs(false)} wide>
          <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300">
            <p>Every request must be signed with the API secret (the secret itself is never sent). Full guide and a ready-to-use Node.js client: <code className="font-mono text-xs">Server/docs/EXTERNAL_API.md</code>.</p>
            <div>
              <p className="font-semibold text-slate-900 dark:text-white mb-1">Headers</p>
              <pre className="text-xs font-mono p-3 rounded-xl bg-slate-50 dark:bg-slate-800 overflow-x-auto">{`X-WF-Key:        <API Key>
X-WF-Timestamp:  <unix seconds>
X-WF-Nonce:      <random 32 hex chars, new for every request>
X-WF-Signature:  hex( HMAC_SHA256( secret,
                   timestamp + "\\n" + nonce + "\\n" + METHOD + "\\n" +
                   path_with_query + "\\n" + sha256_hex(raw_body or "") ) )`}</pre>
            </div>
            <div>
              <p className="font-semibold text-slate-900 dark:text-white mb-1">Endpoints</p>
              <pre className="text-xs font-mono p-3 rounded-xl bg-slate-50 dark:bg-slate-800 overflow-x-auto">{`GET  /api/v1/whatsapp/numbers
GET  /api/v1/whatsapp/{config_id}/graph/phone
POST /api/v1/whatsapp/{config_id}/graph/phone/messages            (write)
GET  /api/v1/whatsapp/{config_id}/graph/phone/whatsapp_business_profile
POST /api/v1/whatsapp/{config_id}/graph/phone/whatsapp_business_profile (write)
GET  /api/v1/whatsapp/{config_id}/graph/waba
GET  /api/v1/whatsapp/{config_id}/graph/waba/phone_numbers
GET  /api/v1/whatsapp/{config_id}/graph/waba/message_templates
POST /api/v1/whatsapp/{config_id}/graph/waba/message_templates     (write)
GET  /api/v1/whatsapp/{config_id}/media/{media_id}
GET  /api/v1/whatsapp/{config_id}/media/{media_id}/download`}</pre>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default ApiKeys;
