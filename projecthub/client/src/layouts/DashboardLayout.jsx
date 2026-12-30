import React, { useState, useMemo } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  CheckSquare,
  Receipt,
  FileSpreadsheet,
  Users,
  Settings,
  Bell,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  CheckCheck,
  Layers,
  Building2,
  Clock,
  Wallet,
  ClipboardCheck,
  UserCheck,
  Trash2,
  History,
  GitBranch,
  FolderTree,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useSocket } from '../context/SocketContext';
import { formatDateTime } from '../utils/formatters';
import VoiceWidget from '../components/VoiceWidget';

export default function DashboardLayout() {
  const {
    user,
    logout,
    companies,
    activeCompanyId,
    currentCompany,
    switchCompany,
    hasPermission,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useSocket();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const isSuperAdmin = user?.role === 'Super Admin';
  const isAdminOrSuper = user?.role === 'Super Admin' || user?.role === 'Admin';
  const mods = currentCompany?.enabledModules || {};
  const isModEnabled = (key) => (mods[key] === undefined ? true : Boolean(mods[key]));

  const navGroups = useMemo(() => {
    const groups = [];

    if (isSuperAdmin) {
      groups.push({
        label: 'PLATFORM',
        items: [
          { label: 'Companies', to: '/super-admin/companies', icon: Building2 },
          { label: 'Company Projects', to: '/super-admin/projects', icon: FolderTree },
        ],
      });
    }

    // Strict company-based visibility: Super Admin must select a company name before seeing company modules
    const hasActiveCompany = Boolean(currentCompany && currentCompany._id);
    if (isSuperAdmin && !hasActiveCompany) {
      return groups;
    }

    const companyLabel = currentCompany?.name ? currentCompany.name.toUpperCase() : 'OPERATIONS';

    const opsItems = [
      { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
      isModEnabled('projects') && { label: 'Projects & Jobs', to: '/projects', icon: FolderKanban },
      { label: 'Workflow Builder', to: '/workflow', icon: GitBranch },
      isModEnabled('tasks') && { label: 'Tasks & Board', to: '/tasks', icon: CheckSquare },
      isModEnabled('customers') && isAdminOrSuper && { label: 'Customers', to: '/customers', icon: UserCheck },
    ].filter(Boolean);
    if (opsItems.length) groups.push({ label: companyLabel, items: opsItems });

    const workforceItems = [
      { label: 'Employees', to: '/team', icon: Users },
      isModEnabled('attendance') && { label: 'Attendance', to: '/attendance', icon: Clock },
      isModEnabled('payroll') && { label: 'Payroll', to: '/payroll', icon: Wallet },
    ].filter(Boolean);
    if (workforceItems.length) groups.push({ label: 'WORKFORCE', items: workforceItems });

    const financeItems = [
      isModEnabled('expenses') && { label: 'Expenses', to: '/expenses', icon: Receipt },
      isModEnabled('quotations') && { label: 'Quotations', to: '/quotations', icon: FileSpreadsheet },
    ].filter(Boolean);
    if (financeItems.length) groups.push({ label: 'FINANCE & DOCS', items: financeItems });

    const controlItems = [
      isModEnabled('approvals') && (isAdminOrSuper || hasPermission('approvals')) && {
        label: 'Approvals',
        to: '/approvals',
        icon: ClipboardCheck,
      },
      isAdminOrSuper && { label: 'Activity Logs', to: '/activity', icon: History },
      isModEnabled('recycleBin') && isAdminOrSuper && { label: 'Recycle Bin', to: '/recycle-bin', icon: Trash2 },
      { label: 'Policies & Settings', to: '/settings', icon: Settings },
    ].filter(Boolean);
    if (controlItems.length) groups.push({ label: 'BUSINESS CONTROL', items: controlItems });

    return groups;
  }, [isSuperAdmin, isAdminOrSuper, currentCompany, user]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleCompanyChange = (e) => {
    const val = e.target.value;
    switchCompany(val);
    if (!val || val === 'none') {
      navigate('/super-admin/companies');
    } else {
      window.dispatchEvent(new CustomEvent('projecthub:company-switched', { detail: val }));
    }
  };

  const renderNavLinks = (onClick) => (
    <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
      {navGroups.map((group) => (
        <div key={group.label}>
          <p className="px-3 mb-1.5 text-[10px] font-bold tracking-wider text-blue-200/60 uppercase">
            {group.label}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClick}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                      isActive
                        ? 'bg-white/15 text-white shadow-sm'
                        : 'text-blue-100/80 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  const brandName = currentCompany?.name || 'ProjectHub';
  const brandSubtitle = currentCompany?.industryType || (isSuperAdmin ? 'Platform Command' : 'Company Workspace');

  return (
    <div className="min-h-screen flex bg-[#f3f6fb] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Navy Sidebar (PrintFlow-inspired) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#163b76] dark:bg-slate-900 text-white border-r border-[#123264] dark:border-slate-800">
        <div className="h-16 px-4 flex items-center gap-3 border-b border-white/10">
          <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center text-white shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-sm tracking-tight text-white truncate leading-tight">
              {brandName}
            </h1>
            <p className="text-[11px] text-blue-200/80 truncate">{brandSubtitle}</p>
          </div>
        </div>

        {/* Super Admin Workspace Switcher (Strict Company-Based) */}
        {isSuperAdmin && (
          <div className="px-3 pt-3 pb-2 border-b border-white/10">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-blue-200/70 mb-1 px-1">
              Select Company Workspace
            </label>
            <select
              value={currentCompany?._id || 'none'}
              onChange={handleCompanyChange}
              className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-white/30"
            >
              <option value="none" className="text-slate-900">— Select a Company —</option>
              {companies.map((c) => (
                <option key={c._id} value={c._id} className="text-slate-900">
                  {c.name} ({c.industryType})
                </option>
              ))}
            </select>
          </div>
        )}

        {renderNavLinks(undefined)}

        <div className="p-3 border-t border-white/10">
          <div className="p-2.5 rounded-lg bg-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate text-white">{user?.name}</p>
              <p className="text-[11px] text-blue-200 font-medium truncate">{user?.role}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded-md text-blue-100 hover:text-white hover:bg-rose-500/40 transition-colors"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] flex flex-col bg-[#163b76] dark:bg-slate-900 text-white h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-white">
                  <Layers className="w-4 h-4" />
                </div>
                <span className="font-bold text-sm truncate">{brandName}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileMenuOpen(false))}
            <div className="p-3 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-rose-500/20 text-rose-100 font-medium text-sm"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Workspace:{' '}
                <strong className="text-slate-900 dark:text-white">{brandName}</strong>
              </span>
              {currentCompany?.industryType && (
                <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-blue-50 text-[#163b76] dark:bg-indigo-500/20 dark:text-indigo-300 border border-blue-200 dark:border-indigo-500/30">
                  {currentCompany.industryType}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Toggle theme"
              title="Toggle Light / Dark theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 card-surface shadow-xl z-50 overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-semibold text-sm">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAsRead}
                        className="text-xs text-[#163b76] dark:text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">No notifications yet.</p>
                    ) : (
                      notifications.slice(0, 15).map((n) => (
                        <button
                          key={n._id}
                          type="button"
                          onClick={() => !n.isRead && markAsRead(n._id)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                            !n.isRead ? 'bg-blue-50/50 dark:bg-indigo-500/5' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold">{n.title}</p>
                            {!n.isRead && (
                              <span className="w-2 h-2 rounded-full bg-[#163b76] dark:bg-indigo-500 mt-1 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</p>
                          <p className="text-[10px] text-slate-400 mt-1">{formatDateTime(n.createdAt)}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
              <div className="w-8 h-8 rounded-full bg-[#163b76] dark:bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                {user?.name?.charAt(0)?.toUpperCase()}
              </div>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-slate-800 text-[#163b76] dark:text-slate-300 border border-blue-200 dark:border-slate-700">
                {user?.role}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Floating Voice Assistant Integration */}
      <VoiceWidget />
    </div>
  );
}
