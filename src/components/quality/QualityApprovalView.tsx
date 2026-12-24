import { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import type {
  QualityDetailResponse,
  QualityRecord,
  QualityStatus,
  SafeUser,
} from '../../../shared/types.ts';
import { apiRequest, can, formatDateTime, formatNum } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar } from '../ui/ModuleFilterBar.tsx';
import {
  btnDangerCls,
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  inputCls,
  StatusLabel,
} from '../ui/Primitives.tsx';

export function QualityApprovalView({
  user,
  initialQualityId,
  onClearInitial,
  onNotify,
}: {
  user: SafeUser;
  initialQualityId: string | null;
  onClearInitial: () => void;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<QualityStatus>('Pending');
  const [search, setSearch] = useState('');
  const [qualityFilter, setQualityFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [counts, setCounts] = useState({ Pending: 0, Approved: 0, Rejected: 0 });
  const [list, setList] = useState<QualityRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialQualityId);
  const [detail, setDetail] = useState<QualityDetailResponse | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canApprove = can(user, 'quality_approval', 'approve');
  const canReject = can(user, 'quality_approval', 'reject');
  const canPrint = can(user, 'quality_approval', 'print');

  const fetchList = useCallback(async (st: QualityStatus) => {
    setLoadingList(true);
    try {
      const res = await apiRequest<{
        counts: { Pending: number; Approved: number; Rejected: number };
        records: QualityRecord[];
      }>(`/api/approvals?status=${st}`);
      setCounts(res.counts);
      setList(res.records);
      setSelectedId((prev) => {
        if (prev && res.records.some((r) => r.id === prev)) return prev;
        return res.records[0]?.id || null;
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load approval queue.');
    } finally {
      setLoadingList(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchList(statusFilter);
  }, [statusFilter, fetchList]);

  useEffect(() => {
    if (initialQualityId) {
      setStatusFilter('Pending');
      setSelectedId(initialQualityId);
      onClearInitial();
    }
  }, [initialQualityId, onClearInitial]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    setReason('');
    apiRequest<QualityDetailResponse>(`/api/approvals/${selectedId}`)
      .then((res) => {
        setDetail(res);
        setReason(res.quality.approvalReason || '');
      })
      .catch((err) => {
        onNotify('error', err instanceof Error ? err.message : 'Failed to load quality details.');
      })
      .finally(() => setLoadingDetail(false));
  }, [selectedId, onNotify]);

  const handleDecision = async (decision: 'Approved' | 'Rejected') => {
    if (!detail) return;
    if (decision === 'Rejected' && !reason.trim()) {
      onNotify('warning', 'Please enter a reason before rejecting this quality.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/api/approvals/${detail.quality.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason: reason.trim() }),
      });
      onNotify('success', `Quality ${detail.quality.qualityCode} marked as ${decision}.`);
      await fetchList(statusFilter);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to submit decision.');
    } finally {
      setSubmitting(false);
    }
  };

  const qualityOptions = useMemo(() => {
    const groups = new Set<string>();
    for (const r of list) {
      if (r.qualityGroup) groups.add(r.qualityGroup);
    }
    return Array.from(groups).sort().map((g) => ({ value: g, label: g }));
  }, [list]);

  const filteredList = useMemo(() => {
    const s = search.trim().toLowerCase();
    return list.filter((item) => {
      if (qualityFilter !== 'all' && item.qualityGroup !== qualityFilter) return false;
      if (!matchesDateRange(item.effectiveFrom || item.updatedAt || item.createdAt, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        String(item.qualityCode).includes(s) ||
        item.qualityGroup.toLowerCase().includes(s) ||
        item.qualityNameCgs.toLowerCase().includes(s) ||
        item.endProduct.toLowerCase().includes(s) ||
        item.hsnCode.toLowerCase().includes(s)
      );
    });
  }, [list, search, qualityFilter, fromDate, toDate]);

  const handleDownloadCsv = () => {
    downloadCsv(
      `velora-approvals-${statusFilter.toLowerCase()}-${todayFileStamp()}.csv`,
      ['#', 'Quality Code', 'Group', 'End Product', 'Quality Name (CGS)', 'HSN Code', 'Effective From', 'Status', 'Approved By', 'Reason'],
      filteredList.map((item, idx) => [
        `${idx + 1}/${filteredList.length}`,
        item.qualityCode,
        item.qualityGroup,
        item.endProduct,
        item.qualityNameCgs,
        item.hsnCode,
        item.effectiveFrom || '',
        item.status,
        item.approvedBy || '',
        item.approvalReason || '',
      ])
    );
  };

  const q = detail?.quality;
  const c = detail?.compositions;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            Quality Approval
          </h1>
          <p className="mt-0.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
            Inspect all linked composition masters before approving or rejecting a quality specification.
          </p>
        </div>

        <div className="flex items-center gap-4">
          {(['Pending', 'Approved', 'Rejected'] as const).map((st) => (
            <label key={st} className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer whitespace-nowrap">
              <input
                type="radio"
                name="approval-status"
                checked={statusFilter === st}
                onChange={() => setStatusFilter(st)}
                className="accent-[#A61C24]"
              />
              <span>
                {st}{' '}
                <span className="font-mono text-[#334155] dark:text-[#CBD5E1] tabular-nums">({counts[st]})</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <ModuleFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search approval queue by code, group, name, HSN..."
        qualityValue={qualityFilter}
        onQualityChange={setQualityFilter}
        qualityLabel="All Quality Groups"
        qualityOptions={qualityOptions}
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        onDownloadCsv={handleDownloadCsv}
        csvDisabled={filteredList.length === 0}
        resultCount={filteredList.length}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Queue */}
        <section className="xl:col-span-4 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden no-print">
          <div className="px-4 py-2.5 bg-[#F1F5F9] dark:bg-[#0B1120] border-b border-[#CBD5E1] dark:border-[#243041] text-xs font-semibold">
            {statusFilter} Queue ({filteredList.length})
          </div>
          <div className="overflow-x-auto max-h-[680px]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#CBD5E1] dark:border-[#243041] text-[#334155] dark:text-[#CBD5E1]">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Code</th>
                  <th className="px-3 py-2 font-medium">Group</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {loadingList ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-[#334155]">Loading queue...</td>
                  </tr>
                ) : filteredList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-[#334155] dark:text-[#CBD5E1]">
                      No {statusFilter.toLowerCase()} qualities match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredList.map((item, idx) => {
                    const selected = selectedId === item.id;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        className={`cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#A61C24] text-white'
                            : 'hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">{idx + 1}/{filteredList.length}</td>
                        <td className="px-3 py-3 font-mono font-semibold tabular-nums whitespace-nowrap">{item.qualityCode}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{item.qualityGroup}</td>
                        <td className="px-3 py-3 max-w-[180px] truncate">{item.qualityNameCgs}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Detail Panel */}
        <section className="xl:col-span-8 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg p-5 space-y-5">
          {loadingDetail ? (
            <div className="py-16 text-center text-xs text-[#334155]">Loading quality specification...</div>
          ) : !q || !c ? (
            <EmptyState
              title="No quality selected"
              description={`Select a record from the ${statusFilter.toLowerCase()} queue to inspect its full composition specification.`}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#CBD5E1] dark:border-[#243041]">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-lg font-bold text-[#111827] dark:text-[#F1F5F9]">
                      {q.qualityCode}
                    </span>
                    <StatusLabel status={q.status} />
                  </div>
                  <p className="text-xs text-[#334155] dark:text-[#CBD5E1]">
                    End Product: <strong className="text-[#111827] dark:text-[#F1F5F9]">{q.endProduct}</strong> · HSN Code: <span className="font-mono text-[#111827] dark:text-[#F1F5F9]">{q.hsnCode}</span>
                  </p>
                </div>
                {canPrint && (
                  <button type="button" onClick={() => window.print()} className={`${btnSecondaryCls} no-print`}>
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Sheet</span>
                  </button>
                )}
              </div>

              {/* Specification Header */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                <div className="md:col-span-2">
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Quality Name In CGS: </span>
                  <span className="font-semibold text-[#111827] dark:text-[#F1F5F9]">{q.qualityNameCgs}</span>
                </div>
                <div className="md:col-span-2">
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Quality Name In FPS: </span>
                  <span className="font-semibold text-[#111827] dark:text-[#F1F5F9]">{q.qualityNameFps}</span>
                </div>
                <div className="md:col-span-2">
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Code Description: </span>
                  <span className="font-mono font-semibold text-[#A61C24] dark:text-[#E04F58] break-all">{q.codeDescription}</span>
                </div>
                <div className="md:col-span-2">
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Group Description: </span>
                  <span className="font-semibold">{q.groupDescription}</span>
                </div>
                <div>
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Bale Weight (kgs): </span>
                  <span className="font-mono tabular-nums">{formatNum(q.baleWeightKgs, 3)}</span>
                </div>
                <div>
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Packsheet Weight (kgs): </span>
                  <span className="font-mono tabular-nums">{formatNum(q.packsheetWeightKgs, 3)}</span>
                </div>
                <div>
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Standard Moisture: </span>
                  <span className="font-mono tabular-nums">{formatNum(q.standardMoisture)}</span>
                </div>
                <div>
                  <span className="text-[#334155] dark:text-[#CBD5E1]">No. of Chatak / Rate: </span>
                  <span className="font-mono tabular-nums">{formatNum(q.noOfChatak)} / {formatNum(q.chatakConversionRate)}</span>
                </div>
                <div>
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Twist/inch (TPI): </span>
                  <span className="font-mono tabular-nums">{formatNum(q.twistPerInch)}</span>
                </div>
                <div>
                  <span className="text-[#334155] dark:text-[#CBD5E1]">Target efficiency / RPM: </span>
                  <span className="font-mono tabular-nums">{formatNum(q.targetEfficiency)} / {formatNum(q.deliverySpeedRpm)}</span>
                </div>
              </div>

              {/* Linked Composition Sub-tables */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#CBD5E1] dark:border-[#243041]">
                <SubTable
                  title="Unique Count Number (Warp) - WAS"
                  headers={['Code No.', 'Warp Count']}
                  rows={c.countWarp ? [[c.countWarp.codeNo, c.countWarp.count]] : []}
                />
                <SubTable
                  title="Unique Count Number (Weft) - WFS"
                  headers={['Code No.', 'Weft Count']}
                  rows={c.countWeft ? [[c.countWeft.codeNo, c.countWeft.count]] : []}
                />
                <SubTable
                  title="Unique Packing Qty & Form - P"
                  headers={['Code No.', 'Qty', 'UOM', 'Type', 'Package']}
                  rows={c.packing ? [[c.packing.codeNo, c.packing.quantity, c.packing.uom, c.packing.type, c.packing.packageForm]] : []}
                />
                <SubTable
                  title="Unique Ply Nos. - T"
                  headers={['Code No.', 'Count', 'Ply']}
                  rows={c.ply ? [[c.ply.codeNo, c.ply.count, c.ply.ply]] : []}
                />
              </div>

              <SubTable
                title="Unique Fabric Composition - F"
                headers={['Code No.', 'Quality', 'CGS Width', 'GSM', 'GMS/Mtr', 'FPS Width', 'Ozs/yd']}
                rows={
                  c.fabric
                    ? [[c.fabric.codeNo, c.fabric.quality, formatNum(c.fabric.cgsWidth), formatNum(c.fabric.cgsGsm), formatNum(c.fabric.cgsGmsMtr), formatNum(c.fabric.fpsWidth), formatNum(c.fabric.fpsOzsYd)]]
                    : []
                }
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SubTable
                  title="Finisher Drawing (Warp) - WAD"
                  headers={['Code No.', 'Warp Count', 'Sliver Wt (Lbs)']}
                  rows={c.finisherDrawingWarp ? [[c.finisherDrawingWarp.codeNo, c.finisherDrawingWarp.count, c.finisherDrawingWarp.sliverWeightLbs]] : []}
                />
                <SubTable
                  title="Finisher Drawing (Weft) - WFD"
                  headers={['Code No.', 'Weft Count', 'Sliver Wt (Lbs)']}
                  rows={c.finisherDrawingWeft ? [[c.finisherDrawingWeft.codeNo, c.finisherDrawingWeft.count, c.finisherDrawingWeft.sliverWeightLbs]] : []}
                />
                <SubTable
                  title="Finisher Card (Warp) - WAF"
                  headers={['Code No.', 'Warp Count', 'Sliver Wt (Lbs)']}
                  rows={c.finisherCardWarp ? [[c.finisherCardWarp.codeNo, c.finisherCardWarp.count, c.finisherCardWarp.sliverWeightLbs]] : []}
                />
                <SubTable
                  title="Finisher Card (Weft) - WFF"
                  headers={['Code No.', 'Weft Count', 'Sliver Wt (Lbs)']}
                  rows={c.finisherCardWeft ? [[c.finisherCardWeft.codeNo, c.finisherCardWeft.count, c.finisherCardWeft.sliverWeightLbs]] : []}
                />
              </div>

              <SubTable
                title="Batch Composition (Warp) - WAB"
                headers={['Code No.', 'Warp Count', 'Batch', '%', 'Jute Reqd.', 'Batch Name']}
                rows={
                  c.batchWarp
                    ? c.batchWarp.items.map((it) => [c.batchWarp!.codeNo, c.batchWarp!.count, it.batch, it.percentage, it.juteReqd.toFixed(2), c.batchWarp!.batchName])
                    : []
                }
              />

              <SubTable
                title="Batch Composition (Weft) - WFB"
                headers={['Code No.', 'Weft Count', 'Batch', '%', 'Jute Reqd.', 'Batch Name']}
                rows={
                  c.batchWeft
                    ? c.batchWeft.items.map((it) => [c.batchWeft!.codeNo, c.batchWeft!.count, it.batch, it.percentage, it.juteReqd.toFixed(2), c.batchWeft!.batchName])
                    : []
                }
              />

              <SubTable
                title="Unique Bag Composition - B"
                headers={['Code No.', 'Length (cms)', 'Width (cms)', 'Gms/Bag', 'Length (inch)', 'Width (inch)', 'Ozs/Bag']}
                rows={
                  c.bag
                    ? [[c.bag.codeNo, c.bag.cgsLengthCms, c.bag.cgsWidth1Cms, c.bag.gmsPerBag, c.bag.fpsLengthInch.toFixed(4), c.bag.fpsWidth1Inch.toFixed(4), c.bag.ozsPerBag.toFixed(4)]]
                    : []
                }
              />

              {/* Approval Decision Area */}
              <div className="pt-4 border-t border-[#CBD5E1] dark:border-[#243041] space-y-3 no-print">
                {q.approvedBy && q.status !== 'Pending' && (
                  <p className="text-xs text-[#334155] dark:text-[#CBD5E1]">
                    Last decision by <strong className="text-[#111827] dark:text-[#F1F5F9]">{q.approvedBy}</strong> on {formatDateTime(q.approvedAt)}
                  </p>
                )}
                {(canApprove || canReject) && (
                  <>
                    <div>
                      <label htmlFor="approval-reason" className="block text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] mb-1">
                        Reason (required when rejecting)
                      </label>
                      <textarea
                        id="approval-reason"
                        rows={3}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Enter approval remarks or rejection reason..."
                        className={inputCls}
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2.5">
                      {canApprove && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision('Approved')}
                          className={btnPrimaryCls}
                        >
                          Approve
                        </button>
                      )}
                      {canReject && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision('Rejected')}
                          className={btnDangerCls}
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function SubTable({
  title,
  headers,
  rows,
}: {
  title: string;
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="border border-[#CBD5E1] dark:border-[#243041] rounded-md overflow-hidden">
      <div className="px-3 py-1.5 bg-[#F1F5F9] dark:bg-[#0B1120] border-b border-[#CBD5E1] dark:border-[#243041] text-[12.5px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
        {title}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[12.5px]">
          <thead className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-[#334155] dark:text-[#CBD5E1]">
            <tr>
              {headers.map((h) => (
                <th key={h} className="px-3 py-1.5 font-medium whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={headers.length} className="px-3 py-2.5 text-center text-[#64748B]">
                  No Record Found
                </td>
              </tr>
            ) : (
              rows.map((r, rIdx) => (
                <tr key={rIdx} className="border-b last:border-b-0 border-[#E2E8F0] dark:border-[#1E293B]">
                  {r.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">{cell}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
