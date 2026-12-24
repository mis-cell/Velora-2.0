import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, CheckSquare, FilePlus2, Layers } from 'lucide-react';
import type {
  AuditLogEntry,
  CompositionSummaryItem,
  CompositionType,
  QualityRecord,
  SafeUser,
} from '../../../shared/types.ts';
import { apiRequest, can, formatDateTime } from '../../lib/api.ts';
import type { NavRoute } from '../layout/AppShell.tsx';
import { btnPrimaryCls, btnSecondaryCls, EmptyState, StatusLabel } from '../ui/Primitives.tsx';

interface DashboardData {
  metrics: {
    totalQualities: number;
    approvedQualities: number;
    pendingQualities: number;
    rejectedQualities: number;
    totalCompositions: number;
    activeCompositions: number;
    activeUsers: number;
    activeSessions?: number;
  };
  compositionSummary: CompositionSummaryItem[];
  pendingQueue: QualityRecord[];
  endProductBreakdown: { name: string; count: number }[];
  recentActivity: AuditLogEntry[];
  organizationName: string;
  plantLocation: string;
}

export function DashboardView({
  user,
  onNavigate,
  onOpenComposition,
  onOpenApproval,
}: {
  user: SafeUser;
  onNavigate: (route: NavRoute) => void;
  onOpenComposition: (type: CompositionType) => void;
  onOpenApproval: (qualityId: string) => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<DashboardData>('/api/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-64 bg-[#CBD5E1]/70 dark:bg-[#1E293B] rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        title="Dashboard unavailable"
        description={error || 'Unable to retrieve operational summary.'}
      />
    );
  }

  const maxProductCount = Math.max(1, ...data.endProductBreakdown.map((i) => i.count));
  const totalProductCount = Math.max(
    1,
    data.endProductBreakdown.reduce((sum, item) => sum + item.count, 0)
  );

  return (
    <div className="space-y-7">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-1">
        <div>
          <p className="text-[13px] font-medium text-[#475569] dark:text-[#CBD5E1]">
            {data.organizationName} · {data.plantLocation}
          </p>
          <h1 className="mt-1 font-display text-[26px] sm:text-[28px] leading-tight font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Operations Overview
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {can(user, 'composition', 'access') && (
            <button type="button" onClick={() => onNavigate('composition')} className={btnSecondaryCls}>
              <Layers className="w-4 h-4" />
              <span>Compositions</span>
            </button>
          )}
          {can(user, 'quality_creation', 'create') && (
            <button type="button" onClick={() => onNavigate('quality_creation')} className={btnPrimaryCls}>
              <FilePlus2 className="w-4 h-4" />
              <span>New Quality</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => can(user, 'quality_creation', 'access') && onNavigate('quality_creation')}
          className="text-left p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] hover:border-[#94A3B8] dark:hover:border-[#475569] rounded-lg transition-colors cursor-pointer"
        >
          <p className="text-[13px] font-semibold text-[#475569] dark:text-[#CBD5E1]">Total Qualities</p>
          <p className="mt-2.5 font-mono text-3xl font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
            {data.metrics.totalQualities}
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#94A3B8] tabular-nums">
            {data.metrics.approvedQualities} approved · {data.metrics.rejectedQualities} rejected
          </p>
        </button>

        <button
          type="button"
          onClick={() => can(user, 'quality_approval', 'access') && onNavigate('quality_approval')}
          className="text-left p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] hover:border-[#D97706]/60 dark:hover:border-[#FBBF24]/50 rounded-lg transition-colors cursor-pointer"
        >
          <p className="text-[13px] font-semibold text-[#475569] dark:text-[#CBD5E1]">Pending Approval</p>
          <p className="mt-2.5 font-mono text-3xl font-bold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
            {data.metrics.pendingQualities}
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#94A3B8]">
            {data.metrics.pendingQualities > 0 ? 'Awaiting quality review' : 'All queues cleared'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => can(user, 'composition', 'access') && onNavigate('composition')}
          className="text-left p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] hover:border-[#94A3B8] dark:hover:border-[#475569] rounded-lg transition-colors cursor-pointer"
        >
          <p className="text-[13px] font-semibold text-[#475569] dark:text-[#CBD5E1]">Composition Records</p>
          <p className="mt-2.5 font-mono text-3xl font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
            {data.metrics.activeCompositions}
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#94A3B8] tabular-nums">
            active of {data.metrics.totalCompositions} total across 12 masters
          </p>
        </button>

        <button
          type="button"
          onClick={() => can(user, 'sessions', 'access') && onNavigate('sessions')}
          className="text-left p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] hover:border-[#94A3B8] dark:hover:border-[#475569] rounded-lg transition-colors cursor-pointer"
        >
          <p className="text-[13px] font-semibold text-[#475569] dark:text-[#CBD5E1]">
            {data.metrics.activeSessions !== undefined ? 'Active Sessions' : 'Active Accounts'}
          </p>
          <p className="mt-2.5 font-mono text-3xl font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
            {data.metrics.activeSessions !== undefined ? data.metrics.activeSessions : data.metrics.activeUsers}
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#94A3B8] tabular-nums">
            {data.metrics.activeUsers} active user accounts
          </p>
        </button>
      </div>

      {/* Pending Queue + End Product Breakdown (aligned cleanly with items-start — no empty vertical voids) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <section className="xl:col-span-2 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#CBD5E1] dark:border-[#243041]">
            <div className="flex items-center gap-2.5">
              <CheckSquare className="w-4 h-4 text-[#A61C24] dark:text-[#F87171]" />
              <h2 className="text-[15px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Pending Quality Approvals
              </h2>
            </div>
            {can(user, 'quality_approval', 'read') && (
              <button
                type="button"
                onClick={() => onNavigate('quality_approval')}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>Open Queue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
          {data.pendingQueue.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#475569] dark:text-[#CBD5E1]">
              No quality specifications are currently pending approval.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13.5px]">
                <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                  <tr>
                    <th className="px-5 py-3 font-semibold whitespace-nowrap">Code</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">Group</th>
                    <th className="px-4 py-3 font-semibold">Quality Name</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">Status</th>
                    <th className="px-5 py-3 font-semibold text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                  {data.pendingQueue.map((q) => (
                    <tr key={q.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums whitespace-nowrap">
                        {q.qualityCode}
                      </td>
                      <td className="px-4 py-3.5 text-[#1E293B] dark:text-[#E2E8F0] whitespace-nowrap">
                        {q.qualityGroup}
                      </td>
                      <td className="px-4 py-3.5 text-[#0F172A] dark:text-[#F1F5F9] font-medium leading-snug">
                        {q.qualityNameCgs}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusLabel status={q.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {can(user, 'quality_approval', 'read') ? (
                          <button
                            type="button"
                            onClick={() => onOpenApproval(q.id)}
                            className="inline-flex items-center px-3 py-1.5 rounded-md border border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#A61C24]/20 text-[13px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEE2E2] dark:hover:bg-[#A61C24]/35 transition-colors cursor-pointer"
                          >
                            Review
                          </button>
                        ) : (
                          <span className="text-[#64748B]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg p-5">
          <h2 className="text-[15px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">Qualities by End Product</h2>
          <p className="mt-1 text-[13px] text-[#475569] dark:text-[#CBD5E1]">
            Distribution across active product categories
          </p>
          <div className="mt-5 space-y-4">
            {data.endProductBreakdown.map((item) => {
              const pct = Math.round((item.count / totalProductCount) * 100);
              return (
                <div key={item.name}>
                  <div className="flex items-center justify-between text-[13.5px] mb-1.5">
                    <span className="text-[#0F172A] dark:text-[#F1F5F9] font-semibold">{item.name}</span>
                    <span className="font-mono tabular-nums text-[#334155] dark:text-[#CBD5E1] font-medium">
                      {item.count} <span className="text-[#64748B] dark:text-[#94A3B8]">· {pct}%</span>
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#A61C24] dark:bg-[#E04F58]"
                      style={{ width: `${Math.round((item.count / maxProductCount) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* 12 Composition Master Counts */}
      {can(user, 'composition', 'read') && (
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-4">
            <h2 className="text-[16px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">Composition Masters</h2>
            <span className="text-[13px] font-medium text-[#475569] dark:text-[#CBD5E1]">
              Select any master card to view or update entries
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {data.compositionSummary.map((item) => {
              const pct = item.total > 0 ? Math.round((item.active / item.total) * 100) : 0;
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => onOpenComposition(item.type)}
                  className="group text-left p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] hover:border-[#A61C24] dark:hover:border-[#F87171] rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[#0F172A] dark:text-[#F8FAFC] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] transition-colors">
                      {item.shortTitle}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-[12px] font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                        {item.code}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] transition-colors" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2 tabular-nums">
                    <span className="font-mono text-2xl font-bold text-[#15803D] dark:text-[#4ADE80]">
                      {item.active}
                    </span>
                    <span className="text-[13px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                      active of <strong className="font-mono text-[#0F172A] dark:text-[#F8FAFC]">{item.total}</strong> total
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#15803D] dark:bg-[#4ADE80]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Audit Activity */}
      {data.recentActivity.length > 0 && (
        <section className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#CBD5E1] dark:border-[#243041]">
            <h2 className="text-[15px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('audit_logs')}
              className="text-[13px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:underline cursor-pointer"
            >
              View Audit Logs
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-5 py-3 font-semibold whitespace-nowrap">Timestamp</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">User</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Action</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Reference</th>
                  <th className="px-5 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {data.recentActivity.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60">
                    <td className="px-5 py-3 font-mono whitespace-nowrap tabular-nums text-[#334155] dark:text-[#CBD5E1]">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">
                      {log.username}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] font-medium text-[#1E293B] dark:text-[#E2E8F0] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">
                      {log.recordRef}
                    </td>
                    <td className="px-5 py-3 max-w-md truncate text-[#334155] dark:text-[#CBD5E1]">
                      {log.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
