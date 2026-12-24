import { useCallback, useEffect, useMemo, useState } from 'react';
import { APP_MODULES, type AuditLogEntry, type LoginHistoryEntry, type SafeUser } from '../../../shared/types.ts';
import { apiRequest, formatDateTime } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar } from '../ui/ModuleFilterBar.tsx';
import { StatusLabel } from '../ui/Primitives.tsx';

export function AuditLogsView({ user: _user }: { user: SafeUser }) {
  const [tab, setTab] = useState<'audit' | 'login'>('audit');
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [outcomeFilter, setOutcomeFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'audit') {
        const res = await apiRequest<{ records: AuditLogEntry[] }>('/api/admin/audit-logs?module=all');
        setAuditLogs(res.records);
      } else {
        const res = await apiRequest<{ records: LoginHistoryEntry[] }>('/api/admin/login-history?outcome=all');
        setLoginHistory(res.records);
      }
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    setSearch('');
    setFromDate('');
    setToDate('');
  }, [tab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const moduleOptions = useMemo(
    () => [
      { value: 'auth', label: 'Authentication' },
      ...APP_MODULES.map((m) => ({ value: m.key, label: m.label })),
    ],
    []
  );

  const outcomeOptions = useMemo(
    () => [
      { value: 'SUCCESS', label: 'Success' },
      { value: 'FAILED', label: 'Failed' },
      { value: 'DUPLICATE_BLOCKED', label: 'Duplicate Blocked' },
      { value: 'LOCKED', label: 'Locked' },
      { value: 'LOGOUT', label: 'Logout' },
      { value: 'TIMEOUT', label: 'Timeout' },
      { value: 'FORCED_LOGOUT', label: 'Forced Logout' },
    ],
    []
  );

  const filteredAuditLogs = useMemo(() => {
    const s = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (moduleFilter !== 'all' && l.module !== moduleFilter) return false;
      if (!matchesDateRange(l.timestamp, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        l.username.toLowerCase().includes(s) ||
        l.module.toLowerCase().includes(s) ||
        l.action.toLowerCase().includes(s) ||
        l.recordRef.toLowerCase().includes(s) ||
        l.details.toLowerCase().includes(s) ||
        l.ipAddress.toLowerCase().includes(s)
      );
    });
  }, [auditLogs, search, moduleFilter, fromDate, toDate]);

  const filteredLoginHistory = useMemo(() => {
    const s = search.trim().toLowerCase();
    return loginHistory.filter((h) => {
      if (outcomeFilter !== 'all' && h.outcome !== outcomeFilter) return false;
      if (!matchesDateRange(h.timestamp, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        h.username.toLowerCase().includes(s) ||
        h.outcome.toLowerCase().includes(s) ||
        h.reason.toLowerCase().includes(s) ||
        h.ipAddress.toLowerCase().includes(s)
      );
    });
  }, [loginHistory, search, outcomeFilter, fromDate, toDate]);

  const handleDownloadCsv = () => {
    const stamp = todayFileStamp();
    if (tab === 'audit') {
      downloadCsv(
        `velora-audit-logs-${stamp}.csv`,
        ['Timestamp', 'User', 'Module', 'Action', 'Reference', 'Details', 'IP Address'],
        filteredAuditLogs.map((l) => [
          l.timestamp,
          l.username,
          l.module,
          l.action,
          l.recordRef,
          l.details,
          l.ipAddress,
        ])
      );
    } else {
      downloadCsv(
        `velora-login-history-${stamp}.csv`,
        ['Timestamp', 'Username', 'Outcome', 'Reason', 'IP Address'],
        filteredLoginHistory.map((h) => [
          h.timestamp,
          h.username,
          h.outcome,
          h.reason,
          h.ipAddress,
        ])
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            Audit & Login History
          </h1>
          <p className="mt-0.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
            Tamper-resistant record of authentication events, duplicate login attempts, RBAC changes, and master data operations.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#EAECEF] dark:bg-[#1E293B] rounded-md">
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
              tab === 'audit' ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-[#F1F5F9] shadow-xs' : 'text-[#334155] dark:text-[#CBD5E1]'
            }`}
          >
            Audit Trail
          </button>
          <button
            type="button"
            onClick={() => setTab('login')}
            className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
              tab === 'login' ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-[#F1F5F9] shadow-xs' : 'text-[#334155] dark:text-[#CBD5E1]'
            }`}
          >
            Login History
          </button>
        </div>
      </div>

      <ModuleFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={tab === 'audit' ? 'Search user, action, ref, details, IP...' : 'Search username, outcome, reason, IP...'}
        qualityValue={tab === 'audit' ? moduleFilter : outcomeFilter}
        onQualityChange={tab === 'audit' ? setModuleFilter : setOutcomeFilter}
        qualityLabel={tab === 'audit' ? 'All Modules' : 'All Outcomes'}
        qualityOptions={tab === 'audit' ? moduleOptions : outcomeOptions}
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        onDownloadCsv={handleDownloadCsv}
        csvDisabled={tab === 'audit' ? filteredAuditLogs.length === 0 : filteredLoginHistory.length === 0}
        resultCount={tab === 'audit' ? filteredAuditLogs.length : filteredLoginHistory.length}
      />

      <div className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'audit' ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium">User</th>
                  <th className="px-4 py-2.5 font-medium">Module</th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Reference</th>
                  <th className="px-4 py-2.5 font-medium">Details</th>
                  <th className="px-4 py-2.5 font-medium">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {loading ? (
                  <tr><td colSpan={7} className="p-8 text-center text-[#334155]">Loading audit trail...</td></tr>
                ) : filteredAuditLogs.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-[#334155] dark:text-[#CBD5E1]">No audit events match your filter.</td></tr>
                ) : (
                  filteredAuditLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]">
                      <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">{formatDateTime(l.timestamp)}</td>
                      <td className="px-4 py-2.5 font-mono font-medium whitespace-nowrap">{l.username}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">{l.module}</td>
                      <td className="px-4 py-2.5 font-mono text-[12.5px] whitespace-nowrap">{l.action}</td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">{l.recordRef}</td>
                      <td className="px-4 py-2.5 max-w-md">{l.details}</td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap text-[#334155] dark:text-[#CBD5E1]">{l.ipAddress}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium">Username</th>
                  <th className="px-4 py-2.5 font-medium">Outcome</th>
                  <th className="px-4 py-2.5 font-medium">Reason</th>
                  <th className="px-4 py-2.5 font-medium">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {loading ? (
                  <tr><td colSpan={5} className="p-8 text-center text-[#334155]">Loading login history...</td></tr>
                ) : filteredLoginHistory.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-[#334155] dark:text-[#CBD5E1]">No authentication events match your filter.</td></tr>
                ) : (
                  filteredLoginHistory.map((h) => (
                    <tr key={h.id} className="hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]">
                      <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">{formatDateTime(h.timestamp)}</td>
                      <td className="px-4 py-2.5 font-mono font-medium whitespace-nowrap">{h.username}</td>
                      <td className="px-4 py-2.5"><StatusLabel status={h.outcome} /></td>
                      <td className="px-4 py-2.5">{h.reason}</td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap text-[#334155] dark:text-[#CBD5E1]">{h.ipAddress}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
