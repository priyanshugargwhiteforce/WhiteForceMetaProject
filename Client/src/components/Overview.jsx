import { useState, useEffect } from 'react';
import {
  CreditCard,
  Activity,
  Eye,
  TrendingUp,
  Globe,
  Camera,
  MessageCircle,
  ArrowUpRight,
  Users,
  CheckCircle,
  Clock,
  ListTodo,
  UserCheck,
  AlertCircle,
  Calendar,
  AlertTriangle,
  FileText
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Fonts + chrome polish, scoped to `.wf-overview` and shared across every role variant below
const OverviewFontStyles = () => (
  <>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
    <link
      href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600&display=swap"
      rel="stylesheet"
    />
    <style>{`
      @media screen {
        .wf-overview,
        .wf-overview button,
        .wf-overview input,
        .wf-overview select {
          font-family: 'Poppins', sans-serif;
        }
      }
      .wf-overview .wf-mono {
        font-family: 'JetBrains Mono', monospace;
      }
      @keyframes wfOverviewRise {
        from { opacity: 0; transform: translateY(8px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .wf-overview .wf-fade {
        animation: wfOverviewRise 0.45s cubic-bezier(0.22, 0.61, 0.36, 1) both;
      }
      @media (prefers-reduced-motion: reduce) {
        .wf-overview .wf-fade {
          animation: none;
        }
      }
    `}</style>
  </>
);

const Overview = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  if (user?.role === 'manager' || user?.role === 'head') {
    // Head uses the same dashboard with organisation-wide data (all Managers & Employees)
    return <ManagerOverview user={user} navigate={navigate} isHead={user?.role === 'head'} />;
  }

  if (user?.role === 'user') {
    return <EmployeeOverview user={user} navigate={navigate} />;
  }

  // Fallback to Admin Overview
  return <AdminOverview navigate={navigate} />;
};

/* ==========================================
   ADMIN OVERVIEW (Original Meta Ads Overview)
   ========================================== */
const AdminOverview = ({ navigate }) => {
  const [pages, setPages] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [configs, setConfigs] = useState([]);
  const [selectedConfigId, setSelectedConfigId] = useState(localStorage.getItem('selectedMetaConfigId') || '');

  // Fetch configs once on mount
  useEffect(() => {
    const fetchConfigs = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        const res = await fetch('/api/meta/configs', { headers });
        const data = await res.json();
        if (data.success && data.configs) {
          setConfigs(data.configs);
          if (data.configs.length > 0 && !data.configs.some((c) => String(c.id) === String(selectedConfigId))) {
            const firstId = String(data.configs[0].id);
            setSelectedConfigId(firstId);
            localStorage.setItem('selectedMetaConfigId', firstId);
          }
        }
      } catch (err) {
        console.error("Failed to load meta configurations:", err);
      }
    };
    fetchConfigs();
  }, []);

  // Fetch dashboard stats and pages whenever selectedConfigId changes
  useEffect(() => {
    const fetchAdminOverviewData = async () => {
      try {
        setLoading(true);
        setError(null);
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        if (selectedConfigId) headers['X-Meta-Config-Id'] = selectedConfigId;

        // Fetch pages and dashboard stats in parallel
        const [pagesRes, statsRes] = await Promise.all([
          fetch('/api/meta/fb-pages', { headers }),
          fetch('/api/users/dashboard/stats', { headers })
        ]);

        const pagesData = await pagesRes.json();
        const statsData = await statsRes.json();

        if (pagesData.success) {
          setPages(pagesData.data || []);
        } else {
          console.error("Failed to fetch Facebook Pages:", pagesData.message);
          setPages([]);
        }

        if (statsData.success) {
          setStats(statsData);
        } else {
          console.error("Failed to fetch dashboard stats:", statsData.message);
        }
      } catch (err) {
        console.error("Error fetching admin overview data:", err);
        setError("Error loading live dashboard metrics.");
      } finally {
        setLoading(false);
      }
    };

    fetchAdminOverviewData();
  }, [selectedConfigId]);

  const StatCard = ({ title, value, icon: Icon, color }) => {
    const gradientClass = {
      blue: 'from-blue-500 to-indigo-600',
      emerald: 'from-emerald-500 to-teal-600',
      amber: 'from-amber-500 to-orange-600',
      rose: 'from-rose-500 to-red-600',
      purple: 'from-purple-500 to-indigo-600'
    };

    return (
      <div className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-4 relative overflow-hidden group hover:border-slate-300 dark:hover:border-white/20 hover:shadow-md transition-all duration-300 flex items-center space-x-3.5 shadow-sm">
        <div className={`absolute -right-6 -top-6 w-20 h-20 opacity-[0.04] group-hover:scale-110 group-hover:opacity-[0.08] transition-all duration-500 bg-gradient-to-br ${gradientClass[color]} rounded-full blur-xl`}></div>

        <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${gradientClass[color]} flex items-center justify-center flex-shrink-0 shadow-md shadow-slate-200 dark:shadow-none`}>
          <Icon className="w-5 h-5 text-white" />
        </div>
        <div className="relative">
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest leading-none">{title}</p>
          <h3 className="wf-mono text-2xl font-semibold text-slate-900 dark:text-white mt-1.5 leading-none">
            {value}
          </h3>
        </div>
      </div>
    );
  };

  return (
    <div className="wf-overview p-8">
      <OverviewFontStyles />

      {/* Gradient hero */}
      <div className="wf-fade relative overflow-hidden rounded-2xl p-6 sm:p-7 mb-6 shadow-xl shadow-blue-500/20 dark:shadow-none dark:ring-1 dark:ring-white/10" style={{ animationDelay: '0ms' }}>
        <div className="absolute inset-0 bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600"></div>
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px)', backgroundSize: '16px 16px' }}></div>
        <div className="absolute -right-10 -top-16 w-64 h-64 rounded-full bg-white/15 blur-3xl"></div>
        <div className="absolute -left-10 -bottom-16 w-48 h-48 rounded-full bg-black/10 blur-3xl"></div>

        <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div className="flex flex-col items-start min-w-0">
            <h2 className="text-2xl sm:text-[26px] font-bold text-white tracking-tight mb-1.5">Platform Admin Overview</h2>
            <p className="text-white/70 text-xs sm:text-sm max-w-md">System-wide user & task statistics and live Facebook Pages intelligence.</p>
          </div>
          <div className="flex items-center space-x-3 shrink-0">
            {configs.length > 0 && (
              <div className="flex items-center space-x-2">
                <label htmlFor="metaConfigSelect" className="text-xs font-bold text-white/70">Meta Account:</label>
                <select
                  id="metaConfigSelect"
                  value={selectedConfigId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedConfigId(val);
                    localStorage.setItem('selectedMetaConfigId', val);
                  }}
                  className="bg-white/15 border border-white/20 rounded-xl px-3 py-1.5 text-xs font-bold text-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-white/30"
                >
                  {configs.map((config) => (
                    <option key={config.id} value={config.id} className="text-slate-900">
                      {config.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {/* <button
              onClick={() => navigate('/settings/meta')}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center group"
            >
              Manage Meta Configs
              <ArrowUpRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </button> */}
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-rose-500/10 border border-rose-500/20 text-rose-500 rounded-2xl flex items-center space-x-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-28 space-y-4">
          <div className="w-12 h-12 border-4 border-blue-500/25 border-t-blue-500 rounded-full animate-spin"></div>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest animate-pulse">
            Loading live dashboard metrics...
          </p>
        </div>
      ) : (
        <div className="fade-in space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <StatCard
              title="Total Users"
              value={stats?.totalUsers || 0}
              icon={Users}
              color="blue"
            />
            <StatCard
              title="Total Tasks"
              value={stats?.tasksStats?.total || 0}
              icon={ListTodo}
              color="purple"
            />
            <StatCard
              title="Pending Tasks"
              value={stats?.tasksStats?.pending || 0}
              icon={Clock}
              color="amber"
            />
            <StatCard
              title="In Progress Tasks"
              value={stats?.tasksStats?.in_progress || 0}
              icon={Activity}
              color="blue"
            />
            <StatCard
              title="Completed Tasks"
              value={stats?.tasksStats?.completed || 0}
              icon={CheckCircle}
              color="emerald"
            />
          </div>

          {/* Detailed Task Distribution Bar */}
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 dark:ring-1 dark:ring-blue-500/10 rounded-2xl p-5 shadow-sm">
            <div className="flex justify-between items-center mb-3.5">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">Task Status Distribution</h4>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Total Tasks: {stats?.tasksStats?.total || 0} | On Hold: {stats?.tasksStats?.on_hold || 0} | Cancelled: {stats?.tasksStats?.cancelled || 0}
              </span>
            </div>
            {stats?.tasksStats?.total > 0 ? (
              <div>
                <div className="w-full h-3 bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden flex">
                  <div
                    style={{ width: `${((stats?.tasksStats?.completed || 0) / stats.tasksStats.total) * 100}%` }}
                    className="bg-emerald-500 h-full"
                    title={`Completed: ${stats?.tasksStats?.completed}`}
                  ></div>
                  <div
                    style={{ width: `${((stats?.tasksStats?.in_progress || 0) / stats.tasksStats.total) * 100}%` }}
                    className="bg-blue-500 h-full"
                    title={`In Progress: ${stats?.tasksStats?.in_progress}`}
                  ></div>
                  <div
                    style={{ width: `${((stats?.tasksStats?.pending || 0) / stats.tasksStats.total) * 100}%` }}
                    className="bg-amber-500 h-full"
                    title={`Pending: ${stats?.tasksStats?.pending}`}
                  ></div>
                  <div
                    style={{ width: `${((stats?.tasksStats?.on_hold || 0) / stats.tasksStats.total) * 100}%` }}
                    className="bg-purple-500 h-full"
                    title={`On Hold: ${stats?.tasksStats?.on_hold}`}
                  ></div>
                  <div
                    style={{ width: `${((stats?.tasksStats?.cancelled || 0) / stats.tasksStats.total) * 100}%` }}
                    className="bg-rose-500 h-full"
                    title={`Cancelled: ${stats?.tasksStats?.cancelled}`}
                  ></div>
                </div>
                <div className="flex flex-wrap gap-2 mt-3 text-[11px]">
                  <span className="flex items-center px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold"><span className="w-2 h-2 rounded-full bg-emerald-500 mr-1.5"></span>Completed ({stats?.tasksStats?.completed || 0})</span>
                  <span className="flex items-center px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-400 font-semibold"><span className="w-2 h-2 rounded-full bg-blue-500 mr-1.5"></span>In Progress ({stats?.tasksStats?.in_progress || 0})</span>
                  <span className="flex items-center px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 font-semibold"><span className="w-2 h-2 rounded-full bg-amber-500 mr-1.5"></span>Pending ({stats?.tasksStats?.pending || 0})</span>
                  <span className="flex items-center px-2.5 py-1 rounded-full bg-purple-500/10 text-purple-700 dark:text-purple-400 font-semibold"><span className="w-2 h-2 rounded-full bg-purple-500 mr-1.5"></span>On Hold ({stats?.tasksStats?.on_hold || 0})</span>
                  <span className="flex items-center px-2.5 py-1 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-400 font-semibold"><span className="w-2 h-2 rounded-full bg-rose-500 mr-1.5"></span>Cancelled ({stats?.tasksStats?.cancelled || 0})</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">No tasks created in the system yet.</p>
            )}
          </div>

          {/* Facebook Pages grid */}
          <div className="space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
                <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/10 text-blue-500 mr-2.5">
                  <Globe className="w-4 h-4" />
                </span>
                Connected Facebook Pages
              </h3>
              <span className="px-2.5 py-0.5 text-[11px] font-bold bg-blue-500/10 text-blue-500 rounded-full">
                {pages.length} Connected
              </span>
            </div>

            {pages.length === 0 ? (
              <div className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-8 text-center flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center mb-3">
                  <Globe className="w-8 h-8 text-slate-300 dark:text-white/20" />
                </div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white mb-1.5">No Connected Facebook Pages Found</h4>
                <p className="text-slate-500 dark:text-slate-400 text-xs max-w-sm mb-4">
                  Verify that your current Meta account configuration is configured with access to pages under the Meta Settings.
                </p>
                <button
                  onClick={() => navigate('/settings/meta')}
                  className="px-4 py-2 bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white rounded-xl text-xs font-semibold transition-all shadow-md shadow-blue-500/20"
                >
                  Configure Meta Accounts
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {pages.map((page) => (
                  <div
                    key={page.id}
                    className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-4 relative overflow-hidden group hover:border-slate-300 dark:hover:border-white/20 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between"
                  >
                    <div>
                      {/* Top row: Profile & External Link */}
                      <div className="flex justify-between items-start mb-3 pb-3 border-b border-slate-100 dark:border-white/5">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          {page.picture?.data?.url ? (
                            <img
                              src={page.picture.data.url}
                              alt={page.name}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-white/10 flex-shrink-0 ring-2 ring-blue-500/10"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0 shadow-sm">
                              {page.name.charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-500 transition-colors leading-tight truncate max-w-[140px]" title={page.name}>
                              {page.name}
                            </h4>
                            <span className="inline-block mt-0.5 text-[9px] font-semibold pTagFont px-1.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded capitalize">
                              {page.category}
                            </span>
                          </div>
                        </div>
                        {page.link && (
                          <a
                            href={page.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-blue-500/10 rounded-lg transition-all flex-shrink-0"
                            title="Visit Facebook Page"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </a>
                        )}
                      </div>

                      {/* FB Stats Row */}
                      <div className="flex justify-between items-center my-2.5 px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Likes: <strong className="wf-mono text-slate-900 dark:text-white font-bold">{page.fan_count?.toLocaleString('en-IN') || 0}</strong></span>
                        <span>Followers: <strong className="wf-mono text-slate-900 dark:text-white font-bold">{page.followers_count?.toLocaleString('en-IN') || 0}</strong></span>
                      </div>

                      {/* Instagram Linked Section */}
                      {page.instagram_business_account?.id ? (
                        <div className="p-2.5 bg-gradient-to-tr from-purple-500/5 via-pink-500/5 to-orange-500/5 border border-pink-500/10 rounded-xl space-y-1.5 mt-2">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="font-semibold pTagFont text-pink-500 flex items-center">
                              <Camera className="w-3.5 h-3.5 mr-1" />
                              Instagram
                            </span>
                            {page.instagram_business_account.username && (
                              <a
                                href={`https://instagram.com/${page.instagram_business_account.username}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold pTagFont text-purple-600 dark:text-purple-400 hover:underline"
                              >
                                @{page.instagram_business_account.username}
                              </a>
                            )}
                          </div>

                          {/* Instagram Profile info if live detailed query succeeded */}
                          {page.instagram_business_account.username && (
                            <div className="space-y-1.5 pt-0.5">
                              <div className="flex items-center space-x-2">
                                {page.instagram_business_account.profile_picture_url ? (
                                  <img
                                    src={page.instagram_business_account.profile_picture_url}
                                    alt={page.instagram_business_account.username}
                                    className="w-6 h-6 rounded-full object-cover border border-pink-500/20 flex-shrink-0"
                                  />
                                ) : (
                                  <div className="w-6 h-6 rounded-full bg-pink-500/10 flex items-center justify-center text-pink-500 font-bold text-[8px] flex-shrink-0">
                                    IG
                                  </div>
                                )}
                                {page.instagram_business_account.biography && (
                                  <p className="text-[10px] text-slate-600 font-medium dark:text-slate-400 pTagFont line-clamp-1 truncate leading-tight">
                                    {page.instagram_business_account.biography}
                                  </p>
                                )}
                              </div>

                              {/* Insta stats */}
                              <div className="grid grid-cols-3 gap-1 text-center py-1 bg-white/50 dark:bg-black/20 rounded-lg text-[9px] border border-slate-100 dark:border-white/5 font-medium">
                                <div>
                                  <span className="block text-[8px] text-blue-600 pTagFont uppercase">Followers</span>
                                  <span className="text-[12px] font-bold text-slate-800 dark:text-slate-200">
                                    {page.instagram_business_account.followers_count?.toLocaleString('en-IN') || 0}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[8px] text-blue-600 pTagFont uppercase">Following</span>
                                  <span className="text-[12px] font-bold text-slate-800 dark:text-slate-200">
                                    {page.instagram_business_account.follows_count?.toLocaleString('en-IN') || 0}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[8px] text-blue-600 pTagFont uppercase">Posts</span>
                                  <span className="text-[12px] font-bold text-slate-800 dark:text-slate-200">
                                    {page.instagram_business_account.media_count?.toLocaleString('en-IN') || 0}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}

                          {!page.instagram_business_account.username && (
                            <div className="flex justify-between items-center text-[10px] text-slate-400">
                              <span>Linked ID:</span>
                              <span className="font-mono font-semibold">{page.instagram_business_account.id}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 italic mt-2.5 pl-0.5">
                          No connected Instagram account
                        </div>
                      )}
                    </div>

                    {/* Footer row */}
                    <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-[10px]">
                      <span className="wf-mono text-slate-600 pTagFont">ID: {page.id}</span>
                      <button
                        onClick={() => navigate('/ad-accounts')}
                        className="flex items-center pTagFont text-blue-500 hover:text-blue-400 font-semibold transition-all"
                      >
                        Campaigns
                        <ArrowUpRight className="w-3 h-3 ml-1" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ==========================================
   SHARED META PAGES & INSTAGRAM OVERVIEW SECTION
   ========================================== */
const MetaOverviewSection = ({ navigate }) => {
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [configs, setConfigs] = useState([]);
  const [selectedConfigId, setSelectedConfigId] = useState(localStorage.getItem('selectedMetaConfigId') || '');

  // Fetch configs once on mount
  useEffect(() => {
    const fetchConfigs = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        const res = await fetch('/api/meta/configs', { headers });
        const data = await res.json();
        if (data.success && data.configs) {
          setConfigs(data.configs);
          if (data.configs.length > 0 && !data.configs.some((c) => String(c.id) === String(selectedConfigId))) {
            const firstId = String(data.configs[0].id);
            setSelectedConfigId(firstId);
            localStorage.setItem('selectedMetaConfigId', firstId);
          }
        }
      } catch (err) {
        console.error("Failed to load meta configurations:", err);
      }
    };
    fetchConfigs();
  }, []);

  // Fetch Facebook Pages whenever selectedConfigId changes
  useEffect(() => {
    const fetchPagesData = async () => {
      try {
        setLoading(true);
        setError(null);
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        if (selectedConfigId) headers['X-Meta-Config-Id'] = selectedConfigId;

        const res = await fetch('/api/meta/fb-pages', { headers });
        const pagesData = await res.json();

        if (pagesData.success) {
          setPages(pagesData.data || []);
        } else {
          console.error("Failed to fetch Facebook Pages:", pagesData.message);
          setPages([]);
          setError(pagesData.message || "Failed to load connected pages.");
        }
      } catch (err) {
        console.error("Error fetching pages data:", err);
        setError("Error loading live page metrics.");
      } finally {
        setLoading(false);
      }
    };

    fetchPagesData();
  }, [selectedConfigId]);

  return (
    <div className="mt-8 space-y-6">
      {/* Header section with Meta Account Selector */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
        <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center">
          <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-500/10 text-blue-500 mr-2.5">
            <Globe className="w-4.5 h-4.5" />
          </span>
          Connected Facebook Pages & Instagram
        </h3>

        <div className="flex items-center space-x-3">
          {configs.length > 0 && (
            <div className="flex items-center space-x-2">
              <label htmlFor="metaOverviewConfigSelect" className="text-xs font-bold text-slate-500 dark:text-slate-400">Meta Account:</label>
              <select
                id="metaOverviewConfigSelect"
                value={selectedConfigId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedConfigId(val);
                  localStorage.setItem('selectedMetaConfigId', val);
                }}
                className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {configs.map((config) => (
                  <option key={config.id} value={config.id}>
                    {config.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <span className="px-2.5 py-0.5 text-[11px] font-bold bg-blue-500/10 text-blue-500 rounded-full">
            {pages.length} Connected
          </span>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 text-rose-500 rounded-2xl flex items-center space-x-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 space-y-3 bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-3xl">
          <div className="w-10 h-10 border-4 border-blue-500/25 border-t-blue-500 rounded-full animate-spin"></div>
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest animate-pulse">
            Loading live page metrics...
          </p>
        </div>
      ) : pages.length === 0 ? (
        <div className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-3xl p-8 text-center flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center mb-3">
            <Globe className="w-8 h-8 text-slate-300 dark:text-white/20" />
          </div>
          <h4 className="text-base font-bold text-slate-900 dark:text-white mb-1.5">No Connected Facebook Pages Found</h4>
          <p className="text-slate-500 dark:text-slate-400 text-xs max-w-sm">
            Verify that your Meta account configuration has active access tokens with permission scopes to manage pages.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {pages.map((page) => (
            <div
              key={page.id}
              className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-4 relative overflow-hidden group hover:border-slate-300 dark:hover:border-white/20 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                {/* Top row: Profile & External Link */}
                <div className="flex justify-between items-start mb-3 pb-3 border-b border-slate-100 dark:border-white/5">
                  <div className="flex items-center space-x-2.5 min-w-0">
                    {page.picture?.data?.url ? (
                      <img
                        src={page.picture.data.url}
                        alt={page.name}
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-white/10 flex-shrink-0 ring-2 ring-blue-500/10"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0 shadow-sm">
                        {page.name.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-500 transition-colors leading-tight truncate max-w-[140px]" title={page.name}>
                        {page.name}
                      </h4>
                      <span className="inline-block mt-0.5 text-[9px] font-extrabold px-1.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded capitalize">
                        {page.category}
                      </span>
                    </div>
                  </div>
                  {page.link && (
                    <a
                      href={page.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-blue-500/10 rounded-lg transition-all flex-shrink-0"
                      title="Visit Facebook Page"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                    </a>
                  )}
                </div>

                {/* FB Stats Row */}
                <div className="flex justify-between items-center my-2.5 px-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Likes: <strong className="wf-mono text-slate-900 dark:text-white font-bold">{page.fan_count?.toLocaleString('en-IN') || 0}</strong></span>
                  <span>Followers: <strong className="wf-mono text-slate-900 dark:text-white font-bold">{page.followers_count?.toLocaleString('en-IN') || 0}</strong></span>
                </div>

                {/* Instagram Linked Section */}
                {page.instagram_business_account?.id ? (
                  <div className="p-2.5 bg-gradient-to-tr from-purple-500/5 via-pink-500/5 to-orange-500/5 border border-pink-500/10 rounded-xl space-y-1.5 mt-2">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-bold text-pink-500 flex items-center">
                        <Camera className="w-3.5 h-3.5 mr-1" />
                        Instagram
                      </span>
                      {page.instagram_business_account.username && (
                        <a
                          href={`https://instagram.com/${page.instagram_business_account.username}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-purple-600 dark:text-purple-400 hover:underline"
                        >
                          @{page.instagram_business_account.username}
                        </a>
                      )}
                    </div>

                    {/* Instagram Profile info if live detailed query succeeded */}
                    {page.instagram_business_account.username && (
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex items-center space-x-2">
                          {page.instagram_business_account.profile_picture_url ? (
                            <img
                              src={page.instagram_business_account.profile_picture_url}
                              alt={page.instagram_business_account.username}
                              className="w-6 h-6 rounded-full object-cover border border-pink-500/20 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-pink-500/10 flex items-center justify-center text-pink-500 font-bold text-[8px] flex-shrink-0">
                              IG
                            </div>
                          )}
                          {page.instagram_business_account.biography && (
                            <p className="text-[9px] text-slate-500 dark:text-slate-400 italic line-clamp-1 truncate leading-tight">
                              {page.instagram_business_account.biography}
                            </p>
                          )}
                        </div>

                        {/* Insta stats */}
                        <div className="grid grid-cols-3 gap-1 text-center py-1 bg-white/50 dark:bg-black/20 rounded-lg text-[9px] border border-slate-100 dark:border-white/5 font-medium">
                          <div>
                            <span className="block text-[7.5px] text-slate-400 uppercase">Followers</span>
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {page.instagram_business_account.followers_count?.toLocaleString('en-IN') || 0}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[7.5px] text-slate-400 uppercase">Following</span>
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {page.instagram_business_account.follows_count?.toLocaleString('en-IN') || 0}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[7.5px] text-slate-400 uppercase">Posts</span>
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {page.instagram_business_account.media_count?.toLocaleString('en-IN') || 0}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {!page.instagram_business_account.username && (
                      <div className="flex justify-between items-center text-[10px] text-slate-400">
                        <span>Linked ID:</span>
                        <span className="font-mono font-semibold">{page.instagram_business_account.id}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 italic mt-2.5 pl-0.5">
                    No connected Instagram account
                  </div>
                )}
              </div>

              {/* Footer row */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-[10px]">
                <span className="wf-mono text-slate-400">ID: {page.id}</span>
                <button
                  onClick={() => navigate('/ad-accounts')}
                  className="flex items-center text-blue-500 hover:text-blue-400 font-bold transition-all"
                >
                  Campaigns
                  <ArrowUpRight className="w-3 h-3 ml-1" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ==========================================
   MANAGER OVERVIEW
   ========================================== */
const ManagerOverview = ({ user, navigate, isHead = false }) => {
  const [stats, setStats] = useState(null);
  const [team, setTeam] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchManagerData = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };

        // Head has no User Management access: its member list comes with the dashboard stats
        const [statsRes, teamRes, tasksRes] = await Promise.all([
          fetch('/api/users/dashboard/stats', { headers }),
          isHead ? Promise.resolve(null) : fetch('/api/users', { headers }),
          fetch('/api/tasks?my_tasks=true', { headers })
        ]);

        const statsData = await statsRes.json();
        const teamData = teamRes ? await teamRes.json() : { success: true, users: statsData.members || [] };
        const tasksData = await tasksRes.json();

        if (statsData.success) setStats(statsData);
        if (teamData.success) setTeam(teamData.users || []);
        if (tasksData.success) setTasks(tasksData.tasks || []);
      } catch (error) {
        console.error("Error fetching manager overview details:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchManagerData();
  }, [isHead]);

  // Filter out manager themselves from the team view list
  const employees = team.filter(member => member.id !== user.id);

  const StatCard = ({ title, value, subtitle, icon: Icon, color }) => {
    const colorMap = {
      blue: 'from-blue-500 to-indigo-600 text-blue-500 bg-blue-500/10 dark:bg-blue-500/5',
      emerald: 'from-emerald-500 to-teal-600 text-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/5',
      amber: 'from-amber-500 to-orange-600 text-amber-500 bg-amber-500/10 dark:bg-amber-500/5',
      purple: 'from-purple-500 to-pink-600 text-purple-500 bg-purple-500/10 dark:bg-purple-500/5'
    };

    return (
      <div className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-4 relative overflow-hidden group hover:border-slate-300 dark:hover:border-white/20 hover:shadow-md transition-all duration-300 flex items-center space-x-3.5 shadow-sm">
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${colorMap[color]}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest leading-none">{title}</p>
          <h3 className="wf-mono text-2xl font-semibold text-slate-900 dark:text-white mt-1.5 leading-none">{value}</h3>
          {subtitle && <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 mt-1 leading-tight">{subtitle}</p>}
        </div>
      </div>
    );
  };

  const getPriorityBadge = (prio) => {
    const p = String(prio).toLowerCase();
    if (p === 'critical') return 'bg-rose-500/10 text-rose-500 border border-rose-500/20';
    if (p === 'high') return 'bg-orange-500/10 text-orange-500 border border-orange-500/20';
    if (p === 'medium') return 'bg-blue-500/10 text-blue-500 border border-blue-500/20';
    return 'bg-slate-500/10 text-slate-400 border border-slate-500/10';
  };

  const getStatusBadge = (status) => {
    const s = String(status).toLowerCase();
    if (s === 'completed') return 'bg-emerald-500/10 text-emerald-500';
    if (s === 'in_progress') return 'bg-blue-500/10 text-blue-500';
    if (s === 'on_hold') return 'bg-amber-500/10 text-amber-500';
    if (s === 'cancelled') return 'bg-red-500/10 text-red-500';
    return 'bg-slate-500/10 text-slate-400';
  };

  return (
    <div className="wf-overview p-6">
      <OverviewFontStyles />

      {/* Gradient hero */}
      <div className="wf-fade relative overflow-hidden rounded-2xl p-6 mb-5 shadow-xl shadow-blue-500/20 dark:shadow-none dark:ring-1 dark:ring-white/10" style={{ animationDelay: '0ms' }}>
        <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-indigo-700"></div>
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px)', backgroundSize: '16px 16px' }}></div>
        <div className="absolute -right-10 -top-16 w-56 h-56 rounded-full bg-white/15 blur-3xl"></div>
        <div className="relative flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-2xl font-bold text-white tracking-tight mb-1.5">{isHead ? 'Organisation & Progress Overview' : 'Team & Progress Overview'}</h2>
            <p className="text-white/70 text-xs max-w-md">{isHead ? 'Summary of all Managers and Employees, their statuses, and work checklists.' : 'Dashboard summary of your team size, employee statuses, and work checklists.'}</p>
          </div>
          <button
            onClick={() => navigate('/tasks')}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-blue-600 rounded-xl text-xs font-bold shadow-lg shadow-black/10 transition-all hover:scale-105 flex items-center group shrink-0"
          >
            Manage All Tasks
            <ArrowUpRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-4 h-24 animate-pulse"></div>
          ))}
        </div>
      ) : (
        <div className="fade-in space-y-6">
          {/* Stats Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard
              title={isHead ? 'Organisation Size' : 'Team Size'}
              value={stats?.teamStats?.total || 0}
              subtitle={`Active: ${stats?.teamStats?.active || 0} | On Hold: ${stats?.teamStats?.hold || 0}`}
              icon={Users}
              color="blue"
            />
            <StatCard
              title={isHead ? 'All Tasks Summary' : 'Team Tasks Summary'}
              value={stats?.teamTasksStats?.total || 0}
              subtitle={`Pending: ${stats?.teamTasksStats?.pending || 0} | In Progress: ${stats?.teamTasksStats?.in_progress || 0} | Done: ${stats?.teamTasksStats?.completed || 0}`}
              icon={Activity}
              color="purple"
            />
            <StatCard
              title="My Personal Tasks"
              value={stats?.myTasksStats?.total || 0}
              subtitle={`Pending: ${(stats?.myTasksStats?.pending || 0) + (stats?.myTasksStats?.in_progress || 0)} | Completed: ${stats?.myTasksStats?.completed || 0}`}
              icon={ListTodo}
              color="emerald"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Team Directory (60% width) */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 dark:ring-1 dark:ring-blue-500/10 rounded-2xl p-5 shadow-sm">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
                  <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-500/10 text-blue-500 mr-2.5">
                    <UserCheck className="w-4.5 h-4.5" />
                  </span>
                  {isHead ? 'Managers & Employees' : 'My Team Members'}
                </h3>
                <span className="text-[10px] font-bold px-2.5 py-1 bg-blue-500/10 text-blue-500 rounded-full">
                  {employees.length} members
                </span>
              </div>

              {employees.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-slate-500 dark:text-slate-400">
                  <Users className="w-12 h-12 mb-3 opacity-30" />
                  <p className="text-sm font-semibold">{isHead ? 'No Managers or Employees found.' : 'No team members registered under you.'}</p>
                  {!isHead && (
                    <button onClick={() => navigate('/users')} className="mt-3 text-xs text-blue-500 hover:underline">Register an Employee</button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-white/5 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        <th className="pb-4">Member Info</th>
                        <th className="pb-4">System Role</th>
                        <th className="pb-4">Status</th>
                        <th className="pb-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {employees.map((member) => (
                        <tr key={member.id} className="group hover:bg-slate-50/50 dark:hover:bg-white/[0.01]">
                          <td className="py-4">
                            <div className="flex items-center space-x-3">
                              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500/10 to-purple-500/10 border border-indigo-500/10 flex items-center justify-center text-xs font-bold text-indigo-400">
                                {member.username.substring(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <h4 className="font-bold text-sm text-slate-900 dark:text-white leading-tight">{member.username}</h4>
                                <p className="text-[10.5px] font-semibold text-slate-500">{member.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 text-xs font-semibold text-slate-500 dark:text-slate-400 capitalize">
                            {member.role === 'user' ? 'Employee' : member.role}
                          </td>
                          <td className="py-4">
                            <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                              member.status === 'active' ? 'bg-emerald-500/10 text-emerald-500' :
                              member.status === 'hold' ? 'bg-amber-500/10 text-amber-500' :
                              'bg-rose-500/10 text-rose-500'
                            }`}>
                              {member.status}
                            </span>
                          </td>
                          <td className="py-4 text-right">
                            {isHead ? (
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {member.manager_name ? `Under: ${member.manager_name}` : '—'}
                              </span>
                            ) : (
                              <button
                                onClick={() => navigate('/users')}
                                className="px-3 py-1.5 text-xs font-bold text-blue-500 hover:bg-blue-500/10 rounded-lg transition-all"
                              >
                                Edit Profile
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Manager's own tasks (40% width) */}
            <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 dark:ring-1 dark:ring-emerald-500/10 rounded-2xl p-5 shadow-sm">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
                  <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-500 mr-2.5">
                    <ListTodo className="w-4.5 h-4.5" />
                  </span>
                  My Assigned Tasks
                </h3>
              </div>

              {tasks.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-500 dark:text-slate-400">
                  <CheckCircle className="w-12 h-12 mb-3 text-emerald-500/30" />
                  <p className="text-sm font-semibold">You have no tasks assigned directly to you.</p>
                  <p className="text-xs text-slate-500 mt-1">Excellent job keeping a clear plate!</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
                  {tasks.slice(0, 10).map((task) => (
                    <div
                      key={task.id}
                      className="p-3 bg-slate-50 dark:bg-white/[0.01] border border-slate-100 dark:border-white/5 rounded-xl space-y-2 group hover:border-slate-200 dark:hover:border-white/10 hover:shadow-sm transition-all cursor-pointer"
                      onClick={() => navigate('/tasks')}
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-500 transition-colors leading-tight mb-1">
                            {task.title}
                          </h4>
                          <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${getPriorityBadge(task.priority)}`}>
                            {task.priority}
                          </span>
                        </div>
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-md capitalize ${getStatusBadge(task.status)}`}>
                          {task.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="flex justify-between items-center pt-1 border-t border-slate-200/50 dark:border-white/5 text-[10px] text-slate-500 font-semibold">
                        <div className="flex items-center">
                          <Calendar className="w-3.5 h-3.5 mr-1" />
                          {task.due_date ? new Date(task.due_date).toLocaleDateString('en-IN') : 'No due date'}
                        </div>
                        <div>
                          By: {task.assigner_name || 'System'}
                        </div>
                      </div>
                    </div>
                  ))}
                  {tasks.length > 10 && (
                    <button
                      onClick={() => navigate('/tasks')}
                      className="w-full text-center py-2.5 text-xs text-blue-500 hover:text-blue-400 font-bold"
                    >
                      View all {tasks.length} tasks
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Connected Facebook Pages & Instagram accounts for Manager with meta_access */}
          {Boolean(user?.meta_access) && (
            <MetaOverviewSection navigate={navigate} />
          )}
        </div>
      )}
    </div>
  );
};

/* ==========================================
   STANDARD EMPLOYEE OVERVIEW
   ========================================== */
const EmployeeOverview = ({ user, navigate }) => {
  const [stats, setStats] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEmployeeData = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };

        const [statsRes, tasksRes] = await Promise.all([
          fetch('/api/users/dashboard/stats', { headers }),
          fetch('/api/tasks?my_tasks=true', { headers })
        ]);

        const statsData = await statsRes.json();
        const tasksData = await tasksRes.json();

        if (statsData.success) setStats(statsData);
        if (tasksData.success) setTasks(tasksData.tasks || []);
      } catch (error) {
        console.error("Error fetching employee dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchEmployeeData();
  }, []);

  const StatCard = ({ title, value, icon: Icon, color }) => {
    const colorMap = {
      blue: 'from-blue-500 to-indigo-600 text-blue-500 bg-blue-500/10 dark:bg-blue-500/5',
      emerald: 'from-emerald-500 to-teal-600 text-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/5',
      amber: 'from-amber-500 to-orange-600 text-amber-500 bg-amber-500/10 dark:bg-amber-500/5',
      rose: 'from-rose-500 to-red-600 text-rose-500 bg-rose-500/10 dark:bg-rose-500/5'
    };

    return (
      <div className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-4 relative overflow-hidden group hover:border-slate-300 dark:hover:border-white/20 hover:shadow-md transition-all duration-300 flex items-center space-x-3.5 shadow-sm">
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${colorMap[color]}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest leading-none">{title}</p>
          <h3 className="wf-mono text-2xl font-semibold text-slate-900 dark:text-white mt-1.5 leading-none">{value}</h3>
        </div>
      </div>
    );
  };

  const getPriorityBadge = (prio) => {
    const p = String(prio).toLowerCase();
    if (p === 'critical') return 'bg-rose-500/10 text-rose-500 border border-rose-500/20';
    if (p === 'high') return 'bg-orange-500/10 text-orange-500 border border-orange-500/20';
    if (p === 'medium') return 'bg-blue-500/10 text-blue-500 border border-blue-500/20';
    return 'bg-slate-500/10 text-slate-400 border border-slate-500/10';
  };

  const getStatusBadge = (status) => {
    const s = String(status).toLowerCase();
    if (s === 'completed') return 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20';
    if (s === 'in_progress') return 'bg-blue-500/10 text-blue-500 border border-blue-500/20';
    if (s === 'on_hold') return 'bg-amber-500/10 text-amber-500 border border-amber-500/20';
    if (s === 'cancelled') return 'bg-red-500/10 text-red-500 border border-red-500/20';
    return 'bg-slate-500/10 text-slate-400 border border-slate-500/20';
  };

  const pendingCount = (stats?.myTasksStats?.pending || 0) + (stats?.myTasksStats?.in_progress || 0);

  return (
    <div className="wf-overview p-6">
      <OverviewFontStyles />

      {/* Gradient hero */}
      <div className="wf-fade relative overflow-hidden rounded-2xl p-6 mb-5 shadow-xl shadow-emerald-500/20 dark:shadow-none dark:ring-1 dark:ring-white/10" style={{ animationDelay: '0ms' }}>
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-600 to-teal-700"></div>
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px)', backgroundSize: '16px 16px' }}></div>
        <div className="absolute -right-10 -top-16 w-56 h-56 rounded-full bg-white/15 blur-3xl"></div>
        <div className="relative flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-2xl font-bold text-white tracking-tight mb-1.5">My Task Board</h2>
            <p className="text-white/70 text-xs max-w-md">Personal workspace. Track and update status of your assigned projects.</p>
          </div>
          <button
            onClick={() => navigate('/tasks')}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-emerald-600 rounded-xl text-xs font-bold shadow-lg shadow-black/10 transition-all hover:scale-105 flex items-center group shrink-0"
          >
            View Full Task Table
            <ArrowUpRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-2xl p-4 h-24 animate-pulse"></div>
          ))}
        </div>
      ) : (
        <div className="fade-in space-y-6">
          {/* Stats Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <StatCard
              title="Total Assigned"
              value={stats?.myTasksStats?.total || 0}
              icon={ListTodo}
              color="blue"
            />
            <StatCard
              title="Pending / In Progress"
              value={pendingCount}
              icon={Clock}
              color="amber"
            />
            <StatCard
              title="Completed tasks"
              value={stats?.myTasksStats?.completed || 0}
              icon={CheckCircle}
              color="emerald"
            />
            <StatCard
              title="On Hold / Cancelled"
              value={(stats?.myTasksStats?.on_hold || 0) + (stats?.myTasksStats?.cancelled || 0)}
              icon={AlertCircle}
              color="rose"
            />
          </div>

          {/* Detailed Task List */}
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 dark:ring-1 dark:ring-emerald-500/10 rounded-2xl p-5 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-4 flex items-center">
              <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/10 text-blue-500 mr-2.5">
                <Activity className="w-4 h-4" />
              </span>
              Active Checklists
            </h3>

            {tasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-500 dark:text-slate-400">
                <CheckCircle className="w-16 h-16 mb-4 text-emerald-500/25" />
                <p className="text-base font-bold">You are all caught up!</p>
                <p className="text-xs text-slate-500 mt-1">No tasks are currently assigned to your account.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    className="p-3.5 bg-slate-50 dark:bg-white/[0.01] border border-slate-100 dark:border-white/5 rounded-xl hover:border-slate-200 dark:hover:border-white/10 hover:shadow-sm transition-all flex flex-col md:flex-row justify-between items-start md:items-center gap-3 cursor-pointer"
                    onClick={() => navigate('/tasks')}
                  >
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center space-x-2.5 flex-wrap gap-y-1">
                        <h4 className="font-bold text-base text-slate-900 dark:text-white leading-snug">
                          {task.title}
                        </h4>
                        <span className={`text-[9.5px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${getPriorityBadge(task.priority)}`}>
                          {task.priority}
                        </span>
                        <span className={`text-[9.5px] font-extrabold px-2.5 py-0.5 rounded-md capitalize tracking-wider ${getStatusBadge(task.status)}`}>
                          {task.status.replace('_', ' ')}
                        </span>
                      </div>
                      {task.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl line-clamp-2 leading-relaxed">
                          {task.description}
                        </p>
                      )}
                      <div className="flex items-center text-[11px] text-slate-500 font-semibold space-x-4 pt-1">
                        <span className="flex items-center">
                          <Calendar className="w-4 h-4 mr-1 text-slate-500" />
                          Due: {task.due_date ? new Date(task.due_date).toLocaleDateString('en-IN') : 'No due date'}
                        </span>
                        <span>Assigner: {task.assigner_name}</span>
                        {task.ad_platform && task.ad_platform !== 'general' && (
                          <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[9px] uppercase font-bold">
                            Platform: {task.ad_platform}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end w-full md:w-auto">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate('/tasks');
                        }}
                        className="px-3 py-1.5 bg-slate-200/50 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-white rounded-lg text-[11px] font-bold transition-all flex items-center shadow-sm"
                      >
                        Update Remarks
                        <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Connected Facebook Pages & Instagram accounts for Employee with meta_access */}
          {Boolean(user?.meta_access) && (
            <MetaOverviewSection navigate={navigate} />
          )}
        </div>
      )}
    </div>
  );
};

export default Overview;