import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Edit3,
  Plus,
  Power,
  Trash2,
} from 'lucide-react';
import {
  BAG_TYPES,
  COMPOSITION_META,
  PACKING_TYPES,
  PACKING_UOMS,
  cmsToInches,
  gmsPerMeter,
  gramsToOzs,
  gsmToOzsPerYd,
  type BagType,
  type BatchLineItem,
  type CompositionSummaryItem,
  type CompositionType,
  type SafeUser,
} from '../../../shared/types.ts';
import { apiRequest, can, formatNum } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar, type FilterOption } from '../ui/ModuleFilterBar.tsx';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  ConfirmDialog,
  inputCls,
  labelCls,
  SkeletonRows,
  StatusLabel,
} from '../ui/Primitives.tsx';

function formatBagDim(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  const n = Number(val);
  if (Number.isNaN(n) || n === 0) return '';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function formatBagInch(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  const n = Number(val);
  if (Number.isNaN(n) || n === 0) return '';
  return n.toFixed(2);
}

function formatBagOzs(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  const n = Number(val);
  if (Number.isNaN(n)) return '';
  return n.toFixed(4);
}

interface CompositionResponse {
  type: CompositionType;
  nextCode: number;
  total: number;
  active: number;
  records: Record<string, unknown>[];
}

export function CompositionView({
  user,
  selectedType,
  onSelectType,
  onNotify,
}: {
  user: SafeUser;
  selectedType: CompositionType | null;
  onSelectType: (type: CompositionType | null) => void;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const [summary, setSummary] = useState<CompositionSummaryItem[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const res = await apiRequest<{ summary: CompositionSummaryItem[] }>('/api/compositions/summary');
      setSummary(res.summary);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load composition summary.');
    } finally {
      setSummaryLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (!selectedType) {
      loadSummary();
    }
  }, [selectedType, loadSummary]);

  if (!selectedType) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-[26px] sm:text-[28px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Composition Masters
          </h1>
          <p className="mt-1 text-sm text-[#334155] dark:text-[#CBD5E1]">
            All 12 master libraries powering Velora 2.0 composite product code generation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {(summaryLoading ? COMPOSITION_META.map((m) => ({ ...m, total: 0, active: 0 })) : summary).map((item) => {
            const pct = item.total > 0 ? Math.round((item.active / item.total) * 100) : 0;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => onSelectType(item.type)}
                className="group text-left p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] hover:border-[#A61C24] dark:hover:border-[#F87171] rounded-lg transition-colors flex flex-col justify-between min-h-[154px] cursor-pointer"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[15px] font-semibold text-[#0F172A] dark:text-[#F8FAFC] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] transition-colors leading-snug">
                      {item.title}
                    </span>
                    <ArrowUpRight className="w-4 h-4 shrink-0 text-[#64748B] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] transition-colors" />
                  </div>
                  <p className="mt-1.5 font-mono text-[12.5px] font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                    Code: {item.code}
                  </p>
                </div>
                <div className="mt-4 pt-3.5 border-t border-[#E2E8F0] dark:border-[#1E293B] tabular-nums">
                  {summaryLoading ? (
                    <div className="h-5 w-32 bg-[#E2E8F0] dark:bg-[#1E293B] rounded animate-pulse" />
                  ) : (
                    <>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-bold text-[#15803D] dark:text-[#4ADE80]">
                          {item.active}
                        </span>
                        <span className="text-[13px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                          active of <strong className="font-mono text-[#0F172A] dark:text-[#F8FAFC]">{item.total}</strong> total
                        </span>
                      </div>
                      <div className="mt-2.5 h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#15803D] dark:bg-[#4ADE80]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <CompositionDetailManager
      user={user}
      type={selectedType}
      onBack={() => onSelectType(null)}
      onNotify={onNotify}
    />
  );
}

function CompositionDetailManager({
  user,
  type,
  onBack,
  onNotify,
}: {
  user: SafeUser;
  type: CompositionType;
  onBack: () => void;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const meta = COMPOSITION_META.find((m) => m.type === type)!;
  const [records, setRecords] = useState<Record<string, unknown>[]>([]);
  const [nextCode, setNextCode] = useState<number>(1);
  const [total, setTotal] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [qualityFilter, setQualityFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; codeNo: number } | null>(null);

  // Form states for all 12 composition schemas
  const [form, setForm] = useState<Record<string, string>>({});
  const [bagType, setBagType] = useState<BagType>('Normal');
  const [batchItems, setBatchItems] = useState<BatchLineItem[]>([]);
  const [stagingBatch, setStagingBatch] = useState('');
  const [stagingPct, setStagingPct] = useState('');
  const [stagingJute, setStagingJute] = useState('');

  const canCreate = can(user, 'composition', 'create');
  const canEdit = can(user, 'composition', 'edit');
  const canDelete = can(user, 'composition', 'delete');

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<CompositionResponse>(`/api/compositions/${type}`);
      setRecords(res.records);
      setNextCode(res.nextCode);
      setTotal(res.total);
      setActiveCount(res.active);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load composition records.');
    } finally {
      setLoading(false);
    }
  }, [type, onNotify]);

  useEffect(() => {
    setQualityFilter('all');
    setSearch('');
    setFromDate('');
    setToDate('');
    setStatusFilter('all');
  }, [type]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const qualityFilterMeta = useMemo((): { label: string; getVal: (r: Record<string, unknown>) => string } => {
    if (type === 'bag') return { label: 'All Bag Types', getVal: (r) => String(r.bagType ?? '') };
    if (type === 'fabric') return { label: 'All Qualities', getVal: (r) => String(r.quality ?? '') };
    if (type === 'packing') return { label: 'All Packing Types', getVal: (r) => String(r.type ?? '') };
    if (type === 'batch_warp' || type === 'batch_weft') {
      return { label: 'All Batch Names', getVal: (r) => String(r.batchName ?? '') };
    }
    return { label: 'All Counts', getVal: (r) => (r.count !== undefined && r.count !== null ? `Count ${r.count}` : '') };
  }, [type]);

  const qualityOptions = useMemo<FilterOption[]>(() => {
    const vals = new Set<string>();
    for (const r of records) {
      const v = qualityFilterMeta.getVal(r).trim();
      if (v) vals.add(v);
    }
    return Array.from(vals)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((v) => ({ value: v, label: v }));
  }, [records, qualityFilterMeta]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((row) => {
      const isActive = Boolean(row.isActive);
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'inactive' && isActive) return false;
      if (qualityFilter !== 'all' && qualityFilterMeta.getVal(row).trim() !== qualityFilter) return false;
      const dateStr = (row.updatedAt || row.createdAt) as string | undefined;
      if (!matchesDateRange(dateStr, fromDate, toDate)) return false;
      if (!q) return true;
      const haystack = [
        row.codeNo,
        row.bagType,
        row.quality,
        row.type,
        row.uom,
        row.packageForm,
        row.batchName,
        row.count,
        row.cgsLengthCms,
        row.cgsWidth1Cms,
        row.gmsPerBag,
        row.ozsPerBag,
        row.cgsGsm,
        row.sliverWeightLbs,
        Array.isArray(row.items) ? (row.items as BatchLineItem[]).map((it) => it.batch).join(' ') : '',
      ]
        .filter((x) => x !== null && x !== undefined)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, search, statusFilter, qualityFilter, qualityFilterMeta, fromDate, toDate]);

  const handleDownloadCsv = () => {
    const stamp = todayFileStamp();
    if (type === 'bag') {
      downloadCsv(
        `velora-unique-bag-composition-${stamp}.csv`,
        [
          '#',
          'Code No.',
          'CGS Length (cms)',
          'Type',
          'CGS Width 1 (cms)',
          'CGS Width 2 (cms)',
          'Gms/Bag',
          'FPS Length (inch)',
          'FPS Width 1 (inch)',
          'FPS Width 2 (inch)',
          'Ozs/Bag',
          'Status',
          'Updated At',
        ],
        filteredRecords.map((row, idx) => [
          `${idx + 1}/${filteredRecords.length}`,
          row.codeNo,
          formatBagDim(row.cgsLengthCms),
          row.bagType ?? '',
          formatBagDim(row.cgsWidth1Cms),
          formatBagDim(row.cgsWidth2Cms),
          formatBagDim(row.gmsPerBag),
          formatBagInch(row.fpsLengthInch),
          formatBagDim(row.fpsWidth1Inch),
          formatBagDim(row.fpsWidth2Inch),
          formatBagOzs(row.ozsPerBag),
          row.isActive ? 'Active' : 'Inactive',
          row.updatedAt ?? row.createdAt ?? '',
        ])
      );
      return;
    }

    if (type === 'packing') {
      downloadCsv(
        `velora-packing-${stamp}.csv`,
        ['#', 'Code No.', 'Quantity', 'UOM', 'Type', 'Package', 'Status', 'Updated At'],
        filteredRecords.map((row, idx) => [
          `${idx + 1}/${filteredRecords.length}`,
          row.codeNo,
          row.quantity,
          row.uom,
          row.type,
          row.packageForm,
          row.isActive ? 'Active' : 'Inactive',
          row.updatedAt ?? row.createdAt ?? '',
        ])
      );
      return;
    }

    if (type === 'fabric') {
      downloadCsv(
        `velora-fabric-${stamp}.csv`,
        ['#', 'Code No.', 'Quality', 'CGS Width (cm)', 'Ends', 'Picks', 'GSM', 'Gms/Mtr', 'FPS Width (in)', 'Ozs/Yd', 'Warp %', 'Weft %', 'Status', 'Updated At'],
        filteredRecords.map((row, idx) => [
          `${idx + 1}/${filteredRecords.length}`,
          row.codeNo,
          row.quality,
          row.cgsWidth ?? '',
          row.cgsEnds ?? '',
          row.cgsPicks ?? '',
          row.cgsGsm ?? '',
          row.cgsGmsMtr ?? '',
          row.fpsWidth ?? '',
          row.fpsOzsYd ?? '',
          row.warpPct ?? '',
          row.weftPct ?? '',
          row.isActive ? 'Active' : 'Inactive',
          row.updatedAt ?? row.createdAt ?? '',
        ])
      );
      return;
    }

    if (type === 'batch_warp' || type === 'batch_weft') {
      downloadCsv(
        `velora-${type}-${stamp}.csv`,
        ['#', 'Code No.', 'Count', 'Batch Name', 'Batch Grades', 'Total %', 'Total Jute Reqd.', 'Status', 'Updated At'],
        filteredRecords.map((row, idx) => [
          `${idx + 1}/${filteredRecords.length}`,
          row.codeNo,
          row.count,
          row.batchName,
          Array.isArray(row.items)
            ? (row.items as BatchLineItem[]).map((it) => `${it.batch} (${it.percentage}% / ${it.juteReqd})`).join('; ')
            : '',
          row.totalPercentage ?? '',
          row.totalJuteReqd ?? '',
          row.isActive ? 'Active' : 'Inactive',
          row.updatedAt ?? row.createdAt ?? '',
        ])
      );
      return;
    }

    if (type === 'count_warp' || type === 'count_weft') {
      downloadCsv(
        `velora-${type}-${stamp}.csv`,
        ['#', 'Code No.', 'Count', 'Number of Ply', 'Status', 'Updated At'],
        filteredRecords.map((row, idx) => [
          `${idx + 1}/${filteredRecords.length}`,
          row.codeNo,
          row.count,
          row.numberOfPly ?? '',
          row.isActive ? 'Active' : 'Inactive',
          row.updatedAt ?? row.createdAt ?? '',
        ])
      );
      return;
    }

    if (type === 'ply') {
      downloadCsv(
        `velora-ply-${stamp}.csv`,
        ['#', 'Code No.', 'Count', 'Ply', 'Status', 'Updated At'],
        filteredRecords.map((row, idx) => [
          `${idx + 1}/${filteredRecords.length}`,
          row.codeNo,
          row.count,
          row.ply,
          row.isActive ? 'Active' : 'Inactive',
          row.updatedAt ?? row.createdAt ?? '',
        ])
      );
      return;
    }

    downloadCsv(
      `velora-${type}-${stamp}.csv`,
      ['#', 'Code No.', 'Count', 'Sliver Wt (Lbs)', 'Status', 'Updated At'],
      filteredRecords.map((row, idx) => [
        `${idx + 1}/${filteredRecords.length}`,
        row.codeNo,
        row.count,
        row.sliverWeightLbs,
        row.isActive ? 'Active' : 'Inactive',
        row.updatedAt ?? row.createdAt ?? '',
      ])
    );
  };

  const resetForm = () => {
    setEditingId(null);
    setEditingCode(null);
    setForm({});
    setBagType('Normal');
    setBatchItems([]);
    setStagingBatch('');
    setStagingPct('');
    setStagingJute('');
  };

  const setField = (k: string, v: string) => {
    setForm((prev) => {
      const next = { ...prev, [k]: v };
      // Live CGS -> FPS auto-calculations for Bag
      if (type === 'bag') {
        if (k === 'cgsLengthCms' && v) next.fpsLengthInch = String(cmsToInches(Number(v)));
        if (k === 'cgsWidth1Cms' && v) next.fpsWidth1Inch = String(cmsToInches(Number(v)));
        if (k === 'cgsWidth2Cms' && v) next.fpsWidth2Inch = String(cmsToInches(Number(v)));
        if (k === 'gmsPerBag' && v) next.ozsPerBag = String(gramsToOzs(Number(v)));
      }
      // Live CGS -> FPS auto-calculations for Fabric
      if (type === 'fabric') {
        if (k === 'cgsWidth' && v) {
          next.fpsWidth = String(cmsToInches(Number(v)));
          if (next.cgsGsm) {
            next.cgsGmsMtr = String(gmsPerMeter(Number(next.cgsGsm), Number(v)));
            next.fpsOzsYd = String(gsmToOzsPerYd(Number(next.cgsGsm), Number(v)));
          }
        }
        if (k === 'cgsGsm' && v && next.cgsWidth) {
          next.cgsGmsMtr = String(gmsPerMeter(Number(v), Number(next.cgsWidth)));
          next.fpsOzsYd = String(gsmToOzsPerYd(Number(v), Number(next.cgsWidth)));
        }
      }
      return next;
    });
  };

  const handleEditRow = (row: Record<string, unknown>) => {
    setEditingId(String(row.id));
    setEditingCode(Number(row.codeNo));
    const strForm: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      if (v !== null && v !== undefined && typeof v !== 'object') {
        strForm[k] = String(v);
      }
    }
    setForm(strForm);
    if (type === 'bag' && typeof row.bagType === 'string') {
      setBagType(row.bagType as BagType);
    }
    if ((type === 'batch_warp' || type === 'batch_weft') && Array.isArray(row.items)) {
      setBatchItems(row.items as BatchLineItem[]);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddBatchItem = () => {
    if (!stagingBatch.trim() || !stagingPct) {
      onNotify('warning', 'Enter batch name and percentage before adding to list.');
      return;
    }
    setBatchItems((prev) => [
      ...prev,
      {
        batch: stagingBatch.trim(),
        percentage: Number(stagingPct),
        juteReqd: Number(stagingJute || 0),
      },
    ]);
    setStagingBatch('');
    setStagingPct('');
    setStagingJute('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    let payload: Record<string, unknown> = {};

    if (type === 'packing') {
      payload = {
        quantity: Number(form.quantity ?? 0),
        uom: form.uom || 'Pcs',
        type: form.type || 'Bag',
        packageForm: form.packageForm || '',
      };
    } else if (type === 'count_warp' || type === 'count_weft') {
      payload = {
        count: Number(form.count),
        numberOfPly: form.numberOfPly ? Number(form.numberOfPly) : null,
      };
    } else if (type === 'fabric') {
      payload = {
        quality: form.quality || '',
        noOfThreads: form.noOfThreads || null,
        cgsWidth: form.cgsWidth || null,
        cgsEnds: form.cgsEnds || null,
        cgsPicks: form.cgsPicks || null,
        cgsGsm: form.cgsGsm || null,
        cgsGmsMtr: form.cgsGmsMtr || null,
        fpsWidth: form.fpsWidth || null,
        fpsEnds: form.fpsEnds || null,
        fpsPicks: form.fpsPicks || null,
        fpsOzsYd: form.fpsOzsYd || null,
        weightOz: form.weightOz || null,
        lengthInch: form.lengthInch || null,
        warpPct: form.warpPct || null,
        weftPct: form.weftPct || null,
      };
    } else if (type === 'ply') {
      payload = { count: Number(form.count), ply: Number(form.ply) };
    } else if (type === 'batch_warp' || type === 'batch_weft') {
      if (batchItems.length === 0) {
        onNotify('warning', 'Add at least one batch row using "Add to list".');
        return;
      }
      payload = {
        count: Number(form.count),
        batchName: form.batchName || '',
        items: batchItems,
      };
    } else if (type === 'bag') {
      payload = {
        bagType,
        cgsLengthCms: Number(form.cgsLengthCms),
        cgsWidth1Cms: Number(form.cgsWidth1Cms),
        cgsWidth2Cms: bagType === 'Normal' ? null : (form.cgsWidth2Cms || null),
        gmsPerBag: Number(form.gmsPerBag),
        fpsLengthInch: form.fpsLengthInch || null,
        fpsWidth1Inch: form.fpsWidth1Inch || null,
        fpsWidth2Inch: bagType === 'Normal' ? null : (form.fpsWidth2Inch || null),
        ozsPerBag: form.ozsPerBag || null,
      };
    } else {
      payload = {
        count: Number(form.count),
        sliverWeightLbs: Number(form.sliverWeightLbs),
      };
    }

    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/compositions/${type}/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', `${meta.shortTitle} code ${editingCode} updated.`);
      } else {
        await apiRequest(`/api/compositions/${type}`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', `New ${meta.shortTitle} record saved.`);
      }
      resetForm();
      await fetchRecords();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save record.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (id: string) => {
    try {
      await apiRequest(`/api/compositions/${type}/${id}/toggle`, { method: 'PATCH' });
      onNotify('success', 'Record activation status updated.');
      await fetchRecords();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to toggle status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/compositions/${type}/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify('success', `Code ${deleteTarget.codeNo} deleted.`);
      setDeleteTarget(null);
      await fetchRecords();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cannot delete record.');
      setDeleteTarget(null);
    }
  };

  const totalBatchPct = Number(batchItems.reduce((s, i) => s + i.percentage, 0).toFixed(2));
  const totalBatchJute = Number(batchItems.reduce((s, i) => s + i.juteReqd, 0).toFixed(2));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:text-[#A61C24] dark:hover:text-[#F87171] mb-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Composition Masters</span>
          </button>
          <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            {meta.title}
          </h1>
          <p className="mt-0.5 text-xs text-[#334155] dark:text-[#CBD5E1] tabular-nums">
            Code prefix: <span className="font-mono font-semibold text-[#A61C24] dark:text-[#E04F58]">{meta.code}</span> · {activeCount} active of {total} total
          </p>
        </div>
      </div>

      {/* Entry / Edit Form */}
      {(canCreate || (canEdit && editingId)) && (
        <form
          onSubmit={handleSave}
          className="p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">
              {editingId ? `Edit Code No. ${editingCode}` : `Add New Entry (Next Code: ${nextCode})`}
            </h2>
            {editingId && (
              <button type="button" onClick={resetForm} className="text-xs text-[#334155] hover:underline cursor-pointer">
                Cancel edit
              </button>
            )}
          </div>

          {type === 'packing' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className={labelCls}>Code No.</label>
                <input type="text" disabled value={editingCode ?? nextCode} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Quantity</label>
                <input type="number" step="any" min="0" required value={form.quantity ?? ''} onChange={(e) => setField('quantity', e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>UOM</label>
                <select required value={form.uom ?? ''} onChange={(e) => setField('uom', e.target.value)} className={inputCls}>
                  <option value="">Select UOM</option>
                  {PACKING_UOMS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Type</label>
                <select required value={form.type ?? ''} onChange={(e) => setField('type', e.target.value)} className={inputCls}>
                  <option value="">Select Quality Type</option>
                  {PACKING_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Package</label>
                <input type="text" required placeholder="e.g. Bales, Box, Rolls" value={form.packageForm ?? ''} onChange={(e) => setField('packageForm', e.target.value)} className={inputCls} />
              </div>
            </div>
          )}

          {(type === 'count_warp' || type === 'count_weft') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Code No.</label>
                <input type="text" disabled value={editingCode ?? nextCode} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>{type === 'count_warp' ? 'Warp Count' : 'Weft Count'}</label>
                <input type="number" step="any" required value={form.count ?? ''} onChange={(e) => setField('count', e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Number of Ply</label>
                <input type="number" min="1" value={form.numberOfPly ?? ''} onChange={(e) => setField('numberOfPly', e.target.value)} className={inputCls} />
              </div>
            </div>
          )}

          {(type === 'finisher_drawing_warp' ||
            type === 'finisher_drawing_weft' ||
            type === 'finisher_card_warp' ||
            type === 'finisher_card_weft') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Code No.</label>
                <input type="text" disabled value={editingCode ?? nextCode} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>{type.includes('warp') ? 'Warp Count' : 'Weft Count'}</label>
                <input type="number" step="any" required value={form.count ?? ''} onChange={(e) => setField('count', e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>
                  {type.includes('warp') ? 'Warp Sliver Wt (Lbs)' : 'Weft Sliver Wt (Lbs)'}
                </label>
                <input type="number" step="any" required value={form.sliverWeightLbs ?? ''} onChange={(e) => setField('sliverWeightLbs', e.target.value)} className={inputCls} />
              </div>
            </div>
          )}

          {type === 'ply' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Code No.</label>
                <input type="text" disabled value={editingCode ?? nextCode} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Count</label>
                <input type="number" step="any" required value={form.count ?? ''} onChange={(e) => setField('count', e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Ply</label>
                <input type="number" min="1" required value={form.ply ?? ''} onChange={(e) => setField('ply', e.target.value)} className={inputCls} />
              </div>
            </div>
          )}

          {type === 'fabric' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Code No.</label>
                  <input type="text" disabled value={editingCode ?? nextCode} className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Quality</label>
                  <input type="text" required placeholder="e.g. Hessian, Juco, Sacking" value={form.quality ?? ''} onChange={(e) => setField('quality', e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>No. of Threads</label>
                  <input type="number" value={form.noOfThreads ?? ''} onChange={(e) => setField('noOfThreads', e.target.value)} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                <div>
                  <h3 className="text-xs font-semibold text-[#A61C24] dark:text-[#E04F58] mb-3">CGS</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={labelCls}>Width (cm)</label>
                      <input type="number" step="any" value={form.cgsWidth ?? ''} onChange={(e) => setField('cgsWidth', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Ends</label>
                      <input type="number" step="any" value={form.cgsEnds ?? ''} onChange={(e) => setField('cgsEnds', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Picks</label>
                      <input type="number" step="any" value={form.cgsPicks ?? ''} onChange={(e) => setField('cgsPicks', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Gsm</label>
                      <input type="number" step="any" value={form.cgsGsm ?? ''} onChange={(e) => setField('cgsGsm', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Gms/Mtr</label>
                      <input type="number" step="any" value={form.cgsGmsMtr ?? ''} onChange={(e) => setField('cgsGmsMtr', e.target.value)} className={inputCls} />
                    </div>
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[#A61C24] dark:text-[#E04F58] mb-3">FPS</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className={labelCls}>Width (in)</label>
                      <input type="number" step="any" value={form.fpsWidth ?? ''} onChange={(e) => setField('fpsWidth', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Ends</label>
                      <input type="number" step="any" value={form.fpsEnds ?? ''} onChange={(e) => setField('fpsEnds', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Picks</label>
                      <input type="number" step="any" value={form.fpsPicks ?? ''} onChange={(e) => setField('fpsPicks', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Ozs/yd</label>
                      <input type="number" step="any" value={form.fpsOzsYd ?? ''} onChange={(e) => setField('fpsOzsYd', e.target.value)} className={inputCls} />
                    </div>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                <div>
                  <label className={labelCls}>Weight (in OZ)</label>
                  <input type="number" step="any" value={form.weightOz ?? ''} onChange={(e) => setField('weightOz', e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Length (in Inch)</label>
                  <input type="number" step="any" value={form.lengthInch ?? ''} onChange={(e) => setField('lengthInch', e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Warp (%)</label>
                  <input type="number" step="any" value={form.warpPct ?? ''} onChange={(e) => setField('warpPct', e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Weft (%)</label>
                  <input type="number" step="any" value={form.weftPct ?? ''} onChange={(e) => setField('weftPct', e.target.value)} className={inputCls} />
                </div>
              </div>
            </div>
          )}

          {type === 'bag' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-6">
                <div className="w-40">
                  <label className={labelCls}>Code No.</label>
                  <input type="text" disabled value={editingCode ?? nextCode} className={`${inputCls} font-mono`} />
                </div>
                <div className="pt-4 flex items-center gap-5">
                  {BAG_TYPES.map((bt) => (
                    <label key={bt} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="radio"
                        name="bagType"
                        checked={bagType === bt}
                        onChange={() => setBagType(bt)}
                        className="accent-[#A61C24]"
                      />
                      <span>{bt}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                <div>
                  <h3 className="text-xs font-semibold text-[#A61C24] dark:text-[#E04F58] mb-3">CGS</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className={labelCls}>Length (cms)</label>
                      <input type="number" step="any" required value={form.cgsLengthCms ?? ''} onChange={(e) => setField('cgsLengthCms', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Width 1 (cms)</label>
                      <input type="number" step="any" required value={form.cgsWidth1Cms ?? ''} onChange={(e) => setField('cgsWidth1Cms', e.target.value)} className={inputCls} />
                    </div>
                    {bagType !== 'Normal' && (
                      <div>
                        <label className={labelCls}>Width 2 (cms)</label>
                        <input type="number" step="any" value={form.cgsWidth2Cms ?? ''} onChange={(e) => setField('cgsWidth2Cms', e.target.value)} className={inputCls} />
                      </div>
                    )}
                    <div>
                      <label className={labelCls}>Gms/Bag</label>
                      <input type="number" step="any" required value={form.gmsPerBag ?? ''} onChange={(e) => setField('gmsPerBag', e.target.value)} className={inputCls} />
                    </div>
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[#A61C24] dark:text-[#E04F58] mb-3">FPS (Auto-converted)</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className={labelCls}>Length (inch)</label>
                      <input type="number" step="any" value={form.fpsLengthInch ?? ''} onChange={(e) => setField('fpsLengthInch', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Width 1 (inch)</label>
                      <input type="number" step="any" value={form.fpsWidth1Inch ?? ''} onChange={(e) => setField('fpsWidth1Inch', e.target.value)} className={inputCls} />
                    </div>
                    {bagType !== 'Normal' && (
                      <div>
                        <label className={labelCls}>Width 2 (inch)</label>
                        <input type="number" step="any" value={form.fpsWidth2Inch ?? ''} onChange={(e) => setField('fpsWidth2Inch', e.target.value)} className={inputCls} />
                      </div>
                    )}
                    <div>
                      <label className={labelCls}>Ozs/Bag</label>
                      <input type="number" step="any" value={form.ozsPerBag ?? ''} onChange={(e) => setField('ozsPerBag', e.target.value)} className={inputCls} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {(type === 'batch_warp' || type === 'batch_weft') && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Code No.</label>
                  <input type="text" disabled value={editingCode ?? nextCode} className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>{type === 'batch_warp' ? 'Warp Count' : 'Weft Count'}</label>
                  <input type="number" step="any" required value={form.count ?? ''} onChange={(e) => setField('count', e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Batch Name</label>
                  <input type="text" required placeholder="e.g. Laxmi, Hessian" value={form.batchName ?? ''} onChange={(e) => setField('batchName', e.target.value)} className={inputCls} />
                </div>
              </div>

              <div className="border border-[#CBD5E1] dark:border-[#243041] rounded-md overflow-hidden">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 bg-[#F1F5F9] dark:bg-[#0B1120] border-b border-[#CBD5E1] dark:border-[#243041]">
                  <input
                    type="text"
                    placeholder="Batch fiber grade (e.g. Daisee TD4)"
                    value={stagingBatch}
                    onChange={(e) => setStagingBatch(e.target.value)}
                    className={`${inputCls} sm:col-span-5`}
                  />
                  <input
                    type="number"
                    step="any"
                    placeholder="%"
                    value={stagingPct}
                    onChange={(e) => setStagingPct(e.target.value)}
                    className={`${inputCls} sm:col-span-2`}
                  />
                  <input
                    type="number"
                    step="any"
                    placeholder="Jute Reqd."
                    value={stagingJute}
                    onChange={(e) => setStagingJute(e.target.value)}
                    className={`${inputCls} sm:col-span-3`}
                  />
                  <button type="button" onClick={handleAddBatchItem} className={`${btnPrimaryCls} sm:col-span-2`}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add to list</span>
                  </button>
                </div>
                {batchItems.length > 0 && (
                  <table className="w-full text-xs">
                    <tbody>
                      {batchItems.map((it, idx) => (
                        <tr key={idx} className="border-b border-[#E2E8F0] dark:border-[#1E293B]">
                          <td className="px-4 py-2">{it.batch}</td>
                          <td className="px-4 py-2 font-mono tabular-nums text-right">{it.percentage}%</td>
                          <td className="px-4 py-2 font-mono tabular-nums text-right">{it.juteReqd.toFixed(2)}</td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setBatchItems((p) => p.filter((_, i) => i !== idx))}
                              className="text-[#B91C1C] hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[#F3F4F6] dark:bg-[#222832] font-semibold">
                        <td className="px-4 py-2">Total</td>
                        <td className={`px-4 py-2 font-mono tabular-nums text-right ${totalBatchPct !== 100 ? 'text-[#B45309] dark:text-[#FBBF24]' : ''}`}>
                          {totalBatchPct}%
                        </td>
                        <td className="px-4 py-2 font-mono tabular-nums text-right">{totalBatchJute.toFixed(2)}</td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={resetForm} className={btnSecondaryCls}>
              Reset
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editingId ? 'Update' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {/* Search, Quality Filter, Date Filter, Status & CSV Download */}
      <ModuleFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={`Search ${meta.shortTitle}...`}
        qualityValue={qualityFilter}
        onQualityChange={setQualityFilter}
        qualityLabel={qualityFilterMeta.label}
        qualityOptions={qualityOptions}
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        onDownloadCsv={handleDownloadCsv}
        csvDisabled={filteredRecords.length === 0}
        resultCount={filteredRecords.length}
        extra={
          <div className="flex items-center gap-1 p-1 bg-[#EAECEF] dark:bg-[#1E293B] rounded-md">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors capitalize cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-[#F1F5F9] shadow-xs'
                    : 'text-[#334155] dark:text-[#CBD5E1] hover:text-[#111827] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        }
      />

      {/* Data Table */}
      <div className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {type === 'bag' ? (
            <table className="w-full text-center text-[13px] border-collapse">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#1E293B] dark:text-[#E2E8F0]">
                <tr>
                  <th rowSpan={2} className="px-3 py-2.5 font-semibold border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap align-bottom">
                    #
                  </th>
                  <th rowSpan={2} className="px-3 py-2.5 font-semibold border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap align-bottom">
                    Code<br />No.
                  </th>
                  <th colSpan={5} className="px-3 py-2 font-semibold border border-[#CBD5E1] dark:border-[#334155] tracking-wide">
                    CGS
                  </th>
                  <th colSpan={4} className="px-3 py-2 font-semibold border border-[#CBD5E1] dark:border-[#334155] tracking-wide">
                    FPS
                  </th>
                  <th rowSpan={2} className="px-3 py-2.5 font-semibold border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap align-bottom">
                    Edit
                  </th>
                  <th rowSpan={2} className="px-3 py-2.5 font-semibold border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap align-bottom">
                    Activate /<br />Deactivate
                  </th>
                </tr>
                <tr>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Length<br />(cms)
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Type
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Width 1<br />(cms)
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Width 2<br />(cms)
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Gms/Bag
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Length<br />(inch)
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Width 1<br />(inch)
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Width 2<br />(inch)
                  </th>
                  <th className="px-3 py-2 font-medium border border-[#CBD5E1] dark:border-[#334155] whitespace-nowrap">
                    Ozs/Bag
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <SkeletonRows rows={6} cols={13} />
                ) : filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="p-8 text-center text-[#334155] dark:text-[#CBD5E1] border border-[#E2E8F0] dark:border-[#1E293B]">
                      No bag composition records match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((row, idx) => {
                    const id = String(row.id);
                    const codeNo = Number(row.codeNo);
                    const isActive = Boolean(row.isActive);
                    return (
                      <tr
                        key={id}
                        className={`hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors ${
                          idx % 2 === 1 ? 'bg-[#F8FAFC] dark:bg-[#0F172A]/40' : ''
                        } ${isActive ? '' : 'opacity-60'}`}
                      >
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">
                          {idx + 1}/{filteredRecords.length}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                          {codeNo}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagDim(row.cgsLengthCms)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] whitespace-nowrap">
                          {String(row.bagType)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagDim(row.cgsWidth1Cms)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagDim(row.cgsWidth2Cms)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagDim(row.gmsPerBag)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagInch(row.fpsLengthInch)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagDim(row.fpsWidth1Inch)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagDim(row.fpsWidth2Inch)}
                        </td>
                        <td className="px-3 py-2.5 border border-[#E2E8F0] dark:border-[#1E293B] font-mono tabular-nums">
                          {formatBagOzs(row.ozsPerBag)}
                        </td>
                        <td className="px-3 py-2 border border-[#E2E8F0] dark:border-[#1E293B] whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleEditRow(row)}
                                className="w-7 h-7 inline-flex items-center justify-center rounded border border-[#EA580C]/75 text-[#EA580C] dark:border-[#FB923C]/70 dark:text-[#FB923C] hover:bg-[#FFF7ED] dark:hover:bg-[#7C2D12]/30 transition-colors cursor-pointer"
                                title="Edit"
                                aria-label={`Edit bag code ${codeNo}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ id, codeNo })}
                                className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/50 text-[#B91C1C] dark:text-[#F87171] transition-colors cursor-pointer"
                                title="Delete"
                                aria-label={`Delete bag code ${codeNo}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 border border-[#E2E8F0] dark:border-[#1E293B]">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(id)}
                              className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-white transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-[#15803D] hover:bg-[#166534] dark:bg-[#16A34A] dark:hover:bg-[#15803D]'
                                  : 'bg-[#64748B] hover:bg-[#475569]'
                              }`}
                              title={isActive ? 'Active — click to deactivate' : 'Inactive — click to activate'}
                              aria-label={isActive ? `Deactivate code ${codeNo}` : `Activate code ${codeNo}`}
                            >
                              <Check className="w-4 h-4 stroke-[2.75]" />
                            </button>
                          ) : (
                            <span
                              className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-white ${
                                isActive ? 'bg-[#15803D]' : 'bg-[#64748B]'
                              }`}
                              title={isActive ? 'Active' : 'Inactive'}
                            >
                              <Check className="w-4 h-4 stroke-[2.75]" />
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-3 py-2.5 font-medium whitespace-nowrap">#</th>
                  <th className="px-3 py-2.5 font-medium whitespace-nowrap">Code No.</th>
                  {type === 'packing' && (
                    <>
                      <th className="px-3 py-2.5 font-medium text-right">Qty</th>
                      <th className="px-3 py-2.5 font-medium">UOM</th>
                      <th className="px-3 py-2.5 font-medium">Type</th>
                      <th className="px-3 py-2.5 font-medium">Package</th>
                    </>
                  )}
                  {(type === 'count_warp' || type === 'count_weft') && (
                    <>
                      <th className="px-3 py-2.5 font-medium text-right">{type === 'count_warp' ? 'Warp Count' : 'Weft Count'}</th>
                      <th className="px-3 py-2.5 font-medium text-right">Number of Ply</th>
                    </>
                  )}
                  {(type === 'finisher_drawing_warp' || type === 'finisher_drawing_weft' || type === 'finisher_card_warp' || type === 'finisher_card_weft') && (
                    <>
                      <th className="px-3 py-2.5 font-medium text-right">Count</th>
                      <th className="px-3 py-2.5 font-medium text-right">Sliver Wt (Lbs)</th>
                    </>
                  )}
                  {type === 'ply' && (
                    <>
                      <th className="px-3 py-2.5 font-medium text-right">Count</th>
                      <th className="px-3 py-2.5 font-medium text-right">Ply</th>
                    </>
                  )}
                  {type === 'fabric' && (
                    <>
                      <th className="px-3 py-2.5 font-medium">Quality</th>
                      <th className="px-3 py-2.5 font-medium text-right">CGS W</th>
                      <th className="px-3 py-2.5 font-medium text-right">Ends/Picks</th>
                      <th className="px-3 py-2.5 font-medium text-right">GSM</th>
                      <th className="px-3 py-2.5 font-medium text-right">Gms/Mtr</th>
                      <th className="px-3 py-2.5 font-medium text-right">FPS W (in)</th>
                      <th className="px-3 py-2.5 font-medium text-right">Ozs/Yd</th>
                      <th className="px-3 py-2.5 font-medium text-right">Mix %</th>
                    </>
                  )}
                  {(type === 'batch_warp' || type === 'batch_weft') && (
                    <>
                      <th className="px-3 py-2.5 font-medium text-right">Count</th>
                      <th className="px-3 py-2.5 font-medium">Batch Name</th>
                      <th className="px-3 py-2.5 font-medium">Batch</th>
                      <th className="px-3 py-2.5 font-medium text-right">%</th>
                      <th className="px-3 py-2.5 font-medium text-right">Jute Reqd.</th>
                    </>
                  )}
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {loading ? (
                  <SkeletonRows rows={6} cols={8} />
                ) : filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="p-8 text-center text-[#334155] dark:text-[#CBD5E1]">
                      No composition records match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((row, idx) => {
                    const id = String(row.id);
                    const codeNo = Number(row.codeNo);
                    const isActive = Boolean(row.isActive);
                    return (
                      <React.Fragment key={id}>
                        <tr className="hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors">
                          <td className="px-3 py-2.5 font-mono tabular-nums text-[#334155] dark:text-[#CBD5E1]">
                            {idx + 1}/{filteredRecords.length}
                          </td>
                          <td className="px-3 py-2.5 font-mono font-semibold tabular-nums">{codeNo}</td>
                          {type === 'packing' && (
                            <>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{String(row.quantity)}</td>
                              <td className="px-3 py-2.5">{String(row.uom)}</td>
                              <td className="px-3 py-2.5">{String(row.type)}</td>
                              <td className="px-3 py-2.5">{String(row.packageForm)}</td>
                            </>
                          )}
                          {(type === 'count_warp' || type === 'count_weft') && (
                            <>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.count as number)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.numberOfPly as number | null)}</td>
                            </>
                          )}
                          {(type === 'finisher_drawing_warp' || type === 'finisher_drawing_weft' || type === 'finisher_card_warp' || type === 'finisher_card_weft') && (
                            <>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.count as number)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.sliverWeightLbs as number, 2)}</td>
                            </>
                          )}
                          {type === 'ply' && (
                            <>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.count as number)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.ply as number)}</td>
                            </>
                          )}
                          {type === 'fabric' && (
                            <>
                              <td className="px-3 py-2.5 font-medium">{String(row.quality)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.cgsWidth as number | null)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">
                                {row.cgsEnds || row.cgsPicks ? `${formatNum(row.cgsEnds as number | null)}×${formatNum(row.cgsPicks as number | null)}` : '—'}
                              </td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.cgsGsm as number | null)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.cgsGmsMtr as number | null)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.fpsWidth as number | null)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.fpsOzsYd as number | null)}</td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">
                                {row.warpPct != null || row.weftPct != null ? `${row.warpPct ?? 0}/${row.weftPct ?? 0}` : '—'}
                              </td>
                            </>
                          )}
                          {(type === 'batch_warp' || type === 'batch_weft') && (
                            <>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(row.count as number)}</td>
                              <td className="px-3 py-2.5 font-medium">{String(row.batchName)}</td>
                              <td className="px-3 py-2.5">
                                <div className="space-y-0.5">
                                  {(row.items as BatchLineItem[]).map((it, i) => (
                                    <div key={i}>{it.batch}</div>
                                  ))}
                                  <div className="font-semibold text-[#334155] dark:text-[#CBD5E1] pt-0.5">Total</div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">
                                <div className="space-y-0.5">
                                  {(row.items as BatchLineItem[]).map((it, i) => (
                                    <div key={i}>{it.percentage}</div>
                                  ))}
                                  <div className="font-semibold pt-0.5">{String(row.totalPercentage)}</div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-right">
                                <div className="space-y-0.5">
                                  {(row.items as BatchLineItem[]).map((it, i) => (
                                    <div key={i}>{it.juteReqd.toFixed(2)}</div>
                                  ))}
                                  <div className="font-semibold pt-0.5">{Number(row.totalJuteReqd).toFixed(2)}</div>
                                </div>
                              </td>
                            </>
                          )}
                          <td className="px-3 py-2.5">
                            <StatusLabel status={isActive ? 'Active' : 'Inactive'} />
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleEditRow(row)}
                                    className="p-1.5 rounded hover:bg-[#EAECEF] dark:hover:bg-[#243041] text-[#374151] dark:text-[#CBD5E1] cursor-pointer"
                                    title="Edit"
                                    aria-label={`Edit code ${codeNo}`}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleActive(id)}
                                    className={`p-1.5 rounded hover:bg-[#EAECEF] dark:hover:bg-[#243041] cursor-pointer ${isActive ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#64748B]'}`}
                                    title={isActive ? 'Deactivate' : 'Activate'}
                                    aria-label={isActive ? `Deactivate code ${codeNo}` : `Activate code ${codeNo}`}
                                  >
                                    <Power className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ id, codeNo })}
                                  className="p-1.5 rounded hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/50 text-[#B91C1C] dark:text-[#F87171] cursor-pointer"
                                  title="Delete"
                                  aria-label={`Delete code ${codeNo}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Composition Record"
        message={`Are you sure you want to permanently delete ${meta.shortTitle} code ${deleteTarget?.codeNo}? Records referenced by existing qualities cannot be deleted and should be deactivated instead.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
