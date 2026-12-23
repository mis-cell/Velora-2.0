import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Moon, Sun, User } from 'lucide-react';
import type { SafeUser } from '../../../shared/types.ts';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { btnPrimaryCls, inputCls, labelCls, VeloraMark } from '../ui/Primitives.tsx';

export interface AuthSuccessPayload {
  user: SafeUser;
  session: {
    id: string;
    expiresAt: string;
    lastActivityAt: string;
  };
  timeoutMinutes: number;
  warningMinutes: number;
}

export function LoginView({
  needsSetup,
  organizationName,
  noticeMessage,
  darkMode,
  onToggleDark,
  onAuthenticated,
}: {
  needsSetup: boolean;
  organizationName: string;
  noticeMessage?: string;
  darkMode: boolean;
  onToggleDark: () => void;
  onAuthenticated: (payload: AuthSuccessPayload) => void;
}) {
  const [mode, setMode] = useState<'login' | 'setup'>(needsSetup ? 'setup' : 'login');
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'setup') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'setup') {
        const res = await apiRequest<AuthSuccessPayload>('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({ username, fullName, email, password }),
        });
        onAuthenticated(res);
      } else {
        const res = await apiRequest<AuthSuccessPayload>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        onAuthenticated(res);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F7F8FA] dark:bg-[#0D1117]">
      {/* Architectural Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[44%] xl:w-[46%] flex-col justify-between p-12 bg-[#11161D] text-[#F1F5F9] relative overflow-hidden">
        {/* Subtle geometric textile weave motif */}
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.07] pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <pattern id="weave" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M0 12H48M0 36H48M12 0V48M36 0V48" stroke="#FFFFFF" strokeWidth="1" />
              <rect x="8" y="8" width="8" height="8" fill="#A61C24" />
              <rect x="32" y="32" width="8" height="8" fill="#A61C24" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#weave)" />
        </svg>

        <div className="relative z-10 flex items-center gap-3">
          <VeloraMark className="w-9 h-9" />
          <span className="font-display text-xl font-bold tracking-tight text-white">Velora 2.0</span>
        </div>

        <div className="relative z-10 max-w-md">
          <p className="text-xs font-medium tracking-wide text-[#E04F58] mb-3">
            {organizationName}
          </p>
          <h1 className="font-display text-3xl xl:text-4xl font-semibold leading-tight text-white" style={{ textWrap: 'balance' }}>
            Precision Quality & Composition Control
          </h1>
        </div>

        <div className="relative z-10" />
      </div>

      {/* Right Form Panel */}
      <div className="flex-1 flex flex-col">
        <div className="flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5 lg:hidden">
            <VeloraMark className="w-7 h-7" />
            <span className="font-display text-base font-bold text-[#111827] dark:text-[#F1F5F9]">Velora 2.0</span>
          </div>
          <div className="ml-auto">
            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 rounded-md border border-[#E2E6EC] dark:border-[#2B323D] bg-white dark:bg-[#161B22] text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#222832] transition-colors"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center px-6 pb-12">
          <div className="w-full max-w-[400px]">
            <div className="mb-7">
              <h2 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
                {mode === 'setup' ? 'Initial Administrator Setup' : 'Sign in to Velora 2.0'}
              </h2>
              <p className="mt-1.5 text-sm text-[#5B6472] dark:text-[#9AA4B2]">
                {mode === 'setup'
                  ? 'Create the first Super Administrator account. This one-time setup locks automatically once claimed.'
                  : 'Enter your individual account credentials to access authorized modules.'}
              </p>
            </div>

            {noticeMessage && (
              <div className="mb-5 px-3.5 py-2.5 rounded-md bg-[#FEF3C7] dark:bg-[#451A03]/40 border border-[#F59E0B]/40 text-xs text-[#92400E] dark:text-[#FCD34D]">
                {noticeMessage}
              </div>
            )}

            {error && (
              <div
                className="mb-5 px-3.5 py-2.5 rounded-md bg-[#FEE2E2] dark:bg-[#450A0A]/50 border border-[#DC2626]/30 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="auth-username" className={labelCls}>Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#8A94A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={mode === 'setup' ? 'e.g. admin' : 'Enter your username'}
                    className={`${inputCls} pl-9`}
                  />
                </div>
              </div>

              {mode === 'setup' && (
                <>
                  <div>
                    <label htmlFor="auth-fullname" className={labelCls}>Full Name</label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Abinash Dash"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-email" className={labelCls}>Email Address</label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@company.com"
                      className={inputCls}
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-password" className={labelCls}>Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8A94A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'setup' ? 'Minimum 8 characters' : 'Enter your password'}
                    className={`${inputCls} pl-9 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8A94A3] hover:text-[#374151] dark:hover:text-[#F1F5F9]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'setup' && (
                <div>
                  <label htmlFor="auth-confirm" className={labelCls}>Confirm Password</label>
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={inputCls}
                  />
                </div>
              )}

              <button type="submit" disabled={submitting} className={`${btnPrimaryCls} w-full py-2.5 text-sm`}>
                {submitting
                  ? mode === 'setup'
                    ? 'Creating Administrator...'
                    : 'Signing in...'
                  : mode === 'setup'
                    ? 'Claim Admin & Continue'
                    : 'Sign In'}
              </button>
            </form>

            {!needsSetup && mode === 'setup' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="mt-4 text-xs text-[#A61C24] hover:underline"
              >
                Back to sign in
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
