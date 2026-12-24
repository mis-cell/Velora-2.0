import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Moon, Sun, User } from 'lucide-react';
import type { SafeUser } from '../../../shared/types.ts';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { VeloraMark } from '../ui/Primitives.tsx';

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

const HERO_IMAGE_URL = '/src/assets/images/velora_jute_textile_hero_1798092993641.jpg';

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
  const [heroError, setHeroError] = useState(false);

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

  const authInputCls =
    'w-full h-11 px-3.5 text-[14px] rounded-lg bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F8FAFC] placeholder-[#64748B] dark:placeholder-[#94A3B8] focus:bg-white dark:focus:bg-[#0F172A] focus:border-[#A61C24] dark:focus:border-[#F87171] transition-colors';

  const authLabelCls =
    'block text-[13px] font-semibold text-[#1E293B] dark:text-[#E2E8F0] mb-1.5';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F1F5F9] dark:bg-[#0B1120]">
      {/* Left Editorial Photography Brand Panel */}
      <div className="hidden lg:flex lg:w-[48%] xl:w-[50%] relative overflow-hidden bg-[#0F172A]">
        {!heroError ? (
          <img
            src={HERO_IMAGE_URL}
            alt="Woven natural jute hessian fabric rolls on a modern textile loom"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#3B0F14]"
          />
        )}

        {/* Measured multi-stop contrast scrim for razor-sharp white text */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#090D16]/95 via-[#090D16]/40 to-[#090D16]/60"
        />

        <div className="relative z-10 flex flex-col justify-between w-full h-full p-10 xl:p-14">
          <div className="flex items-center gap-3">
            <VeloraMark className="w-10 h-10 shrink-0 shadow-lg" />
            <span className="font-display text-2xl font-bold tracking-tight text-white">
              Velora 2.0
            </span>
          </div>

          <div className="max-w-lg">
            <p className="text-[13px] font-semibold tracking-wide text-[#FCA5A5] mb-3">
              {organizationName}
            </p>
            <h1
              className="font-display text-4xl xl:text-[44px] font-bold leading-[1.12] text-white drop-shadow-sm"
              style={{ textWrap: 'balance' }}
            >
              Precision Quality & Composition Control
            </h1>
          </div>
        </div>
      </div>

      {/* Right Sign-In Surface */}
      <div className="flex-1 flex flex-col min-h-screen">
        <div className="flex items-center justify-between px-6 sm:px-8 py-5">
          <div className="flex items-center gap-2.5 lg:hidden">
            <VeloraMark className="w-8 h-8 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              Velora 2.0
            </span>
          </div>
          <div className="ml-auto">
            <button
              type="button"
              onClick={onToggleDark}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#111827] text-[13px] font-medium text-[#1E293B] dark:text-[#E2E8F0] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center px-5 sm:px-8 pb-8">
          <div className="w-full max-w-[440px] bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-xl shadow-sm p-7 sm:p-10">
            <div className="mb-7">
              <div className="flex items-center gap-2.5 mb-4">
                <VeloraMark className="w-8 h-8 shrink-0" />
                <span className="text-[13px] font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                  {organizationName}
                </span>
              </div>
              <h2 className="font-display text-[26px] leading-tight font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {mode === 'setup' ? 'Initial Administrator Setup' : 'Sign in to Velora 2.0'}
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
                {mode === 'setup'
                  ? 'Create the first Super Administrator account to unlock the workspace.'
                  : 'Enter your individual account credentials to continue.'}
              </p>
            </div>

            {noticeMessage && (
              <div className="mb-5 px-4 py-3 rounded-lg bg-[#FEF3C7] dark:bg-[#451A03]/50 border border-[#F59E0B]/50 text-[13px] font-medium text-[#92400E] dark:text-[#FDE68A]">
                {noticeMessage}
              </div>
            )}

            {error && (
              <div
                className="mb-5 px-4 py-3 rounded-lg bg-[#FEE2E2] dark:bg-[#450A0A]/60 border border-[#DC2626]/40 text-[13px] font-medium text-[#991B1B] dark:text-[#FCA5A5]"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label htmlFor="auth-username" className={authLabelCls}>
                  Username
                </label>
                <div className="relative">
                  <User className="w-[18px] h-[18px] text-[#475569] dark:text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={mode === 'setup' ? 'e.g. admin' : 'Enter your username'}
                    className={`${authInputCls} pl-10`}
                  />
                </div>
              </div>

              {mode === 'setup' && (
                <>
                  <div>
                    <label htmlFor="auth-fullname" className={authLabelCls}>
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Abinash Dash"
                      className={authInputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-email" className={authLabelCls}>
                      Email Address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@company.com"
                      className={authInputCls}
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-password" className={authLabelCls}>
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-[18px] h-[18px] text-[#475569] dark:text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'setup' ? 'Minimum 8 characters' : 'Enter your password'}
                    className={`${authInputCls} pl-10 pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#E2E8F0]/60 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC] dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                  </button>
                </div>
              </div>

              {mode === 'setup' && (
                <div>
                  <label htmlFor="auth-confirm" className={authLabelCls}>
                    Confirm Password
                  </label>
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={authInputCls}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 inline-flex items-center justify-center rounded-lg bg-[#A61C24] hover:bg-[#88161D] active:bg-[#731218] text-white text-[14px] font-semibold transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
              >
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
                className="mt-5 text-[13px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:underline cursor-pointer"
              >
                Back to sign in
              </button>
            )}
          </div>
        </div>

        <footer className="px-6 py-4 text-center text-[12px] font-medium text-[#475569] dark:text-[#94A3B8]">
          © {new Date().getFullYear()} {organizationName}
        </footer>
      </div>
    </div>
  );
}
