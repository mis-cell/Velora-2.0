import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompositionType, SafeUser } from '../shared/types.ts';
import { COMPOSITION_META } from '../shared/types.ts';
import { apiRequest, can, onSessionExpired } from './lib/api.ts';
import { LoginView, type AuthSuccessPayload } from './components/auth/LoginView.tsx';
import { AppShell, type NavRoute } from './components/layout/AppShell.tsx';
import { DashboardView } from './components/dashboard/DashboardView.tsx';
import { CompositionView } from './components/composition/CompositionView.tsx';
import { QualityCreationView } from './components/quality/QualityCreationView.tsx';
import { QualityApprovalView } from './components/quality/QualityApprovalView.tsx';
import { BuyerDescriptionView } from './components/quality/BuyerDescriptionView.tsx';
import { ReportsView } from './components/reports/ReportsView.tsx';
import { UsersRolesView } from './components/admin/UsersRolesView.tsx';
import { SessionsView } from './components/admin/SessionsView.tsx';
import { AuditLogsView } from './components/admin/AuditLogsView.tsx';
import { SettingsView } from './components/admin/SettingsView.tsx';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  Modal,
  ToastContainer,
  type ToastItem,
} from './components/ui/Primitives.tsx';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('velora2_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [bootLoading, setBootLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [organizationName, setOrganizationName] = useState('Bally Jute Company Limited');
  const [user, setUser] = useState<SafeUser | null>(null);
  const [loginNotice, setLoginNotice] = useState('');

  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [selectedComposition, setSelectedComposition] = useState<CompositionType | null>(null);
  const [pendingApprovalId, setPendingApprovalId] = useState<string | null>(null);

  // Server-synchronized 15-minute inactivity countdown
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [warningMinutes, setWarningMinutes] = useState(2);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [showExpiryWarning, setShowExpiryWarning] = useState(false);
  const lastUserActivityRef = useRef<number>(Date.now());
  const lastHeartbeatRef = useRef<number>(Date.now());

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('velora2_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage restrictions
    }
  }, [darkMode]);

  // Listen for backend-initiated 401 session expiration events
  useEffect(() => {
    return onSessionExpired((reason) => {
      setUser(null);
      setExpiresAtMs(null);
      setShowExpiryWarning(false);
      setLoginNotice(reason || 'Your session expired after inactivity. Please sign in again.');
    });
  }, []);

  // Initial auth hydration (never extends session timeout on silent check!)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const status = await apiRequest<{ needsSetup: boolean; organizationName: string }>('/api/auth/bootstrap-status');
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        setOrganizationName(status.organizationName);
        if (!status.needsSetup) {
          try {
            const me = await apiRequest<AuthSuccessPayload>('/api/auth/me?poll=1', { isPoll: true });
            if (!active) return;
            setUser(me.user);
            setWarningMinutes(me.warningMinutes);
            setExpiresAtMs(new Date(me.session.expiresAt).getTime());
          } catch {
            // Not signed in
          }
        }
      } catch {
        // Fallback cleanly to login screen
      } finally {
        if (active) setBootLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = useCallback((payload: AuthSuccessPayload) => {
    setUser(payload.user);
    setNeedsSetup(false);
    setLoginNotice('');
    setWarningMinutes(payload.warningMinutes);
    setExpiresAtMs(new Date(payload.session.expiresAt).getTime());
    setShowExpiryWarning(false);
    lastUserActivityRef.current = Date.now();
    lastHeartbeatRef.current = Date.now();
    setRoute('dashboard');
    notify('success', `Welcome back, ${payload.user.fullName}.`);
  }, [notify]);

  const handleLogout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Always clear local state
    }
    setUser(null);
    setExpiresAtMs(null);
    setShowExpiryWarning(false);
    setLoginNotice('');
  }, []);

  const sendHeartbeat = useCallback(async () => {
    try {
      const res = await apiRequest<{ session: { expiresAt: string } }>('/api/auth/heartbeat', { method: 'POST' });
      setExpiresAtMs(new Date(res.session.expiresAt).getTime());
      setShowExpiryWarning(false);
      lastHeartbeatRef.current = Date.now();
    } catch {
      // 401 listener handles redirect to login
    }
  }, []);

  // Track real user activity & heartbeat (debounced every 60s on genuine interaction only)
  useEffect(() => {
    if (!user) return;
    const onActivity = () => {
      const now = Date.now();
      lastUserActivityRef.current = now;
      if (now - lastHeartbeatRef.current > 60_000 && !showExpiryWarning) {
        sendHeartbeat();
      }
    };
    const events: (keyof WindowEventMap)[] = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    return () => events.forEach((ev) => window.removeEventListener(ev, onActivity));
  }, [user, showExpiryWarning, sendHeartbeat]);

  // Countdown tick + silent server poll to detect forced logout or backend expiration
  useEffect(() => {
    if (!user || !expiresAtMs) {
      setRemainingSeconds(null);
      return;
    }
    const tick = window.setInterval(() => {
      const secs = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      setRemainingSeconds(secs);
      if (secs <= warningMinutes * 60 && secs > 0) {
        setShowExpiryWarning(true);
      }
      if (secs === 0) {
        // Verify with server (never extends activity)
        apiRequest('/api/auth/me?poll=1', { isPoll: true }).catch(() => {
          setUser(null);
          setExpiresAtMs(null);
          setShowExpiryWarning(false);
          setLoginNotice('You were automatically signed out after 15 minutes of inactivity.');
        });
      }
    }, 1000);

    const poll = window.setInterval(() => {
      apiRequest<AuthSuccessPayload>('/api/auth/me?poll=1', { isPoll: true })
        .then((me) => {
          setExpiresAtMs(new Date(me.session.expiresAt).getTime());
          setUser(me.user);
        })
        .catch(() => {
          setUser(null);
          setExpiresAtMs(null);
          setShowExpiryWarning(false);
          setLoginNotice('Your session expired or was terminated by an administrator.');
        });
    }, 30_000);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [user, expiresAtMs, warningMinutes]);

  const computeBreadcrumbs = (): string[] => {
    if (route === 'dashboard') return ['Home', 'Dashboard'];
    if (route === 'composition') {
      if (selectedComposition) {
        const meta = COMPOSITION_META.find((m) => m.type === selectedComposition);
        return ['Home', 'Product Code', 'Composition', meta?.title || selectedComposition];
      }
      return ['Home', 'Product Code', 'Composition'];
    }
    if (route === 'quality_creation') return ['Home', 'Product Code', 'Quality Creation / Updation'];
    if (route === 'quality_approval') return ['Home', 'Product Code', 'Quality Approval'];
    if (route === 'buyer_description') return ['Home', 'Purchase', 'Quality Buyer Description'];
    if (route === 'reports') return ['Home', 'Reports & Export'];
    if (route === 'users_roles') return ['Home', 'Security', 'Users & Roles'];
    if (route === 'sessions') return ['Home', 'Security', 'Active Sessions'];
    if (route === 'audit_logs') return ['Home', 'Security', 'Audit & Login History'];
    return ['Home', 'Settings'];
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F1F5F9] dark:bg-[#0B1120]">
        <div className="text-sm text-[#334155] dark:text-[#CBD5E1]">Loading Velora 2.0...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginView
          needsSetup={needsSetup}
          organizationName={organizationName}
          noticeMessage={loginNotice}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onAuthenticated={handleAuthenticated}
        />
        <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  const renderRoute = () => {
    if (!can(user, route, 'access')) {
      return (
        <EmptyState
          title="Access restricted"
          description="Your account does not have permission to view this module. Contact your administrator if you need access."
          action={
            <button type="button" onClick={() => setRoute('dashboard')} className={btnPrimaryCls}>
              Return to Dashboard
            </button>
          }
        />
      );
    }

    switch (route) {
      case 'dashboard':
        return (
          <DashboardView
            user={user}
            onNavigate={(r) => {
              if (r === 'composition') setSelectedComposition(null);
              setRoute(r);
            }}
            onOpenComposition={(t) => {
              setSelectedComposition(t);
              setRoute('composition');
            }}
            onOpenApproval={(id) => {
              setPendingApprovalId(id);
              setRoute('quality_approval');
            }}
          />
        );
      case 'composition':
        return (
          <CompositionView
            user={user}
            selectedType={selectedComposition}
            onSelectType={setSelectedComposition}
            onNotify={notify}
          />
        );
      case 'quality_creation':
        return <QualityCreationView user={user} onNotify={notify} />;
      case 'quality_approval':
        return (
          <QualityApprovalView
            user={user}
            initialQualityId={pendingApprovalId}
            onClearInitial={() => setPendingApprovalId(null)}
            onNotify={notify}
          />
        );
      case 'buyer_description':
        return <BuyerDescriptionView user={user} onNotify={notify} />;
      case 'reports':
        return <ReportsView user={user} />;
      case 'users_roles':
        return <UsersRolesView user={user} onNotify={notify} />;
      case 'sessions':
        return <SessionsView user={user} onNotify={notify} />;
      case 'audit_logs':
        return <AuditLogsView user={user} />;
      case 'settings':
        return <SettingsView user={user} onNotify={notify} />;
    }
  };

  return (
    <>
      <AppShell
        user={user}
        route={route}
        breadcrumbs={computeBreadcrumbs()}
        darkMode={darkMode}
        remainingSeconds={remainingSeconds}
        onNavigate={(next) => {
          if (next === 'composition') setSelectedComposition(null);
          setRoute(next);
          if (Date.now() - lastHeartbeatRef.current > 30_000) {
            sendHeartbeat();
          }
        }}
        onToggleDark={() => setDarkMode((d) => !d)}
        onLogout={handleLogout}
        onNotify={notify}
      >
        {renderRoute()}
      </AppShell>

      <Modal
        open={showExpiryWarning}
        onClose={() => setShowExpiryWarning(false)}
        title="Session Expiring Soon"
        description="For security, inactive sessions are automatically signed out on the server."
        size="sm"
      >
        <p className="text-sm text-[#374151] dark:text-[#CBD5E1]">
          Your session will expire in{' '}
          <span className="font-mono font-semibold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
            {remainingSeconds ?? 0}s
          </span>{' '}
          due to inactivity. Would you like to remain signed in?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={handleLogout} className={btnSecondaryCls}>
            Sign Out
          </button>
          <button type="button" onClick={sendHeartbeat} className={btnPrimaryCls}>
            Stay Signed In
          </button>
        </div>
      </Modal>

      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </>
  );
}
