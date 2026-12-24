import { useEffect, useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { CompositionSummaryItem, QualityRecord, SafeUser } from '../../../shared/types.ts';
import { apiRequest, can, downloadExport, formatDateTime, formatNum } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar } from '../ui/ModuleFilterBar.tsx';
import { btnPrimaryCls, btnSecondaryCls, StatusLabel } from '../ui/Primitives.tsx';

interface ReportSummary {
  generatedAt: string;
  organizationName: string;
  compositionSummary: CompositionSummaryItem[];
  qualitiesByStatus: { Approved: number; Pending: number; Rejected: number };
  qualities: QualityRecord[];
}

export function ReportsView({ user }: { user: SafeUser }) {
  const [data, setData] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [qualityFilter, setQualityFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    apiRequest<ReportSummary>('/api/reports/summary')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load reports.'))
      .finally(() => setLoading(false));
  }, []);

  const qualityOptions = useMemo(() => {
    const groups = new Set<string>();
    for (const q of data?.qualities ?? []) {
      if (q.qualityGroup) groups.add(q.qualityGroup);
    }
    return Array.from(groups).sort().map((g) => ({ value: g, label: g }));
  }, [data]);

  const filteredQualities = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (data?.qualities ?? []).filter((q) => {
      if (qualityFilter !== 'all' && q.qualityGroup !== qualityFilter) return false;
      if (!matchesDateRange(q.effectiveFrom || q.updatedAt || q.createdAt, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        String(q.qualityCode).includes(s) ||
        q.endProduct.toLowerCase().includes(s) ||
        q.qualityGroup.toLowerCase().includes(s) ||
        q.qualityNameCgs.toLowerCase().includes(s) ||
        q.hsnCode.toLowerCase().includes(s) ||
        q.codeDescription.toLowerCase().includes(s) ||
        q.status.toLowerCase().includes(s)
      );
    });
  }, [data, search, qualityFilter, fromDate, toDate]);

  const handleDownloadFilteredCsv = () => {
    downloadCsv(
      `velora-quality-register-${todayFileStamp()}.csv`,
      ['Code', 'Product', 'Group', 'Quality Name (CGS)', 'HSN', 'Code Description', 'Bale Wt (kgs)', 'Pack Wt (kgs)', 'Effective From', 'Status'],
      filteredQualities.map((q) => [
        q.qualityCode,
        q.endProduct,
        q.qualityGroup,
        q.qualityNameCgs,
        q.hsnCode,
        q.codeDescription,
        q.baleWeightKgs ?? '',
        q.packsheetWeightKgs ?? '',
        q.effectiveFrom || '',
        q.status,
      ])
    );
  };

  const canExport = can(user, 'reports', 'export');
  const canPrint = can(user, 'reports', 'print');

  if (loading) {
    return <div className="py-12 text-center text-xs text-[#334155]">Preparing quality register report...</div>;
  }
  if (error || !data) {
    return <div className="py-12 text-center text-xs text-[#B91C1C]">{error || 'Unable to generate report.'}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[#334155] dark:text-[#CBD5E1]">
            {data.organizationName} · Generated {formatDateTime(data.generatedAt)}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            Reports & Export
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {canPrint && (
            <button type="button" onClick={() => window.print()} className={btnSecondaryCls}>
              <Printer className="w-3.5 h-3.5" />
              <span>Print Register</span>
            </button>
          )}
          {canExport && (
            <>
              <button type="button" onClick={() => downloadExport('qualities', 'csv')} className={btnPrimaryCls}>
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button type="button" onClick={() => downloadExport('qualities', 'json')} className={btnSecondaryCls}>
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Status Summary Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="p-4 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg">
          <p className="text-xs text-[#334155] dark:text-[#CBD5E1]">Approved Qualities</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#15803D] dark:text-[#4ADE80] tabular-nums">{data.qualitiesByStatus.Approved}</p>
        </div>
        <div className="p-4 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg">
          <p className="text-xs text-[#334155] dark:text-[#CBD5E1]">Pending Approval</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#B45309] dark:text-[#FBBF24] tabular-nums">{data.qualitiesByStatus.Pending}</p>
        </div>
        <div className="p-4 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg">
          <p className="text-xs text-[#334155] dark:text-[#CBD5E1]">Rejected Qualities</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#B91C1C] dark:text-[#F87171] tabular-nums">{data.qualitiesByStatus.Rejected}</p>
        </div>
      </div>

      {/* Complete Quality Specification Register */}
      <div className="space-y-3">
        <ModuleFilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search register by code, product, group, HSN, description..."
          qualityValue={qualityFilter}
          onQualityChange={setQualityFilter}
          qualityLabel="All Quality Groups"
          qualityOptions={qualityOptions}
          fromDate={fromDate}
          onFromDateChange={setFromDate}
          toDate={toDate}
          onToDateChange={setToDate}
          onDownloadCsv={handleDownloadFilteredCsv}
          csvDisabled={filteredQualities.length === 0}
          resultCount={filteredQualities.length}
        />

        <section className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#CBD5E1] dark:border-[#243041]">
            <h2 className="text-sm font-semibold">Quality Master Register ({filteredQualities.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Code</th>
                  <th className="px-3 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 font-medium">Group</th>
                  <th className="px-3 py-2.5 font-medium">HSN</th>
                  <th className="px-3 py-2.5 font-medium">Code Description</th>
                  <th className="px-3 py-2.5 font-medium text-right">Bale Wt</th>
                  <th className="px-3 py-2.5 font-medium text-right">Pack Wt</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {filteredQualities.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[#334155] dark:text-[#CBD5E1]">
                      No qualities match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredQualities.map((q) => (
                    <tr key={q.id}>
                      <td className="px-3 py-2.5 font-mono font-semibold tabular-nums">{q.qualityCode}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{q.endProduct}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{q.qualityGroup}</td>
                      <td className="px-3 py-2.5 font-mono">{q.hsnCode}</td>
                      <td className="px-3 py-2.5 font-mono text-[12.5px]">{q.codeDescription}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(q.baleWeightKgs, 3)}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(q.packsheetWeightKgs, 3)}</td>
                      <td className="px-3 py-2.5"><StatusLabel status={q.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Composition Inventory Summary */}
      <section className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#CBD5E1] dark:border-[#243041]">
          <h2 className="text-sm font-semibold">Composition Master Inventory</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Prefix</th>
                <th className="px-4 py-2.5 font-medium">Composition Master</th>
                <th className="px-4 py-2.5 font-medium text-right">Total</th>
                <th className="px-4 py-2.5 font-medium text-right">Active</th>
                <th className="px-4 py-2.5 font-medium text-right">Inactive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {data.compositionSummary.map((c) => (
                <tr key={c.type}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-[#A61C24] dark:text-[#E04F58]">{c.code}</td>
                  <td className="px-4 py-2.5">{c.title}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-right">{c.total}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[#15803D] dark:text-[#4ADE80]">{c.active}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[#334155] dark:text-[#CBD5E1]">{c.total - c.active}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
