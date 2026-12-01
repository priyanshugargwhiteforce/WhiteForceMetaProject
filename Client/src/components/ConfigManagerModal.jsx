import { useState } from 'react';
import {
  X,
  Plus,
  Settings,
  Key,
  Phone,
  Globe,
  FileText,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Save
} from 'lucide-react';
import axios from 'axios';

/**
 * Add or edit a Meta / WhatsApp connection.
 * Pass `editConfig` to edit: the token field is then optional (blank = keep the current token).
 * The server checks every new token with Meta before saving it.
 * Render it only while open ({open && <ConfigManagerModal .../>}) so the form starts fresh each time.
 */
const ConfigManagerModal = ({ isOpen, onClose, type = 'meta', onConfigChange, editConfig = null }) => {
  const isEdit = Boolean(editConfig);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showToken, setShowToken] = useState(false);

  // Form states
  const [name, setName] = useState(editConfig?.name || '');
  const [accessToken, setAccessToken] = useState('');
  const [phoneId, setPhoneId] = useState(editConfig?.phone_number_id ? String(editConfig.phone_number_id) : '');
  const [wabaId, setWabaId] = useState(editConfig?.waba_id ? String(editConfig.waba_id) : '');

  const token = localStorage.getItem('token');
  const apiBase = '/api';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSuccess(null);
    if (!name.trim() || (!isEdit && !accessToken.trim())) {
      setError('Please fill in all required fields.');
      return;
    }

    if (type === 'whatsapp' && (!phoneId.trim() || !wabaId.trim())) {
      setError('Phone Number ID and WABA ID are required for WhatsApp.');
      return;
    }

    setSaving(true);
    try {
      const base = type === 'meta' ? `${apiBase}/meta/configs` : `${apiBase}/whatsapp/configs`;
      const payload = type === 'meta'
        ? { name: name.trim(), accessToken: accessToken.trim() }
        : { name: name.trim(), phoneId: phoneId.trim(), wabaId: wabaId.trim(), accessToken: accessToken.trim() };

      const res = isEdit
        ? await axios.put(`${base}/${editConfig.id}`, payload, { headers: { Authorization: `Bearer ${token}` } })
        : await axios.post(base, payload, { headers: { Authorization: `Bearer ${token}` } });

      if (res.data.success) {
        setSuccess(res.data.message || (isEdit ? 'Configuration updated.' : 'Configuration added successfully.'));
        setAccessToken('');
        if (onConfigChange) onConfigChange();
        setTimeout(() => {
          onClose();
        }, 1500);
      }
    } catch (err) {
      setError(err.response?.data?.message || (isEdit ? 'Failed to update configuration.' : 'Failed to add configuration.'));
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const label = type === 'meta' ? 'Meta Ads' : 'WhatsApp';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-300 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
    >
      <div className="bg-slate-900 border border-white/10 rounded-[2.5rem] w-full max-w-2xl overflow-hidden shadow-2xl p-6 sm:p-8 relative max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-6 border-b border-white/5">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-blue-500/10 rounded-xl text-blue-400">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-white">
                {isEdit ? `Edit ${label} Connection` : `Add ${label} Connection`}
              </h3>
              <p className="text-xs text-slate-400">
                {isEdit ? 'Update the details or paste a new token if the old one expired' : 'Configure new API access credentials'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="p-2 hover:bg-white/5 rounded-xl transition-all text-slate-400 hover:text-white disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Container */}
        <div className="flex-1 overflow-y-auto py-6 space-y-8 pr-2">
          {/* Notifications */}
          {error && (
            <div className="flex items-center space-x-2 p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-xs font-semibold text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center space-x-2 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 bg-white/[0.01] border border-white/5 rounded-[2rem] p-6">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center">
              {isEdit ? <Save className="w-4 h-4 mr-1.5 text-blue-500" /> : <Plus className="w-4 h-4 mr-1.5 text-blue-500" />}
              {isEdit ? 'Edit Account Connection' : 'Add Custom Account Connection'}
            </h4>

            <div className="grid gap-4">
              {/* Account Label */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Account Name
                </label>
                <div className="relative">
                  <FileText className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Agency Main Account, Client X"
                    className="w-full bg-slate-950 border border-white/10 hover:border-white/20 focus:border-blue-500 focus:outline-none rounded-xl py-3 pl-12 pr-4 text-sm text-white transition-all"
                  />
                </div>
              </div>

              {/* WhatsApp Specific inputs */}
              {type === 'whatsapp' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                      Phone Number ID
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={phoneId}
                        onChange={(e) => setPhoneId(e.target.value)}
                        placeholder="15-digit number"
                        className="w-full bg-slate-950 border border-white/10 hover:border-white/20 focus:border-blue-500 focus:outline-none rounded-xl py-3 pl-12 pr-4 text-sm text-white transition-all"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                      WABA ID (Business Account)
                    </label>
                    <div className="relative">
                      <Globe className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={wabaId}
                        onChange={(e) => setWabaId(e.target.value)}
                        placeholder="15-digit ID"
                        className="w-full bg-slate-950 border border-white/10 hover:border-white/20 focus:border-blue-500 focus:outline-none rounded-xl py-3 pl-12 pr-4 text-sm text-white transition-all"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Access Token */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                  {isEdit ? 'New Access Token (optional)' : 'System User Access Token'}
                </label>
                <div className="relative">
                  <Key className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                    placeholder={isEdit ? 'Leave blank to keep the current token' : 'EAA...'}
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full bg-slate-950 border border-white/10 hover:border-white/20 focus:border-blue-500 focus:outline-none rounded-xl py-3 pl-12 pr-12 text-sm text-white transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-white rounded-lg"
                    title={showToken ? 'Hide token' : 'Show token'}
                  >
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
                  {isEdit
                    ? 'If the token expired, paste the new one here. It is checked with Meta before saving and stored encrypted. The old token is kept if this is left blank.'
                    : 'The token is checked with Meta before saving and stored encrypted. It is never shown again.'}
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="mt-4 w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold rounded-xl text-xs transition-all shadow-lg shadow-blue-600/10 flex items-center justify-center"
            >
              {saving ? (
                <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Verifying with Meta...</>
              ) : isEdit ? (
                <><Save className="w-4 h-4 mr-1" /> Save Changes</>
              ) : (
                <><Plus className="w-4 h-4 mr-1" /> Connect API Credentials</>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ConfigManagerModal;
