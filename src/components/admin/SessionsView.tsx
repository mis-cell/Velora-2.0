import { useCallback, useEffect, useMemo, useState } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import type { ActiveSessionInfo, SafeUser } from '../../../shared/types.ts';
import { apiRequest, can, formatDateTime } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar } from '../ui/ModuleFilterBar.tsx';
import { btnDangerCls, btnSecondaryCls, ConfirmDialog, EmptyState } from '../ui/Primitives.tsx';

export function SessionsView({
  user,
  onNotify,
}: {
  user: SafeUser;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [timeoutMinutes, setTimeoutMinutes] = useState(15);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<ActiveSessionInfo | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const canManage = can(user, 'sessions', 'manage');

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ sessions: ActiveSessionInfo[]; timeoutMinutes: number }>('/api/admin/sessions');
      setSessions(res.sessions);
      setTimeoutMinutes(res.timeoutMinutes);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load active sessions.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const handleTerminate = async () => {
    if (!target) return;
    try {
      await apiRequest(`/api/admin/sessions/${target.id}/terminate`, { method: 'POST' });
      onNotify('success', `Terminated session for ${target.username}.`);
      setTarget(null);
      await fetchSessions();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to terminate session.');
      setTarget(null);
    }
  };

  const filteredSessions = useMemo(() => {
    const s = search.trim().toLowerCase();
    return sessions.filter((sess) => {
      if (typeFilter === 'current' && !sess.isCurrent) return false;
      if (typeFilter === 'other' && sess.isCurrent) return false;
      if (!matchesDateRange(sess.createdAt, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        sess.username.toLowerCase().includes(s) ||
        sess.fullName.toLowerCase().includes(s) ||
        sess.ipAddress.toLowerCase().includes(s) ||
        sess.userAgent.toLowerCase().includes(s)
      );
    });
  }, [sessions, search, typeFilter, fromDate, toDate]);

  const handleDownloadCsv = () => {
    downloadCsv(
      `velora-active-sessions-${todayFileStamp()}.csv`,
      ['Username', 'Full Name', 'Current', 'IP Address', 'Client', 'Signed In', 'Last Activity', 'Expires At'],
      filteredSessions.map((s) => [
        s.username,
        s.fullName,
        s.isCurrent ? 'Yes' : 'No',
        s.ipAddress,
        s.userAgent,
        s.createdAt,
        s.lastActivityAt,
        s.expiresAt,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            Active User Sessions
          </h1>
          <p className="mt-0.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
            Strict single active session per user · Backend-enforced {timeoutMinutes}-minute inactivity timeout.
          </p>
        </div>
        <button type="button" onClick={fetchSessions} className={btnSecondaryCls}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <ModuleFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search username, full name, IP, client..."
        qualityValue={typeFilter}
        onQualityChange={setTypeFilter}
        qualityLabel="All Sessions"
        qualityOptions={[
          { value: 'current', label: 'Current Session' },
          { value: 'other', label: 'Other Sessions' },
        ]}
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        onDownloadCsv={handleDownloadCsv}
        csvDisabled={filteredSessions.length === 0}
        resultCount={filteredSessions.length}
      />

      {loading ? (
        <div className="py-12 text-center text-xs text-[#334155]">Loading active sessions...</div>
      ) : filteredSessions.length === 0 ? (
        <EmptyState title="No active sessions" description="Authenticated user sessions matching your filter appear here while active." />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">User</th>
                  <th className="px-4 py-2.5 font-medium">IP Address</th>
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Signed In</th>
                  <th className="px-4 py-2.5 font-medium">Last Activity</th>
                  <th className="px-4 py-2.5 font-medium">Expires At</th>
                  {canManage && <th className="px-4 py-2.5 font-medium text-right">Control</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {filteredSessions.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-mono font-semibold">{s.username}</span>
                      <span className="text-[#334155] dark:text-[#CBD5E1] ml-2">
                        {s.fullName}{s.isCurrent ? ' (Current)' : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{s.ipAddress}</td>
                    <td className="px-4 py-3 max-w-xs truncate text-[#334155] dark:text-[#CBD5E1]" title={s.userAgent}>{s.userAgent}</td>
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">{formatDateTime(s.createdAt)}</td>
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">{formatDateTime(s.lastActivityAt)}</td>
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">{formatDateTime(s.expiresAt)}</td>
                    {canManage && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={Boolean(s.isCurrent)}
                          onClick={() => setTarget(s)}
                          className={`${btnDangerCls} py-1.5 px-2.5`}
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Force Logout</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(target)}
        title="Force Logout Session"
        message={`Terminate active session for "${target?.username}"? They will be signed out immediately and allowed to log in again.`}
        confirmLabel="Terminate Session"
        destructive
        onConfirm={handleTerminate}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}
