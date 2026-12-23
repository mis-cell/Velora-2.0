import { useEffect, useState } from 'react';
import { ArrowRight, CheckSquare, FilePlus2, Layers } from 'lucide-react';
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
        <div className="h-8 w-56 bg-[#E5E7EB] dark:bg-[#232A35] rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg animate-pulse" />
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#5B6472] dark:text-[#9AA4B2]">
            {data.organizationName} · {data.plantLocation}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            Operations Overview
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          {can(user, 'composition', 'access') && (
            <button type="button" onClick={() => onNavigate('composition')} className={btnSecondaryCls}>
              <Layers className="w-3.5 h-3.5" />
              <span>Compositions</span>
            </button>
          )}
          {can(user, 'quality_creation', 'create') && (
            <button type="button" onClick={() => onNavigate('quality_creation')} className={btnPrimaryCls}>
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New Quality</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg">
          <p className="text-xs text-[#5B6472] dark:text-[#9AA4B2]">Total Qualities</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9] tabular-nums">
            {data.metrics.totalQualities}
          </p>
          <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9AA4B2] tabular-nums">
            {data.metrics.approvedQualities} approved · {data.metrics.rejectedQualities} rejected
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg">
          <p className="text-xs text-[#5B6472] dark:text-[#9AA4B2]">Pending Approval</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
            {data.metrics.pendingQualities}
          </p>
          <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9AA4B2]">
            {data.metrics.pendingQualities > 0 ? 'Awaiting quality review' : 'All queues cleared'}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg">
          <p className="text-xs text-[#5B6472] dark:text-[#9AA4B2]">Composition Records</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9] tabular-nums">
            {data.metrics.activeCompositions}
          </p>
          <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9AA4B2] tabular-nums">
            of {data.metrics.totalCompositions} active across 12 masters
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg">
          <p className="text-xs text-[#5B6472] dark:text-[#9AA4B2]">
            {data.metrics.activeSessions !== undefined ? 'Active Sessions' : 'Active Accounts'}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9] tabular-nums">
            {data.metrics.activeSessions !== undefined ? data.metrics.activeSessions : data.metrics.activeUsers}
          </p>
          <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9AA4B2] tabular-nums">
            {data.metrics.activeUsers} active user accounts
          </p>
        </div>
      </div>

      {/* Pending Queue + End Product Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E6EC] dark:border-[#2B323D]">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#A61C24] dark:text-[#F87171]" />
              <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">Pending Quality Approvals</h2>
            </div>
            {can(user, 'quality_approval', 'read') && (
              <button
                type="button"
                onClick={() => onNavigate('quality_approval')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#A61C24] dark:text-[#F87171] hover:underline cursor-pointer"
              >
                <span>Open Queue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {data.pendingQueue.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5B6472] dark:text-[#9AA4B2]">
              No quality specifications are currently pending approval.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F9FB] dark:bg-[#0D1117] text-[#5B6472] dark:text-[#9AA4B2] border-b border-[#E2E6EC] dark:border-[#2B323D]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Code</th>
                    <th className="px-4 py-2.5 font-medium">Group</th>
                    <th className="px-4 py-2.5 font-medium">Quality Name</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF0F4] dark:divide-[#232A35]">
                  {data.pendingQueue.map((q) => (
                    <tr key={q.id} className="hover:bg-[#F8F9FB] dark:hover:bg-[#1C222B] transition-colors">
                      <td className="px-4 py-3 font-mono font-medium tabular-nums">{q.qualityCode}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{q.qualityGroup}</td>
                      <td className="px-4 py-3 max-w-xs truncate" title={q.qualityNameCgs}>{q.qualityNameCgs}</td>
                      <td className="px-4 py-3"><StatusLabel status={q.status} /></td>
                      <td className="px-4 py-3 text-right">
                        {can(user, 'quality_approval', 'read') ? (
                          <button
                            type="button"
                            onClick={() => onOpenApproval(q.id)}
                            className="text-xs font-medium text-[#A61C24] dark:text-[#F87171] hover:underline cursor-pointer"
                          >
                            Review
                          </button>
                        ) : (
                          <span className="text-[#8A94A3]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg p-5">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">Qualities by End Product</h2>
          <p className="mt-0.5 text-xs text-[#5B6472] dark:text-[#9AA4B2]">Distribution across active product categories</p>
          <div className="mt-4 space-y-3">
            {data.endProductBreakdown.map((item) => (
              <div key={item.name}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-[#374151] dark:text-[#CBD5E1] font-medium">{item.name}</span>
                  <span className="font-mono tabular-nums text-[#5B6472] dark:text-[#9AA4B2]">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-[#EEF0F4] dark:bg-[#232A35] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#A61C24] dark:bg-[#E04F58]"
                    style={{ width: `${Math.round((item.count / maxProductCount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 12 Composition Master Counts */}
      {can(user, 'composition', 'read') && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">Composition Masters</h2>
            <span className="text-xs text-[#5B6472] dark:text-[#9AA4B2]">Select any master to manage entries</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {data.compositionSummary.map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => onOpenComposition(item.type)}
                className="group text-left p-4 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] hover:border-[#A61C24]/50 dark:hover:border-[#E04F58]/50 rounded-lg transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111827] dark:text-[#F1F5F9] group-hover:text-[#A61C24] dark:group-hover:text-[#F87171] transition-colors">
                    {item.shortTitle}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[#A61C24] dark:text-[#E04F58]">
                    {item.code}
                  </span>
                </div>
                <p className="mt-2.5 text-xs text-[#5B6472] dark:text-[#9AA4B2] tabular-nums">
                  Total <span className="font-mono font-semibold text-[#111827] dark:text-[#F1F5F9]">{item.total}</span> available
                </p>
                <p className="mt-0.5 text-xs text-[#5B6472] dark:text-[#9AA4B2] tabular-nums">
                  <span className="font-mono font-semibold text-[#15803D] dark:text-[#4ADE80]">{item.active}</span> active
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recent Audit Activity */}
      {data.recentActivity.length > 0 && (
        <section className="bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E6EC] dark:border-[#2B323D]">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('audit_logs')}
              className="text-xs font-medium text-[#A61C24] dark:text-[#F87171] hover:underline cursor-pointer"
            >
              View Audit Logs
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F9FB] dark:bg-[#0D1117] text-[#5B6472] dark:text-[#9AA4B2] border-b border-[#E2E6EC] dark:border-[#2B323D]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium">User</th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Reference</th>
                  <th className="px-4 py-2.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F4] dark:divide-[#232A35]">
                {data.recentActivity.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8F9FB] dark:hover:bg-[#1C222B]">
                    <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums text-[#5B6472] dark:text-[#9AA4B2]">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 font-medium whitespace-nowrap">{log.username}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap">{log.action}</td>
                    <td className="px-4 py-2.5 font-mono whitespace-nowrap">{log.recordRef}</td>
                    <td className="px-4 py-2.5 max-w-md truncate text-[#4B5563] dark:text-[#CBD5E1]">{log.details}</td>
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
