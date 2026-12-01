import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import axios from 'axios';
import {
  Plus,
  Database,
  Key,
  AlertCircle,
  Clock
} from 'lucide-react';
import ConfigManagerModal from './ConfigManagerModal';
import { StatusBadge, ConfigCardActions, TokenDate } from './ConfigCardControls';

const MetaSettings = () => {
  const { token } = useAuth();
  const [configs, setConfigs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editConfig, setEditConfig] = useState(null);

  const openAdd = () => { setEditConfig(null); setIsModalOpen(true); };
  const openEdit = (config) => { setEditConfig(config); setIsModalOpen(true); };
  const closeModal = () => { setIsModalOpen(false); setEditConfig(null); };
  const notifyChanged = () => {
    fetchConfigs();
    window.dispatchEvent(new CustomEvent('config-changed', { detail: { type: 'meta' } }));
  };

  const fetchConfigs = async () => {
    setLoading(true);
    setError(null);
    try {
      // all=1: Settings also lists deactivated accounts
      const response = await axios.get('/api/meta/configs?all=1', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setConfigs(response.data.configs || []);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Failed to fetch Meta configurations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfigs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this configuration? This will clear its local cache.')) return;
    try {
      await axios.delete(`/api/meta/configs/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchConfigs();
      // Notify other pages
      window.dispatchEvent(new CustomEvent('config-changed', { detail: { type: 'meta' } }));
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete configuration.');
    }
  };

  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between sm:items-center bg-[var(--bg-secondary)] p-6 rounded-3xl border border-[var(--border-color)] shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Database className="w-6 h-6 text-blue-500" />
            Meta Accounts Configuration
          </h1>
          <p className="text-[var(--text-secondary)] mt-1 text-xs">Configure and manage Facebook Ad credentials for multi-account tracking.</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center justify-center gap-1.5 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-all shadow-lg shadow-blue-500/20"
        >
          <Plus className="w-4.5 h-4.5" />
          <span>Add Meta Account</span>
        </button>
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/50 text-red-600 dark:text-red-500 p-4 rounded-xl flex items-center gap-2 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Configurations List */}
      <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-3xl overflow-hidden shadow-sm p-6">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-4">Connected Meta Connections</h2>
        {loading ? (
          <div className="py-12 flex justify-center">
            <div className="animate-spin w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full"></div>
          </div>
        ) : configs.length === 0 ? (
          <div className="py-12 text-center text-sm text-[var(--text-secondary)] border border-dashed border-[var(--border-color)] rounded-2xl p-8">
            <Database className="w-12 h-12 text-slate-300 dark:text-white/10 mx-auto mb-3" />
            <h4 className="font-bold text-[var(--text-primary)] mb-1">No Custom Accounts</h4>
            <p className="text-xs max-w-sm mx-auto leading-relaxed">
              No custom Meta API account connections found. The system is currently running on the default server environment token.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {configs.map((config) => (
              <div
                key={config.id}
                className={`flex flex-wrap items-center justify-between gap-3 p-5 bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-color)] rounded-2xl transition-all ${config.is_active ? '' : 'opacity-70'}`}
              >
                <div className="flex items-center space-x-4 min-w-0">
                  <div className={`w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center font-bold text-base shadow-sm border ${config.is_active ? 'bg-blue-500/10 text-blue-500 border-blue-500/10' : 'bg-slate-500/10 text-slate-400 border-slate-500/10'}`}>
                    {config.name.substring(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-[var(--text-primary)] truncate">{config.name}</h4>
                      <StatusBadge active={config.is_active} />
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <Key className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]" />
                      <span className="text-[10px] font-mono text-[var(--text-secondary)]">{config.is_active ? 'Token in use' : 'Token not in use'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <Clock className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]" />
                      <span className="text-[10px] text-[var(--text-secondary)]">Token updated: <TokenDate value={config.token_updated_at} /></span>
                    </div>
                  </div>
                </div>
                <ConfigCardActions
                  type="meta"
                  config={config}
                  token={token}
                  onEdit={openEdit}
                  onDelete={handleDelete}
                  onChanged={notifyChanged}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Account credentials manager modal */}
      {isModalOpen && (
        <ConfigManagerModal
          isOpen={isModalOpen}
          onClose={closeModal}
          type="meta"
          editConfig={editConfig}
          onConfigChange={notifyChanged}
        />
      )}
    </div>
  );
};

export default MetaSettings;
