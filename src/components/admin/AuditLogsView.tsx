import { useCallback, useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { APP_MODULES, type AuditLogEntry, type LoginHistoryEntry, type SafeUser } from '../../../shared/types.ts';
import { apiRequest, can, downloadExport, formatDateTime } from '../../lib/api.ts';
import { btnSecondaryCls, inputCls, StatusLabel } from '../ui/Primitives.tsx';

export function AuditLogsView({ user }: { user: SafeUser }) {
  const [tab, setTab] = useState<'audit' | 'login'>('audit');
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [outcomeFilter, setOutcomeFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const canExport = can(user, 'audit_logs', 'export');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'audit') {
        const res = await apiRequest<{ records: AuditLogEntry[] }>(
          `/api/admin/audit-logs?module=${encodeURIComponent(moduleFilter)}&search=${encodeURIComponent(search)}`
        );
        setAuditLogs(res.records);
      } else {
        const res = await apiRequest<{ records: LoginHistoryEntry[] }>(
          `/api/admin/login-history?outcome=${encodeURIComponent(outcomeFilter)}`
        );
        setLoginHistory(res.records);
      }
    } finally {
      setLoading(false);
    }
  }, [tab, moduleFilter, search, outcomeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
        <div className="flex items-center gap-2">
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
          {canExport && tab === 'audit' && (
            <button type="button" onClick={() => downloadExport('audit-logs', 'csv')} className={btnSecondaryCls}>
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {tab === 'audit' ? (
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search user, action, ref, or details..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inputCls} pl-9`}
            />
          </div>
          <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className={`${inputCls} sm:w-52`}>
            <option value="all">All Modules</option>
            <option value="auth">Authentication</option>
            {APP_MODULES.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </div>
      ) : (
        <select value={outcomeFilter} onChange={(e) => setOutcomeFilter(e.target.value)} className={`${inputCls} max-w-xs`}>
          <option value="all">All Outcomes</option>
          <option value="SUCCESS">Success</option>
          <option value="FAILED">Failed</option>
          <option value="DUPLICATE_BLOCKED">Duplicate Blocked</option>
          <option value="LOCKED">Locked</option>
          <option value="LOGOUT">Logout</option>
          <option value="TIMEOUT">Timeout</option>
          <option value="FORCED_LOGOUT">Forced Logout</option>
        </select>
      )}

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
                ) : auditLogs.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-[#334155]">No audit events match your filter.</td></tr>
                ) : (
                  auditLogs.map((l) => (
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
                ) : loginHistory.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-[#334155]">No authentication events recorded.</td></tr>
                ) : (
                  loginHistory.map((h) => (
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
