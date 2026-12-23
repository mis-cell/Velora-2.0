import React, { useState } from 'react';
import {
  Activity,
  CheckSquare,
  ChevronRight,
  FileBarChart2,
  FilePlus2,
  FileText,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { ModuleKey, SafeUser } from '../../../shared/types.ts';
import { apiRequest, can } from '../../lib/api.ts';
import { btnPrimaryCls, btnSecondaryCls, inputCls, labelCls, Modal, VeloraMark } from '../ui/Primitives.tsx';

export type NavRoute =
  | 'dashboard'
  | 'composition'
  | 'quality_creation'
  | 'quality_approval'
  | 'buyer_description'
  | 'reports'
  | 'users_roles'
  | 'sessions'
  | 'audit_logs'
  | 'settings';

interface NavGroup {
  label: string;
  items: Array<{
    key: NavRoute;
    label: string;
    module: ModuleKey;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ key: 'dashboard', label: 'Dashboard', module: 'dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Product Code & Quality',
    items: [
      { key: 'composition', label: 'Composition Masters', module: 'composition', icon: Layers },
      { key: 'quality_creation', label: 'Quality Creation', module: 'quality_creation', icon: FilePlus2 },
      { key: 'quality_approval', label: 'Quality Approval', module: 'quality_approval', icon: CheckSquare },
      { key: 'buyer_description', label: 'Buyer Description', module: 'buyer_description', icon: FileText },
      { key: 'reports', label: 'Reports & Export', module: 'reports', icon: FileBarChart2 },
    ],
  },
  {
    label: 'Security & Admin',
    items: [
      { key: 'users_roles', label: 'Users & Roles', module: 'users_roles', icon: Users },
      { key: 'sessions', label: 'Active Sessions', module: 'sessions', icon: Shield },
      { key: 'audit_logs', label: 'Audit & Login History', module: 'audit_logs', icon: Activity },
      { key: 'settings', label: 'Settings', module: 'settings', icon: Settings },
    ],
  },
];

export function AppShell({
  user,
  route,
  breadcrumbs,
  darkMode,
  remainingSeconds,
  onNavigate,
  onToggleDark,
  onLogout,
  onNotify,
  children,
}: {
  user: SafeUser;
  route: NavRoute;
  breadcrumbs: string[];
  darkMode: boolean;
  remainingSeconds: number | null;
  onNavigate: (next: NavRoute) => void;
  onToggleDark: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdLoading, setPwdLoading] = useState(false);

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => can(user, item.module, 'access')),
  })).filter((g) => g.items.length > 0);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      onNotify('error', 'New passwords do not match.');
      return;
    }
    setPwdLoading(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onNotify('success', 'Your password has been updated.');
      setPwdOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setPwdLoading(false);
    }
  };

  const formatCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-white dark:bg-[#161B22] border-r border-[#E2E6EC] dark:border-[#2B323D]">
      <div className={`h-14 flex items-center ${collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-4'} border-b border-[#E2E6EC] dark:border-[#2B323D]`}>
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <VeloraMark className="w-7 h-7 shrink-0" />
          {(!collapsed || isMobile) && (
            <span className="font-display text-base font-bold tracking-tight text-[#111827] dark:text-[#F1F5F9]">
              Velora 2.0
            </span>
          )}
        </button>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-md text-[#5B6472] hover:bg-[#F3F4F6] dark:text-[#9AA4B2] dark:hover:bg-[#222832]"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5" aria-label="Primary">
        {visibleGroups.map((group) => (
          <div key={group.label}>
            {(!collapsed || isMobile) && (
              <p className="px-2.5 mb-1.5 text-[11px] font-medium text-[#6B7280] dark:text-[#8A94A3]">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = route === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={collapsed && !isMobile ? item.label : undefined}
                    onClick={() => {
                      onNavigate(item.key);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      collapsed && !isMobile ? 'justify-center' : ''
                    } ${
                      active
                        ? 'bg-[#F9ECEC] text-[#A61C24] dark:bg-[#A61C24]/20 dark:text-[#F87171]'
                        : 'text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#222832]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-2.5 border-t border-[#E2E6EC] dark:border-[#2B323D] space-y-1">
        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium text-[#5B6472] dark:text-[#9AA4B2] hover:bg-[#F3F4F6] dark:hover:bg-[#222832] transition-colors cursor-pointer ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4 shrink-0" /> : <PanelLeftClose className="w-4 h-4 shrink-0" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F1F5F9]">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:block shrink-0 transition-all duration-150 no-print ${collapsed ? 'w-[68px]' : 'w-[248px]'}`}>
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[264px] max-w-[82vw] h-full z-10">{sidebarContent(true)}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-4 px-4 lg:px-6 bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-sm border-b border-[#E2E6EC] dark:border-[#2B323D] no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#222832]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav className="flex items-center gap-1.5 text-xs text-[#5B6472] dark:text-[#9AA4B2] min-w-0 overflow-hidden" aria-label="Breadcrumb">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb}-${idx}`}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9CA3AF]" />}
                  <span
                    className={`truncate ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-[#111827] dark:text-[#F1F5F9]'
                        : ''
                    }`}
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {remainingSeconds !== null && remainingSeconds > 0 && remainingSeconds <= 300 && (
              <span className="hidden sm:inline font-mono text-xs tabular-nums text-[#B45309] dark:text-[#FBBF24] mr-1">
                {formatCountdown(remainingSeconds)}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 rounded-md text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#222832] transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPwdOpen(true)}
              className="p-2 rounded-md text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#222832] transition-colors cursor-pointer"
              aria-label="Change password"
              title="Change password"
            >
              <KeyRound className="w-4 h-4" />
            </button>
            <div className="hidden md:flex items-center gap-2 pl-2 ml-1 border-l border-[#E2E6EC] dark:border-[#2B323D]">
              <div className="text-right leading-tight">
                <p className="text-xs font-semibold text-[#111827] dark:text-[#F1F5F9] whitespace-nowrap">{user.fullName}</p>
                <p className="text-[11px] text-[#5B6472] dark:text-[#9AA4B2] whitespace-nowrap">{user.roles[0]?.name || 'User'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-md text-[#A61C24] dark:text-[#F87171] hover:bg-[#F9ECEC] dark:hover:bg-[#A61C24]/20 transition-colors cursor-pointer"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6 print-full">
          {children}
        </main>
      </div>

      {/* Change Password Modal */}
      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title="Change Account Password"
        description={`Update credentials for ${user.username}.`}
        size="sm"
      >
        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div>
            <label className={labelCls}>Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Confirm New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPwdOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={pwdLoading} className={btnPrimaryCls}>
              {pwdLoading ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
