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
    <div className="flex flex-col h-full bg-white dark:bg-[#111827] border-r border-[#CBD5E1] dark:border-[#243041]">
      <div className={`h-16 flex items-center ${collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-5'} border-b border-[#CBD5E1] dark:border-[#243041]`}>
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <VeloraMark className="w-8 h-8 shrink-0" />
          {(!collapsed || isMobile) && (
            <span className="font-display text-[18px] font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              Velora 2.0
            </span>
          )}
        </button>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-2 rounded-md text-[#334155] hover:bg-[#F1F5F9] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        ) : null}
      </div>

      <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-6" aria-label="Primary">
        {visibleGroups.map((group) => (
          <div key={group.label}>
            {(!collapsed || isMobile) && (
              <p className="px-3 mb-2 text-[12px] font-semibold text-[#475569] dark:text-[#94A3B8]">
                {group.label}
              </p>
            )}
            <div className="space-y-1">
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
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-[14px] transition-colors whitespace-nowrap cursor-pointer ${
                      collapsed && !isMobile ? 'justify-center' : ''
                    } ${
                      active
                        ? 'bg-[#FEF2F2] text-[#991B1B] font-semibold dark:bg-[#A61C24]/25 dark:text-[#FCA5A5]'
                        : 'text-[#1E293B] font-medium dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#CBD5E1] dark:border-[#243041] space-y-1">
        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors cursor-pointer ${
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
    <div className="min-h-screen flex bg-[#F1F5F9] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:block shrink-0 transition-all duration-150 no-print ${collapsed ? 'w-[72px]' : 'w-[260px]'}`}>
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
        <header className="sticky top-0 z-30 h-16 flex items-center justify-between gap-4 px-5 lg:px-8 bg-white dark:bg-[#111827] border-b border-[#CBD5E1] dark:border-[#243041] no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-[#1E293B] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav className="flex items-center gap-2 text-[14px] text-[#475569] dark:text-[#CBD5E1] min-w-0 overflow-hidden" aria-label="Breadcrumb">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb}-${idx}`}>
                  {idx > 0 && <ChevronRight className="w-4 h-4 shrink-0 text-[#64748B]" />}
                  <span
                    className={`truncate ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-[#0F172A] dark:text-[#F8FAFC]'
                        : 'font-medium'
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
              <span className="hidden sm:inline font-mono text-[13px] font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24] mr-1">
                {formatCountdown(remainingSeconds)}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 rounded-md text-[#334155] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
            >
              {darkMode ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
            </button>
            <button
              type="button"
              onClick={() => setPwdOpen(true)}
              className="p-2 rounded-md text-[#334155] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
              aria-label="Change password"
              title="Change password"
            >
              <KeyRound className="w-[18px] h-[18px]" />
            </button>
            <div className="hidden md:flex items-center gap-2 pl-3 ml-1 border-l border-[#CBD5E1] dark:border-[#334155]">
              <div className="text-right leading-snug">
                <p className="text-[13px] font-semibold text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">{user.fullName}</p>
                <p className="text-[12px] font-medium text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">{user.roles[0]?.name || 'User'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-md text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#A61C24]/25 transition-colors cursor-pointer"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1480px] mx-auto px-5 sm:px-8 py-6 sm:py-7 print-full">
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
