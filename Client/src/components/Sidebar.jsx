import { useState, useEffect, createContext, useContext } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import axios from 'axios';
import {
  LayoutDashboard,
  Users,
  User,
  ChartBar,
  Settings,
  LogOut,
  Globe,
  ChevronRight,
  ChevronDown,
  BarChart3,
  Target,
  Activity,
  MessageCircle,
  PieChart,
  FileText,
  NotebookPen,
  KeyRound,
  Send,
  TrendingUp,
  Briefcase,
  Calendar,
  ClipboardList,
  MessageSquare,
  PhoneCall,
  FolderOpen,
  Tv,
  Video,
  Play,
  Film,
  ShieldCheck,
  X,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import logo from "../assets/white-forcelogo.png";

const MetaIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M16.5 6a5.5 5.5 0 0 0-4.66 2.6l-.34.5-.34-.5A5.5 5.5 0 1 0 7.5 18c2.16 0 3.84-1.25 4.66-2.6l.34-.5.34.5c.82 1.35 2.5 2.6 4.66 2.6a5.5 5.5 0 1 0 0-11z" />
  </svg>
);

const GoogleIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M20.8 14.25a8.7 8.7 0 1 1-.8-5.35l-3.3 2.65" />
    <path d="M12 12h9" />
  </svg>
);

const LinkedInIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="2" y="2" width="20" height="20" rx="4" />
    <line x1="8" y1="11" x2="8" y2="17" />
    <line x1="8" y1="7" x2="8" y2="7.01" />
    <path d="M12 11v6" />
    <path d="M12 11a3 3 0 0 1 6 0v6" />
  </svg>
);

const WhatsAppIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    <path d="M9 10c.5 1.5 1.5 2.5 3 3" />
  </svg>
);

// Lets collapsed NavItem / NavDropdown read the sidebar's collapse state and
// pin it open on demand, without threading a prop through every call site.
const SidebarUIContext = createContext({ collapsed: true, expand: () => {} });

const Sidebar = ({ isOpen, onClose }) => {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const baseNavigate = useNavigate();
  const navigate = (path) => {
    baseNavigate(path);
    if (onClose) onClose();
  };
  const location = useLocation();

  const metaPaths = ['/ad-accounts', '/ad-analyzer', '/single-ad-analyzer', '/insights', '/all-leads', '/ad-owners', '/meta-posting', '/page-tracker'];
  const googlePaths = ['/google-accounts', '/google-dashboard', '/google-campaigns', '/google-performance', '/google-insights', '/google-leads', '/youtube-channel-dashboard', '/youtube-ads', '/youtube-shorts'];
  const waPaths = ['/whatsapp-manager', '/wa-channels', '/wa-templates', '/wa-templates/new', '/send-message', '/wa-analytics', '/wa-contacts', '/wa-campaigns', '/wa-schedules', '/wa-chats', '/wa-calls', '/wa-external'];
  const settingsPaths = ['/users', '/settings/meta', '/settings/whatsapp', '/settings/api-keys'];
  const linkedInPaths = [
    '/linkedin-manager', '/linkedin-campaigns', '/linkedin-analytics', '/linkedin-leads',
    '/linkedin-management', '/linkedin-management/campaign/new', '/linkedin-assets',
    '/linkedin-creatives/new', '/linkedin-creatives', '/linkedin-ads', '/linkedin-ads/new'
  ];

  const [openDropdown, setOpenDropdown] = useState(null);
  const [openYoutube, setOpenYoutube] = useState(location.pathname.startsWith('/youtube-'));

  const [pendingCount, setPendingCount] = useState(0);
  const [isApiConnected, setIsApiConnected] = useState(true);

  // Sidebar minimize/expand — starts minimized by default, stays how she pins it across reloads.
  // isPinned = a deliberate, persisted "keep it open" choice (click). It's the only thing that
  // changes the space the sidebar reserves in the layout, so it's the only thing that can move the body.
  // isHovering = a transient "peek" while the mouse is over the rail — purely visual, never persisted,
  // never changes the reserved layout width.
  const [isPinned, setIsPinned] = useState(() => {
    try {
      return localStorage.getItem('wf_sidebar_pinned') === '1';
    } catch {
      return false;
    }
  });
  const [isHovering, setIsHovering] = useState(false);
  const isExpanded = isPinned || isHovering;

  useEffect(() => {
    try {
      localStorage.setItem('wf_sidebar_pinned', isPinned ? '1' : '0');
    } catch {
      // ignore storage errors (private mode, quota, etc.)
    }
  }, [isPinned]);

  useEffect(() => {
    const checkApiStatus = async () => {
      try {
        const res = await axios.get('/health', { timeout: 3000 });
        if (res.status === 200) {
          setIsApiConnected(true);
        } else {
          setIsApiConnected(false);
        }
      } catch (err) {
        setIsApiConnected(false);
      }
    };
    checkApiStatus();
    const interval = setInterval(checkApiStatus, 30000);
    return () => clearInterval(interval);
  }, []);

  const fetchPendingCount = async () => {
    if (!user) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get('/api/tasks/pending-count', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setPendingCount(res.data.count || 0);
      }
    } catch (err) {
      console.error('Error fetching pending tasks count:', err);
    }
  };

  useEffect(() => {
    const path = location.pathname;
    if (metaPaths.includes(path)) setOpenDropdown('meta');
    else if (googlePaths.includes(path) || path.startsWith('/youtube-')) {
      setOpenDropdown('google');
      if (path.startsWith('/youtube-')) {
        setOpenYoutube(true);
      }
    }
    else if (waPaths.includes(path)) setOpenDropdown('whatsapp');
    else if (linkedInPaths.includes(path) || path.startsWith('/linkedin-')) setOpenDropdown('linkedin');
    else if (settingsPaths.includes(path)) setOpenDropdown('settings');
    else setOpenDropdown(null);
  }, [location.pathname]);

  useEffect(() => {
    fetchPendingCount();
  }, [location.pathname, user]);

  const isActive = (path) => location.pathname === path;

  return (
    <>
      {/* Mobile Sidebar Backdrop Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm md:hidden transition-opacity duration-300"
          onClick={onClose}
        />
      )}

      {/*
        Outer box: this is the ONLY element whose width the surrounding layout sees — it stays at the
        pinned width always, so a hover-peek never reflows the page body. The actual visible panel is
        an absolutely-positioned child that's free to grow wider and float over the page on hover.
      */}
      <aside
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
        className={`
          shrink-0 ${isPinned ? 'w-72' : 'w-20'} fixed inset-y-0 left-0 z-[70] md:sticky md:top-0 h-screen transition-all duration-300
          ${isOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0
        `}
      >
        <div
          className={`
            wf-sidebar wf-anim absolute inset-y-0 left-0 ${(isExpanded || isOpen) ? 'w-72' : 'w-20'} border-r border-slate-200 dark:border-white/5
            bg-[var(--bg-sidebar)] backdrop-blur-3xl flex flex-col h-screen transition-all duration-300
            ${!isPinned && isHovering ? 'shadow-2xl shadow-black/15 dark:shadow-black/50' : ''}
          `}
        >
        {/* Fonts + chrome polish, scoped to this sidebar only */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <style>{`
          @media screen {
            .wf-sidebar,
            .wf-sidebar button,
            .wf-sidebar input {
              font-family: 'Poppins', sans-serif;
            }
          }
          /* Scrollable nav, scrollbar fully hidden in every browser — stays scrollable, just invisible */
          .wf-sidebar nav {
            scrollbar-width: none;
            -ms-overflow-style: none;
          }
          .wf-sidebar nav::-webkit-scrollbar {
            width: 0;
            height: 0;
            display: none;
          }
          @keyframes wfSidebarIn {
            from { opacity: 0; transform: translateX(-10px); }
            to { opacity: 1; transform: translateX(0); }
          }
          .wf-sidebar.wf-anim {
            animation: wfSidebarIn 0.45s cubic-bezier(0.22, 0.61, 0.36, 1) both;
          }
          @media (prefers-reduced-motion: reduce) {
            .wf-sidebar.wf-anim {
              animation: none;
            }
          }
        `}</style>

        {/* Pin open / unpin toggle — desktop only. Reflects the PINNED state, not the hover peek. */}
        <button
          onClick={() => setIsPinned(prev => !prev)}
          className="hidden md:flex absolute -right-3.5 top-9 z-10 w-7 h-7 items-center justify-center rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 shadow-md text-[rgb(44_50_80)] dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-300 dark:hover:border-blue-500/40 transition-all"
          title={isPinned ? 'Unpin sidebar' : 'Pin sidebar open'}
        >
          {isPinned ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
        </button>

        {/* Close Button on Mobile Sidebar */}
        <div className="flex md:hidden justify-end p-4 absolute right-2 top-2 z-50">
          <button
            onClick={onClose}
            className="p-2 bg-slate-100/50 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 rounded-xl text-[rgb(44_50_80)] transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`transition-all duration-300 ${(isExpanded || isOpen) ? 'pt-7 px-5' : 'p-5'}`}>
          <div className={`flex items-center mb-2 ${(isExpanded || isOpen) ? 'space-x-3' : 'justify-center'}`}>
            <div className="relative flex items-center justify-center shrink-0">
              <div className="absolute inset-0 rounded-xl bg-blue-500/15 blur-md"></div>
              <img src={logo} alt="Logo" className="relative w-15 h-10 object-cover" />
            </div>
            {(isExpanded || isOpen) && (
              <div className="overflow-hidden whitespace-nowrap">
                <h1 className="text-xl font-semibold logoHead dark:text-white tracking-tight leading-none transition-colors">White Force</h1>
                <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-[0.2em] mt-1 transition-colors">Ad Management</p>
              </div>
            )}
          </div>
        </div>

      <SidebarUIContext.Provider value={{ collapsed: !(isExpanded || isOpen), expand: () => setIsPinned(true) }}>
      <nav className={`flex-1 flex flex-col space-y-1.5 overflow-y-auto pt-4 ${(isExpanded || isOpen) ? 'px-4' : 'px-2'}`}>
        <NavItem
          icon={LayoutDashboard}
          label="Overview"
          active={isActive('/')}
          onClick={() => navigate('/')}
        />
        <NavItem
          icon={ClipboardList}
          label="Tasks Manager"
          active={isActive('/tasks')}
          onClick={() => navigate('/tasks')}
          badge={pendingCount}
        />
        <NavItem
          icon={NotebookPen}
          label="MoM"
          active={isActive('/mom')}
          onClick={() => navigate('/mom')}
        />
        {/* Media Library: only Admin, or users the Admin has given Media Library access */}
        {(user?.role === 'admin' || !!user?.media_access) && (
          <NavItem
            icon={FolderOpen}
            label="Media Library"
            active={isActive('/media-library')}
            onClick={() => navigate('/media-library')}
          />
        )}
        {(user?.role === 'admin' || !!user?.meta_access || !!user?.meta_publish) && (
          <NavDropdown
            icon={MetaIcon}
            label="Meta Ads"
            open={openDropdown === 'meta'}
            onToggle={() => setOpenDropdown(openDropdown === 'meta' ? null : 'meta')}
          >
            {(user?.role === 'admin' || !!user?.meta_access) && (
              <>
                <NavItem
                  icon={Users}
                  label="All Ad Accounts"
                  active={isActive('/ad-accounts')}
                  onClick={() => navigate('/ad-accounts')}
                  isSubItem={true}
                />
                <NavItem
                  icon={BarChart3}
                  label="Ad Analyzer"
                  active={isActive('/ad-analyzer')}
                  onClick={() => navigate('/ad-analyzer')}
                  isSubItem={true}
                />
                <NavItem
                  icon={Target}
                  label="Single Ad Analyzer"
                  active={isActive('/single-ad-analyzer')}
                  onClick={() => navigate('/single-ad-analyzer')}
                  isSubItem={true}
                />
                <NavItem
                  icon={ChartBar}
                  label="Insights & ROI"
                  active={isActive('/insights')}
                  onClick={() => navigate('/insights')}
                  isSubItem={true}
                />
                <NavItem
                  icon={FileText}
                  label="All Leads"
                  active={isActive('/all-leads')}
                  onClick={() => navigate('/all-leads')}
                  isSubItem={true}
                />
                <NavItem
                  icon={FileText}
                  label="Assign Leads"
                  active={isActive('/assign-leads')}
                  onClick={() => navigate('/assign-leads')}
                  isSubItem={true}
                  disabled={true}
                  title="Coming Soon"
                />
                <NavItem
                  icon={Users}
                  label="Ad Owner"
                  active={isActive('/ad-owners')}
                  onClick={() => navigate('/ad-owners')}
                  isSubItem={true}
                />
                <NavItem
                  icon={TrendingUp}
                  label="Page Tracker"
                  active={isActive('/page-tracker')}
                  onClick={() => navigate('/page-tracker')}
                  isSubItem={true}
                />
              </>
            )}
            {(user?.role === 'admin' || !!user?.meta_publish) && (
              <NavItem
                icon={Send}
                label="Posting"
                active={isActive('/meta-posting')}
                onClick={() => navigate('/meta-posting')}
                isSubItem={true}
              />
            )}
          </NavDropdown>
        )}

        {(user?.role === 'admin' || !!user?.google_access) && (
          <NavDropdown
            icon={GoogleIcon}
            label="Google Ads"
            open={openDropdown === 'google'}
            onToggle={() => setOpenDropdown(openDropdown === 'google' ? null : 'google')}
          >
            <NavItem
              icon={ShieldCheck}
              label="Connected Accounts"
              active={isActive('/google-accounts')}
              onClick={() => navigate('/google-accounts')}
              isSubItem={true}
            />
            <NavItem
              icon={Users}
              label="Accounts Overview"
              active={isActive('/google-dashboard')}
              onClick={() => navigate('/google-dashboard')}
              isSubItem={true}
            />
            <NavItem
              icon={Target}
              label="Campaigns"
              active={isActive('/google-campaigns')}
              onClick={() => navigate('/google-campaigns')}
              isSubItem={true}
            />
            <NavItem
              icon={Activity}
              label="Performance"
              active={isActive('/google-performance')}
              onClick={() => navigate('/google-performance')}
              isSubItem={true}
            />
            <NavItem
              icon={BarChart3}
              label="Insights"
              active={isActive('/google-insights')}
              onClick={() => navigate('/google-insights')}
              isSubItem={true}
            />
            <NavItem
              icon={Users}
              label="Google Leads"
              active={isActive('/google-leads')}
              onClick={() => navigate('/google-leads')}
              isSubItem={true}
            />
            <SubNavDropdown
              icon={Video}
              label="YouTube"
              open={openYoutube}
              onToggle={() => setOpenYoutube(!openYoutube)}
              active={location.pathname.startsWith('/youtube-')}
            >
              <NavItem
                icon={Tv}
                label="Channel Dashboard"
                active={isActive('/youtube-channel-dashboard')}
                onClick={() => navigate('/youtube-channel-dashboard')}
                isSubItem={true}
              />
              <NavItem
                icon={Film}
                label="Video Management"
                active={isActive('/youtube-video-dashboard')}
                onClick={() => navigate('/youtube-video-dashboard')}
                isSubItem={true}
              />
              <NavItem
                icon={Video}
                label="YT Videos"
                active={isActive('/youtube-ads') || (location.pathname.startsWith('/youtube-ad') && !location.pathname.endsWith('/shorts') && location.pathname !== '/youtube-shorts')}
                onClick={() => navigate('/youtube-ads')}
                isSubItem={true}
              />
              <NavItem
                icon={Play}
                label="YT Shorts"
                active={isActive('/youtube-shorts') || location.pathname.endsWith('/shorts')}
                onClick={() => navigate('/youtube-shorts')}
                isSubItem={true}
              />
            </SubNavDropdown>
          </NavDropdown>
        )}

        {(user?.role === 'admin' || !!user?.whatsapp_access) && (
          <NavDropdown
            icon={WhatsAppIcon}
            label="WhatsApp Manager"
            open={openDropdown === 'whatsapp'}
            onToggle={() => setOpenDropdown(openDropdown === 'whatsapp' ? null : 'whatsapp')}
            colorScheme="whatsapp"
          >
            <NavItem
              icon={Globe}
              label="WA API Number Info"
              active={isActive('/whatsapp-manager')}
              onClick={() => navigate('/whatsapp-manager')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={TrendingUp}
              label="Channel Tracker"
              active={isActive('/wa-channels')}
              onClick={() => navigate('/wa-channels')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={FileText}
              label="WA Templates"
              active={isActive('/wa-templates')}
              onClick={() => navigate('/wa-templates')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={Target}
              label="Campaigns Manager"
              active={isActive('/wa-campaigns')}
              onClick={() => navigate('/wa-campaigns')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={Calendar}
              label="Schedules Dashboard"
              active={isActive('/wa-schedules')}
              onClick={() => navigate('/wa-schedules')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={Send}
              label="Send Message"
              active={isActive('/send-message')}
              onClick={() => navigate('/send-message')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={Users}
              label="Contacts Manager"
              active={isActive('/wa-contacts')}
              onClick={() => navigate('/wa-contacts')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={MessageSquare}
              label="Messages"
              active={isActive('/wa-chats')}
              onClick={() => navigate('/wa-chats')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={PhoneCall}
              label="Call Logs"
              active={isActive('/wa-calls')}
              onClick={() => navigate('/wa-calls')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={PieChart}
              label="Analytics"
              active={isActive('/wa-analytics')}
              onClick={() => navigate('/wa-analytics')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
            <NavItem
              icon={Activity}
              label="External Tracker"
              active={isActive('/wa-external')}
              onClick={() => navigate('/wa-external')}
              isSubItem={true}
              colorScheme="whatsapp"
            />
          </NavDropdown>

        )}

        {(user?.role === 'admin' || !!user?.linkedin_access) && (
          <NavDropdown
            icon={LinkedInIcon}
            label="LinkedIn Ads"
            open={openDropdown === 'linkedin'}
            onToggle={() => setOpenDropdown(openDropdown === 'linkedin' ? null : 'linkedin')}
          >
            <div className="text-[10px] font-bold text-[rgb(44_50_80)] dark:text-slate-500 uppercase tracking-widest px-3 pt-2 pb-1">
              Reporting
            </div>
            <NavItem
              icon={Users}
              label="Dashboard"
              active={isActive('/linkedin-manager')}
              onClick={() => navigate('/linkedin-manager')}
              isSubItem={true}
            />
            <NavItem
              icon={Briefcase}
              label="Campaigns"
              active={isActive('/linkedin-campaigns')}
              onClick={() => navigate('/linkedin-campaigns')}
              isSubItem={true}
            />
            <NavItem
              icon={TrendingUp}
              label="Analytics"
              active={isActive('/linkedin-analytics')}
              onClick={() => navigate('/linkedin-analytics')}
              isSubItem={true}
            />
            <NavItem
              icon={FileText}
              label="Leads"
              active={isActive('/linkedin-leads')}
              onClick={() => navigate('/linkedin-leads')}
              isSubItem={true}
            />

            <div className="border-t border-slate-200 dark:border-white/5 my-1.5 mx-2"></div>

            <div className="text-[10px] font-bold text-[rgb(44_50_80)] dark:text-slate-500 uppercase tracking-widest px-3 pt-2 pb-1">
              Management
            </div>
            <NavItem
              icon={Briefcase}
              label="Campaign Management"
              active={isActive('/linkedin-management')}
              onClick={() => navigate('/linkedin-management')}
              isSubItem={true}
            />
            <NavItem
              icon={Target}
              label="Campaign Builder"
              active={isActive('/linkedin-management/campaign/new')}
              onClick={() => navigate('/linkedin-management/campaign/new')}
              isSubItem={true}
            />
            <NavItem
              icon={Briefcase}
              label="Asset Manager"
              active={isActive('/linkedin-assets')}
              onClick={() => navigate('/linkedin-assets')}
              isSubItem={true}
            />
            <NavItem
              icon={Target}
              label="Creative Builder"
              active={isActive('/linkedin-creatives/new')}
              onClick={() => navigate('/linkedin-creatives/new')}
              isSubItem={true}
            />
            <NavItem
              icon={FileText}
              label="Creative Library"
              active={isActive('/linkedin-creatives')}
              onClick={() => navigate('/linkedin-creatives')}
              isSubItem={true}
            />
            <NavItem
              icon={FileText}
              label="Ad Library"
              active={location.pathname === '/linkedin-ads' || (/^\/linkedin-ads\/[^/]+$/.test(location.pathname) && location.pathname !== '/linkedin-ads/new')}
              onClick={() => navigate('/linkedin-ads')}
              isSubItem={true}
            />
            <NavItem
              icon={Target}
              label="Create Ad"
              active={isActive('/linkedin-ads/new')}
              onClick={() => navigate('/linkedin-ads/new')}
              isSubItem={true}
            />
          </NavDropdown>
        )}


        {/* Reports: only Admin, or users the Admin has given Reports access */}
        {(user?.role === 'admin' || !!user?.reports_access) && (
          <NavItem
            icon={PieChart}
            label="Reports"
            active={isActive('/reports')}
            onClick={() => navigate('/reports')}
          />
        )}

        {(user?.role === 'admin' || user?.role === 'manager') && (
          <>
            {/* <div className={`pt-6 pb-2 ${(isExpanded || isOpen) ? 'px-4' : 'px-2'}`}>
              {(isExpanded || isOpen) ? (
                <p className="text-[10px] font-bold text-[rgb(44_50_80)] uppercase tracking-widest">System</p>
              ) : (
                <div className="h-px bg-slate-200 dark:bg-white/10 mx-1"></div>
              )}
            </div> */}
            <NavDropdown
              icon={Settings}
              label="Settings"
              open={openDropdown === 'settings'}
              onToggle={() => setOpenDropdown(openDropdown === 'settings' ? null : 'settings')}
            >
              <NavItem
                icon={Users}
                label="User Management"
                active={isActive('/users')}
                onClick={() => navigate('/users')}
                isSubItem={true}
              />
              {user?.role === 'admin' && (
                <>
                  <NavItem
                    icon={Briefcase}
                    label="Setup Meta Accounts"
                    active={isActive('/settings/meta')}
                    onClick={() => navigate('/settings/meta')}
                    isSubItem={true}
                  />
                  <NavItem
                    icon={MessageCircle}
                    label="Setup WhatsApp"
                    active={isActive('/settings/whatsapp')}
                    onClick={() => navigate('/settings/whatsapp')}
                    isSubItem={true}
                    colorScheme="whatsapp"
                  />
                  <NavItem
                    icon={KeyRound}
                    label="API Keys"
                    active={isActive('/settings/api-keys')}
                    onClick={() => navigate('/settings/api-keys')}
                    isSubItem={true}
                  />
                </>
              )}
            </NavDropdown>
          </>
        )}
      </nav>
      </SidebarUIContext.Provider>

      <div className="p-4 border-t border-slate-200 dark:border-white/5">
        {/* Compact API Status Badge */}
        {(isExpanded || isOpen) ? (
          <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.03] border border-slate-200 dark:border-white/5 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="relative flex h-2 w-2">
                {isApiConnected && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                )}
                <span className={`relative inline-flex rounded-full h-2 w-2 ${isApiConnected ? 'bg-emerald-500' : 'bg-rose-500'}`}></span>
              </span>
              <span className={`text-[11px] font-bold ${isApiConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {isApiConnected ? 'API Connected' : 'API Offline'}
              </span>
            </div>
            <span className="text-[9px] font-mono text-[rgb(44_50_80)] dark:text-slate-500">v24.0</span>
          </div>
        ) : (
          <div className="flex justify-center" title={isApiConnected ? 'API Connected (v24.0)' : 'API Offline (v24.0)'}>
            <span className="relative flex h-2.5 w-2.5">
              {isApiConnected && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              )}
              <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isApiConnected ? 'bg-emerald-500' : 'bg-rose-500'}`}></span>
            </span>
          </div>
        )}
      </div>
        </div>
      </aside>
    </>
  );
};

const NavDropdown = ({ icon: Icon, label, open, onToggle, colorScheme = 'blue', children }) => {
  const { collapsed, expand } = useContext(SidebarUIContext);

  const handleClick = () => {
    if (collapsed) {
      expand();
      if (!open) onToggle();
    } else {
      onToggle();
    }
  };

  if (collapsed) {
    return (
      <div className="mb-1 flex justify-center">
        <button
          onClick={handleClick}
          title={label}
          className="group flex items-center justify-center w-11 h-11 rounded-2xl transition-all duration-300"
        >
          <span
            className={`flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-300 ${open
                ? (colorScheme === 'whatsapp'
                  ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/30'
                  : 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/30')
                : (colorScheme === 'whatsapp'
                  ? 'text-[rgb(44_50_80)] dark:text-slate-400 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-500/10 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                  : 'text-[rgb(44_50_80)] dark:text-slate-400 group-hover:bg-blue-50 dark:group-hover:bg-blue-500/10 group-hover:text-blue-600 dark:group-hover:text-blue-400')
              }`}
          >
            <Icon className="w-[18px] h-[18px]" />
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="mb-1">
      <button
        onClick={handleClick}
        className={`flex items-center justify-between w-full px-4 py-2 rounded-2xl transition-all duration-300 group ${open ? 'bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white' : 'text-[rgb(44_50_80)] dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
          }`}
      >
        <div className="flex items-center">
          <span
            className={`flex items-center justify-center w-8 h-8 rounded-xl mr-3 transition-all duration-300 ${open
                ? (colorScheme === 'whatsapp'
                  ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/30'
                  : 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-blue-500/30')
                : (colorScheme === 'whatsapp'
                  ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-500/20'
                  : 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 group-hover:bg-blue-100 dark:group-hover:bg-blue-500/20')
              }`}
          >
            <Icon className="w-4 h-4" />
          </span>
          <span className="font-medium text-[13.6px]">{label}</span>
        </div>
        <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${open ? (colorScheme === 'whatsapp' ? 'rotate-180 text-emerald-500' : 'rotate-180 text-blue-500') : 'text-slate-400'}`} />
      </button>
      <div className={`overflow-hidden transition-all duration-300 ease-in-out ${open ? 'max-h-[800px] opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
        <div className="pl-4 pr-2 py-1 space-y-1 border-l-2 border-slate-100 dark:border-white/5 ml-6">
          {children}
        </div>
      </div>
    </div>
  );
};

const SubNavDropdown = ({ icon: Icon, label, open, onToggle, active = false, children }) => (
  <div className="mb-1">
    <button
      onClick={onToggle}
      className={`flex items-center justify-between w-full px-3 py-2 text-[rgb(44_50_80)] dark:text-slate-400 hover:text-blue-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl transition-all duration-300 group ${open || active ? 'text-slate-900 dark:text-white bg-slate-50 dark:bg-white/5 font-semibold' : ''
        }`}
    >
      <div className="flex items-center">
        <span className={`flex items-center justify-center w-6 h-6 rounded-lg mr-3 transition-all duration-300 ${open || active ? 'bg-blue-500/15 text-blue-500' : 'text-slate-400 group-hover:bg-blue-500/10 group-hover:text-blue-500'}`}>
          <Icon className="w-3.5 h-3.5" />
        </span>
        <span className="font-semibold text-xs">{label}</span>
      </div>
      <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-300 ${open ? 'rotate-180 text-blue-500' : 'text-slate-400 group-hover:text-blue-500'}`} />
    </button>
    <div className={`overflow-hidden transition-all duration-300 ease-in-out ${open ? 'max-h-[300px] opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
      <div className="pl-3 pr-1 py-0.5 space-y-1 border-l border-slate-100 dark:border-white/5 ml-4">
        {children}
      </div>
    </div>
  </div>
);

const NavItem = ({ icon: Icon, label, active = false, onClick, isSubItem = false, badge = null, colorScheme = 'blue', disabled = false, title = null }) => {
  const { collapsed } = useContext(SidebarUIContext);

  if (collapsed && !isSubItem) {
    return (
      <button
        disabled={disabled}
        onClick={disabled ? (e) => e.preventDefault() : onClick}
        title={disabled ? (title || 'Coming Soon') : label}
        className={`group relative flex items-center justify-center w-11 h-11 mx-auto rounded-2xl transition-all duration-300 ${disabled ? 'cursor-not-allowed opacity-50 select-none' : 'cursor-pointer'
          }`}
      >
        <span
          className={`flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-300 ${active
              ? (colorScheme === 'whatsapp'
                ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/30'
                : 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/30')
              : (colorScheme === 'whatsapp'
                ? 'text-[rgb(44_50_80)] dark:text-slate-400 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-500/10 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                : 'text-[rgb(44_50_80)] dark:text-slate-400 group-hover:bg-blue-50 dark:group-hover:bg-blue-500/10 group-hover:text-blue-600 dark:group-hover:text-blue-400')
            }`}
        >
          <Icon className="w-[18px] h-[18px]" />
        </span>
        {badge !== null && badge > 0 && !disabled && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.6)]"></span>
        )}
      </button>
    );
  }

  return (
    <button
      disabled={disabled}
      onClick={disabled ? (e) => e.preventDefault() : onClick}
      title={disabled ? (title || 'Coming Soon') : undefined}
      className={`flex items-center w-full transition-all duration-300 relative ${
        disabled ? 'cursor-not-allowed opacity-50 select-none' : 'group cursor-pointer'
      } ${isSubItem ? 'px-3 py-2.5 rounded-xl' : 'px-4 py-2 rounded-2xl'
        } ${active
          ? (colorScheme === 'whatsapp'
            ? 'bg-gradient-to-r from-emerald-600/20 to-teal-600/10 text-emerald-600 dark:text-white border border-emerald-500/20'
            : 'bg-gradient-to-r from-blue-600/20 to-indigo-600/10 text-blue-600 dark:text-white border border-blue-500/20')
          : (colorScheme === 'whatsapp'
            ? 'text-[rgb(44_50_80)] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-emerald-600 dark:hover:text-white border border-transparent'
            : 'text-[rgb(44_50_80)] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-blue-600 dark:hover:text-white border border-transparent')
        }`}
    >
      {active && !isSubItem && <div className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full shadow-[0_0_12px_rgba(16,185,129,0.5)] ${colorScheme === 'whatsapp' ? 'bg-emerald-500' : 'bg-blue-500'}`}></div>}
      {active && isSubItem && <div className={`absolute -left-4 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r-full shadow-[0_0_12px_rgba(16,185,129,0.5)] ${colorScheme === 'whatsapp' ? 'bg-emerald-500' : 'bg-blue-500'}`}></div>}
      {!isSubItem ? (
        <span
          className={`flex items-center justify-center w-9 h-9 rounded-xl mr-3 shrink-0 transition-all duration-300 ${active
              ? (colorScheme === 'whatsapp'
                ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/30'
                : 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-blue-500/30')
              : (colorScheme === 'whatsapp'
                ? 'text-[rgb(44_50_80)] dark:text-slate-400 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-500/10 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                : 'text-[rgb(44_50_80)] dark:text-slate-400 group-hover:bg-blue-50 dark:group-hover:bg-blue-500/10 group-hover:text-blue-600 dark:group-hover:text-blue-400')
            }`}
        >
          <Icon className="w-[18px] h-[18px]" />
        </span>
      ) : (
        <Icon className={`w-4 h-4 mr-3 shrink-0 transition-colors ${active ? (colorScheme === 'whatsapp' ? 'text-emerald-500 dark:text-emerald-400' : 'text-blue-500 dark:text-blue-400') : (colorScheme === 'whatsapp' ? 'group-hover:text-emerald-500 dark:group-hover:text-emerald-400' : 'group-hover:text-blue-500 dark:group-hover:text-blue-400')}`} />
      )}
      <span className={`font-medium ${isSubItem ? 'text-xs' : 'text-[13.6px]'}`}>{label}</span>

      {badge !== null && badge > 0 && !disabled && (
        <span className="ml-auto bg-rose-500 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full shadow-[0_0_8px_rgba(244,63,94,0.4)] animate-pulse">
          {badge}
        </span>
      )}
      {active && !isSubItem && badge === null && !disabled && <ChevronRight className={`w-4 h-4 ml-auto ${colorScheme === 'whatsapp' ? 'text-emerald-500 dark:text-emerald-400' : 'text-blue-500 dark:text-blue-400'}`} />}
    </button>
  );
};

export default Sidebar;