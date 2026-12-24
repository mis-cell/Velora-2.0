import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Edit3, Lock, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  BAG_END_PRODUCTS,
  END_PRODUCTS,
  FABRIC_END_PRODUCTS,
  QUALITY_GROUPS,
  getLockedFieldsForEndProduct,
  isQualityAdmin,
  type CompositionType,
  type EndProduct,
  type LockableQualityField,
  type QualityRecord,
  type SafeUser,
} from '../../../shared/types.ts';
import { ApiError, apiRequest, can } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar } from '../ui/ModuleFilterBar.tsx';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  ConfirmDialog,
  inputCls,
  labelCls,
  Modal,
  StatusLabel,
} from '../ui/Primitives.tsx';

interface DuplicateModalState {
  reason: string;
  existing: {
    id: string;
    qualityCode: number;
    qualityGroup: string;
    qualityNameCgs: string;
    endProduct: string;
    hsnCode: string;
    status: string;
  };
}

type PickerTab = {
  key: keyof Pick<
    QualityRecord,
    | 'wasCode'
    | 'wfsCode'
    | 'pCode'
    | 'fCode'
    | 'tCode'
    | 'wadCode'
    | 'wfdCode'
    | 'wafCode'
    | 'wffCode'
    | 'wabCode'
    | 'wfbCode'
    | 'bCode'
  >;
  compType: CompositionType;
  code: string;
  label: string;
};

const PICKER_TABS: PickerTab[] = [
  { key: 'wasCode', compType: 'count_warp', code: 'WAS', label: 'Unique Count Number (Warp)' },
  { key: 'wfsCode', compType: 'count_weft', code: 'WFS', label: 'Unique Count Number (Weft)' },
  { key: 'pCode', compType: 'packing', code: 'P', label: 'Unique Packing Qty & Form' },
  { key: 'fCode', compType: 'fabric', code: 'F', label: 'Unique Fabric Composition' },
  { key: 'tCode', compType: 'ply', code: 'T', label: 'Unique Ply Nos.' },
  { key: 'wadCode', compType: 'finisher_drawing_warp', code: 'WAD', label: 'Finisher Drawing (Warp)' },
  { key: 'wfdCode', compType: 'finisher_drawing_weft', code: 'WFD', label: 'Finisher Drawing (Weft)' },
  { key: 'wafCode', compType: 'finisher_card_warp', code: 'WAF', label: 'Finisher Card (Warp)' },
  { key: 'wffCode', compType: 'finisher_card_weft', code: 'WFF', label: 'Finisher Card (Weft)' },
  { key: 'wabCode', compType: 'batch_warp', code: 'WAB', label: 'Batch Composition (Warp)' },
  { key: 'wfbCode', compType: 'batch_weft', code: 'WFB', label: 'Batch Composition (Weft)' },
  { key: 'bCode', compType: 'bag', code: 'B', label: 'Unique Bag Composition' },
];

function emptyQualityForm(nextCode: number) {
  return {
    qualityCode: nextCode,
    oldQualityCode: '',
    endProduct: 'Yarn' as EndProduct,
    oddQuality: false,
    qualityGroup: '',
    groupDescription: '',
    baleWeightKgs: '',
    packsheetWeightKgs: '',
    qualityNameCgs: '',
    qualityNameFps: '',
    hsnCode: '',
    batchCode: '',
    standardMoisture: '17.5',
    noOfChatak: '',
    chatakConversionRate: '',
    twistPerInch: '',
    targetEfficiency: '',
    deliverySpeedRpm: '',
    calculationShot: '',
    rate: '',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    targetProductionDoffKg: '',
    targetProdPerMachineKg: '',
    standardProduction: '',
    standardSpindles: '',
    inputOutputRatio: '',
    factor: '',
    swTwReqdPerYard: '',
    finisherLength: '',
    cgsQualityWarp: '',
    fpsQualityWarp: '',
    cgsQualityWeft: '',
    fpsQualityWeft: '',
    cutLength: '',
    totalEnds: '',
    pCode: 0,
    fCode: 0,
    wasCode: 0,
    wfsCode: 0,
    tCode: 0,
    wadCode: 0,
    wfdCode: 0,
    wafCode: 0,
    wffCode: 0,
    wabCode: 0,
    wfbCode: 0,
    bCode: 0,
  };
}

export function QualityCreationView({
  user,
  onNotify,
}: {
  user: SafeUser;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<PickerTab>(PICKER_TABS[0]);
  const [tabRecords, setTabRecords] = useState<Record<string, unknown>[]>([]);
  const [nextCode, setNextCode] = useState(10997);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<QualityRecord['status'] | null>(null);
  const [form, setForm] = useState(() => emptyQualityForm(10997));
  const [matchedQualities, setMatchedQualities] = useState<QualityRecord[]>([]);
  const [qualityList, setQualityList] = useState<QualityRecord[]>([]);
  const [listSearch, setListSearch] = useState('');
  const [listQualityFilter, setListQualityFilter] = useState('all');
  const [listFromDate, setListFromDate] = useState('');
  const [listToDate, setListToDate] = useState('');
  const [duplicateAlert, setDuplicateAlert] = useState<DuplicateModalState | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<QualityRecord | null>(null);

  const canCreate = can(user, 'quality_creation', 'create');
  const canEdit = can(user, 'quality_creation', 'edit');
  const canDelete = can(user, 'quality_creation', 'delete');
  const isAdmin = isQualityAdmin(user);
  const isApprovedLocked = Boolean(editingId && editingStatus === 'Approved' && !isAdmin);
  const isBagProduct = BAG_END_PRODUCTS.includes(form.endProduct);
  const isFabricProduct = FABRIC_END_PRODUCTS.includes(form.endProduct);

  const lockedFieldSet = useMemo(() => {
    if (!isApprovedLocked) return new Set<LockableQualityField>();
    return new Set<LockableQualityField>(getLockedFieldsForEndProduct(form.endProduct));
  }, [isApprovedLocked, form.endProduct]);

  const isFieldLocked = (field: LockableQualityField) => lockedFieldSet.has(field);
  const isPickerTabLocked = (key: PickerTab['key']) => {
    if (key === 'fCode') return isFieldLocked('fCode');
    if (key === 'wasCode') return isFieldLocked('wasCode');
    if (key === 'wfsCode') return isFieldLocked('wfsCode');
    return false;
  };

  const loadMeta = useCallback(async () => {
    try {
      const [nc, qRes] = await Promise.all([
        apiRequest<{ nextCode: number }>('/api/qualities/next-code'),
        apiRequest<{ records: QualityRecord[] }>('/api/qualities?pageSize=500'),
      ]);
      setNextCode(nc.nextCode);
      if (!editingId) {
        setForm((p) => ({ ...p, qualityCode: nc.nextCode }));
      }
      setQualityList(qRes.records);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load qualities.');
    }
  }, [editingId, onNotify]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const qualityFilterOptions = useMemo(() => {
    const groups = new Set<string>(QUALITY_GROUPS);
    for (const q of qualityList) {
      if (q.qualityGroup) groups.add(q.qualityGroup);
    }
    return Array.from(groups).sort().map((g) => ({ value: g, label: g }));
  }, [qualityList]);

  const filteredQualityList = useMemo(() => {
    const s = listSearch.trim().toLowerCase();
    return qualityList.filter((q) => {
      if (listQualityFilter !== 'all' && q.qualityGroup !== listQualityFilter) return false;
      if (!matchesDateRange(q.effectiveFrom || q.createdAt, listFromDate, listToDate)) return false;
      if (!s) return true;
      return (
        String(q.qualityCode).includes(s) ||
        (q.oldQualityCode || '').toLowerCase().includes(s) ||
        q.qualityGroup.toLowerCase().includes(s) ||
        q.qualityNameCgs.toLowerCase().includes(s) ||
        q.qualityNameFps.toLowerCase().includes(s) ||
        q.endProduct.toLowerCase().includes(s) ||
        q.hsnCode.toLowerCase().includes(s) ||
        q.status.toLowerCase().includes(s)
      );
    });
  }, [qualityList, listSearch, listQualityFilter, listFromDate, listToDate]);

  const handleDownloadCsv = () => {
    downloadCsv(
      `velora-qualities-${todayFileStamp()}.csv`,
      ['Old Code', 'New Code', 'End Product', 'Quality Group', 'Quality Name (CGS)', 'Quality Name (FPS)', 'HSN Code', 'Effective From', 'Status'],
      filteredQualityList.map((q) => [
        q.oldQualityCode || '',
        q.qualityCode,
        q.endProduct,
        q.qualityGroup,
        q.qualityNameCgs,
        q.qualityNameFps,
        q.hsnCode,
        q.effectiveFrom || '',
        q.status,
      ])
    );
  };

  useEffect(() => {
    apiRequest<{ records: Record<string, unknown>[] }>(`/api/compositions/${activeTab.compType}?status=active`)
      .then((res) => setTabRecords(res.records))
      .catch(() => setTabRecords([]));
  }, [activeTab]);

  // Live duplicate composition matching
  useEffect(() => {
    const qs = new URLSearchParams({
      pCode: String(form.pCode),
      fCode: String(form.fCode),
      wasCode: String(form.wasCode),
      wfsCode: String(form.wfsCode),
      tCode: String(form.tCode),
      wadCode: String(form.wadCode),
      wfdCode: String(form.wfdCode),
      wafCode: String(form.wafCode),
      wffCode: String(form.wffCode),
      wabCode: String(form.wabCode),
      wfbCode: String(form.wfbCode),
      bCode: String(form.bCode),
      excludeId: editingId || '',
    });
    apiRequest<{ matches: QualityRecord[] }>(`/api/qualities/match?${qs.toString()}`)
      .then((res) => setMatchedQualities(res.matches))
      .catch(() => setMatchedQualities([]));
  }, [
    form.pCode,
    form.fCode,
    form.wasCode,
    form.wfsCode,
    form.tCode,
    form.wadCode,
    form.wfdCode,
    form.wafCode,
    form.wffCode,
    form.wabCode,
    form.wfbCode,
    form.bCode,
    editingId,
  ]);

  const handleRefresh = () => {
    setEditingId(null);
    setEditingStatus(null);
    setForm(emptyQualityForm(nextCode));
  };

  const handleEditQuality = (q: QualityRecord) => {
    setEditingId(q.id);
    setEditingStatus(q.status);
    setForm({
      qualityCode: q.qualityCode,
      oldQualityCode: q.oldQualityCode || '',
      endProduct: q.endProduct,
      oddQuality: q.oddQuality,
      qualityGroup: q.qualityGroup,
      groupDescription: q.groupDescription,
      baleWeightKgs: q.baleWeightKgs != null ? String(q.baleWeightKgs) : '',
      packsheetWeightKgs: q.packsheetWeightKgs != null ? String(q.packsheetWeightKgs) : '',
      qualityNameCgs: q.qualityNameCgs,
      qualityNameFps: q.qualityNameFps,
      hsnCode: q.hsnCode,
      batchCode: q.batchCode,
      standardMoisture: q.standardMoisture != null ? String(q.standardMoisture) : '',
      noOfChatak: q.noOfChatak != null ? String(q.noOfChatak) : '',
      chatakConversionRate: q.chatakConversionRate != null ? String(q.chatakConversionRate) : '',
      twistPerInch: q.twistPerInch != null ? String(q.twistPerInch) : '',
      targetEfficiency: q.targetEfficiency != null ? String(q.targetEfficiency) : '',
      deliverySpeedRpm: q.deliverySpeedRpm != null ? String(q.deliverySpeedRpm) : '',
      calculationShot: q.calculationShot != null ? String(q.calculationShot) : '',
      rate: q.rate != null ? String(q.rate) : '',
      effectiveFrom: q.effectiveFrom || '',
      targetProductionDoffKg: q.targetProductionDoffKg != null ? String(q.targetProductionDoffKg) : '',
      targetProdPerMachineKg: q.targetProdPerMachineKg != null ? String(q.targetProdPerMachineKg) : '',
      standardProduction: q.standardProduction != null ? String(q.standardProduction) : '',
      standardSpindles: q.standardSpindles != null ? String(q.standardSpindles) : '',
      inputOutputRatio: q.inputOutputRatio != null ? String(q.inputOutputRatio) : '',
      factor: q.factor != null ? String(q.factor) : '',
      swTwReqdPerYard: q.swTwReqdPerYard != null ? String(q.swTwReqdPerYard) : '',
      finisherLength: q.finisherLength != null ? String(q.finisherLength) : '',
      cgsQualityWarp: q.cgsQualityWarp || '',
      fpsQualityWarp: q.fpsQualityWarp || '',
      cgsQualityWeft: q.cgsQualityWeft || '',
      fpsQualityWeft: q.fpsQualityWeft || '',
      cutLength: q.cutLength != null ? String(q.cutLength) : '',
      totalEnds: q.totalEnds != null ? String(q.totalEnds) : '',
      pCode: q.pCode,
      fCode: q.fCode,
      wasCode: q.wasCode,
      wfsCode: q.wfsCode,
      tCode: q.tCode,
      wadCode: q.wadCode,
      wfdCode: q.wfdCode,
      wafCode: q.wafCode,
      wffCode: q.wffCode,
      wabCode: q.wabCode,
      wfbCode: q.wfbCode,
      bCode: q.bCode,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    // Instant client-side duplicate check (also enforced server-side with HTTP 409)
    const normName = form.qualityNameCgs.trim().toLowerCase();
    const nameDup = qualityList.find(
      (q) => q.id !== editingId && normName && q.qualityNameCgs.trim().toLowerCase() === normName
    );
    if (nameDup) {
      setDuplicateAlert({
        reason: `A quality with the name "${nameDup.qualityNameCgs}" already exists (Code ${nameDup.qualityCode}).`,
        existing: {
          id: nameDup.id,
          qualityCode: nameDup.qualityCode,
          qualityGroup: nameDup.qualityGroup,
          qualityNameCgs: nameDup.qualityNameCgs,
          endProduct: nameDup.endProduct,
          hsnCode: nameDup.hsnCode,
          status: nameDup.status,
        },
      });
      return;
    }

    const compDup = matchedQualities.find((q) => q.id !== editingId);
    if (compDup) {
      setDuplicateAlert({
        reason: `A quality with the exact same composition combination already exists (Code ${compDup.qualityCode}).`,
        existing: {
          id: compDup.id,
          qualityCode: compDup.qualityCode,
          qualityGroup: compDup.qualityGroup,
          qualityNameCgs: compDup.qualityNameCgs,
          endProduct: compDup.endProduct,
          hsnCode: compDup.hsnCode,
          status: compDup.status,
        },
      });
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/qualities/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        onNotify('success', `Quality ${form.qualityCode} updated.`);
      } else {
        const res = await apiRequest<{ record: QualityRecord }>('/api/qualities', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        onNotify('success', `Quality ${res.record.qualityCode} created and submitted for approval.`);
      }
      handleRefresh();
      await loadMeta();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.data?.duplicate) {
        const ex = err.data.existingQuality as DuplicateModalState['existing'] | undefined;
        if (ex) {
          setDuplicateAlert({
            reason: typeof err.data.reason === 'string' ? err.data.reason : err.message,
            existing: ex,
          });
          return;
        }
      }
      onNotify('error', err instanceof Error ? err.message : 'Unable to save quality.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/qualities/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify('success', `Quality ${deleteTarget.qualityCode} deleted.`);
      setDeleteTarget(null);
      await loadMeta();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete quality.');
      setDeleteTarget(null);
    }
  };

  const setF = (k: keyof typeof form, v: string | number | boolean) =>
    setForm((prev) => ({ ...prev, [k]: v }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            Quality Creation / Updation
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="end-product-select" className="text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] whitespace-nowrap">
              End Product
            </label>
            <select
              id="end-product-select"
              value={form.endProduct}
              disabled={isApprovedLocked}
              onChange={(e) => setF('endProduct', e.target.value as EndProduct)}
              className={`${inputCls} w-44 py-1.5`}
              title={isApprovedLocked ? 'Locked on approved quality — Admin only' : undefined}
            >
              {END_PRODUCTS.map((ep) => (
                <option key={ep} value={ep}>{ep}</option>
              ))}
            </select>
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#CBD5E1] dark:border-[#243041] bg-white dark:bg-[#111827] text-xs font-medium cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={form.oddQuality}
              onChange={(e) => setF('oddQuality', e.target.checked)}
              className="accent-[#A61C24]"
            />
            <span>Odd Quality</span>
          </label>
        </div>
      </div>

      {/* Composition Picker Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left vertical tabs */}
        <div className="lg:col-span-3 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg p-2 space-y-0.5 max-h-[380px] overflow-y-auto">
          {PICKER_TABS.map((tab) => {
            const active = activeTab.key === tab.key;
            const selectedCode = form[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs font-medium transition-colors text-left cursor-pointer ${
                  active
                    ? 'bg-[#A61C24] text-white'
                    : 'text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#222832]'
                }`}
              >
                <span className="truncate flex items-center gap-1.5">
                  {isPickerTabLocked(tab.key) && <Lock className="w-3 h-3 shrink-0 opacity-80" />}
                  <span className="truncate">{tab.label}</span>
                </span>
                <span className={`font-mono text-[12.5px] shrink-0 ${active ? 'text-white/90' : selectedCode > 0 ? 'text-[#A61C24] dark:text-[#E04F58] font-semibold' : 'text-[#9CA3AF]'}`}>
                  {selectedCode > 0 ? `${tab.code}${selectedCode}` : tab.code}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right selector table */}
        <div className="lg:col-span-9 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden flex flex-col max-h-[380px]">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#CBD5E1] dark:border-[#243041] bg-[#F1F5F9] dark:bg-[#0B1120]">
            <h2 className="text-xs font-semibold text-[#111827] dark:text-[#F1F5F9] flex items-center gap-1.5">
              {isPickerTabLocked(activeTab.key) && <Lock className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" />}
              <span>{activeTab.label} — {activeTab.code}</span>
              {isPickerTabLocked(activeTab.key) && (
                <span className="text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24] ml-1">
                  (Locked — Admin only)
                </span>
              )}
            </h2>
            <button
              type="button"
              disabled={isPickerTabLocked(activeTab.key)}
              onClick={() => setF(activeTab.key, 0)}
              className="text-xs text-[#A61C24] dark:text-[#F87171] hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline"
            >
              Un-select ({form[activeTab.key] > 0 ? `Selected: ${form[activeTab.key]}` : 'None'})
            </button>
          </div>
          <div className="overflow-auto flex-1">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white dark:bg-[#111827] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-3 py-2 font-medium w-14">Pick</th>
                  <th className="px-3 py-2 font-medium w-20">Code No.</th>
                  <th className="px-3 py-2 font-medium">Specification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {tabRecords.map((rec) => {
                  const codeNo = Number(rec.codeNo);
                  const selected = form[activeTab.key] === codeNo;
                  const tabLocked = isPickerTabLocked(activeTab.key);
                  const summary =
                    activeTab.compType === 'packing'
                      ? `${rec.quantity} ${rec.uom} · ${rec.type} · ${rec.packageForm}`
                      : activeTab.compType === 'fabric'
                        ? `${rec.quality} · CGS ${rec.cgsWidth ?? '—'}cm / ${rec.cgsGsm ?? '—'} GSM · FPS ${rec.fpsWidth ?? '—'}" / ${rec.fpsOzsYd ?? '—'} oz`
                        : activeTab.compType === 'bag'
                          ? `${rec.bagType} · ${rec.cgsLengthCms}×${rec.cgsWidth1Cms}cm · ${rec.gmsPerBag}g (${rec.ozsPerBag} oz)`
                          : activeTab.compType === 'batch_warp' || activeTab.compType === 'batch_weft'
                            ? `Count ${rec.count} · ${rec.batchName} (${rec.totalPercentage}% / ${rec.totalJuteReqd})`
                            : activeTab.compType === 'ply'
                              ? `Count ${rec.count} · Ply ${rec.ply}`
                              : rec.sliverWeightLbs !== undefined
                                ? `Count ${rec.count} · Sliver Wt ${rec.sliverWeightLbs} Lbs`
                                : `Count ${rec.count}${rec.numberOfPly ? ` · ${rec.numberOfPly} Ply` : ''}`;

                  return (
                    <tr
                      key={String(rec.id)}
                      onClick={() => {
                        if (!tabLocked) setF(activeTab.key, codeNo);
                      }}
                      className={`transition-colors ${
                        tabLocked
                          ? 'opacity-65 cursor-not-allowed'
                          : 'cursor-pointer'
                      } ${
                        selected
                          ? 'bg-[#F9ECEC] dark:bg-[#A61C24]/20'
                          : tabLocked ? '' : 'hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="radio"
                          name={`picker-${activeTab.key}`}
                          checked={selected}
                          disabled={tabLocked}
                          onChange={() => {
                            if (!tabLocked) setF(activeTab.key, codeNo);
                          }}
                          className="accent-[#A61C24] disabled:cursor-not-allowed"
                          aria-label={`Select code ${codeNo}`}
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold tabular-nums">{codeNo}</td>
                      <td className="px-3 py-2">{summary}</td>
                    </tr>
                  );
                })}
                {tabRecords.length === 0 && (
                  <tr>
                    <td colSpan={3} className="p-6 text-center text-[#334155] dark:text-[#CBD5E1]">
                      No active entries in this master.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Main 26-Field Quality Form + Matched List */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="xl:col-span-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg p-5 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3 mb-2">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">
              {editingId ? `Editing Quality ${form.qualityCode}` : 'Quality Specification Details'}
            </h2>
            {editingId && editingStatus === 'Approved' && (
              <StatusLabel status="Approved" />
            )}
          </div>

          {editingId && editingStatus === 'Approved' && (
            isApprovedLocked ? (
              <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-md bg-[#FFFBEB] dark:bg-[#451A03]/40 border border-[#FCD34D] dark:border-[#92400E] text-xs text-[#92400E] dark:text-[#FDE68A]">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This quality is approved. Fixed fields for <strong>{form.endProduct}</strong> are locked and can only be edited by an Administrator.
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-md bg-[#F0FDF4] dark:bg-[#14532D]/30 border border-[#86EFAC] dark:border-[#166534] text-xs text-[#166534] dark:text-[#86EFAC]">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Approved quality — all fixed fields are unlocked for Administrator editing.
                </span>
              </div>
            )
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>Quality Code</span>
                <Lock className="w-3 h-3 text-[#64748B]" />
              </label>
              <input type="text" disabled value={form.qualityCode} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>Old Quality Code</span>
                {isFieldLocked('oldQualityCode') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <input type="text" disabled={isFieldLocked('oldQualityCode')} value={form.oldQualityCode} onChange={(e) => setF('oldQualityCode', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>Quality Group</span>
                {isFieldLocked('qualityGroup') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <select required disabled={isFieldLocked('qualityGroup')} value={form.qualityGroup} onChange={(e) => setF('qualityGroup', e.target.value)} className={inputCls}>
                <option value="">Select Group</option>
                {QUALITY_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>HSN Code</span>
                {isFieldLocked('hsnCode') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <input type="text" required disabled={isFieldLocked('hsnCode')} value={form.hsnCode} onChange={(e) => setF('hsnCode', e.target.value)} placeholder="e.g. 53071010" className={`${inputCls} font-mono`} />
            </div>
          </div>

          <div>
            <label className={`${labelCls} flex items-center gap-1`}>
              <span>Group Description</span>
              {isFieldLocked('groupDescription') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
            </label>
            <input type="text" required disabled={isFieldLocked('groupDescription')} value={form.groupDescription} onChange={(e) => setF('groupDescription', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={`${labelCls} flex items-center gap-1`}>
              <span>{isFabricProduct ? 'Quality Name / Description (CGS)' : 'Quality Name (CGS)'}</span>
              {isFieldLocked('qualityNameCgs') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
            </label>
            <input type="text" required disabled={isFieldLocked('qualityNameCgs')} value={form.qualityNameCgs} onChange={(e) => setF('qualityNameCgs', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={`${labelCls} flex items-center gap-1`}>
              <span>{isFabricProduct ? 'Quality Name / Description (FPS)' : 'Quality Name (FPS)'}</span>
              {isFieldLocked('qualityNameFps') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
            </label>
            <input type="text" disabled={isFieldLocked('qualityNameFps')} value={form.qualityNameFps} onChange={(e) => setF('qualityNameFps', e.target.value)} placeholder="Defaults to CGS name if left blank" className={inputCls} />
          </div>

          {(isBagProduct || isFabricProduct) && (
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
              {isBagProduct && (
                <>
                  <div>
                    <label className={`${labelCls} flex items-center gap-1`}>
                      <span>Fabric Code</span>
                      {isFieldLocked('fCode') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
                    </label>
                    <input type="text" disabled value={form.fCode > 0 ? `F${form.fCode}` : 'Not selected'} className={`${inputCls} font-mono`} />
                  </div>
                  <div>
                    <label className={`${labelCls} flex items-center gap-1`}>
                      <span>Cut Length</span>
                      {isFieldLocked('cutLength') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
                    </label>
                    <input type="number" step="any" disabled={isFieldLocked('cutLength')} value={form.cutLength} onChange={(e) => setF('cutLength', e.target.value)} className={inputCls} />
                  </div>
                </>
              )}
              {isFabricProduct && (
                <div className="col-span-2">
                  <label className={`${labelCls} flex items-center gap-1`}>
                    <span>Total Ends</span>
                    {isFieldLocked('totalEnds') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
                  </label>
                  <input type="number" step="any" disabled={isFieldLocked('totalEnds')} value={form.totalEnds} onChange={(e) => setF('totalEnds', e.target.value)} className={inputCls} />
                </div>
              )}
              <div>
                <label className={`${labelCls} flex items-center gap-1`}>
                  <span>CGS Quality (Warp)</span>
                  {isFieldLocked('cgsQualityWarp') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
                </label>
                <input type="text" disabled={isFieldLocked('cgsQualityWarp')} value={form.cgsQualityWarp} onChange={(e) => setF('cgsQualityWarp', e.target.value)} className={inputCls} />
              </div>
              {isBagProduct && (
                <div>
                  <label className={`${labelCls} flex items-center gap-1`}>
                    <span>FPS Quality (Warp)</span>
                    {isFieldLocked('fpsQualityWarp') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
                  </label>
                  <input type="text" disabled={isFieldLocked('fpsQualityWarp')} value={form.fpsQualityWarp} onChange={(e) => setF('fpsQualityWarp', e.target.value)} className={inputCls} />
                </div>
              )}
              <div>
                <label className={`${labelCls} flex items-center gap-1`}>
                  <span>CGS Quality (Weft)</span>
                  {isFieldLocked('cgsQualityWeft') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
                </label>
                <input type="text" disabled={isFieldLocked('cgsQualityWeft')} value={form.cgsQualityWeft} onChange={(e) => setF('cgsQualityWeft', e.target.value)} className={inputCls} />
              </div>
              {isBagProduct && (
                <div>
                  <label className={`${labelCls} flex items-center gap-1`}>
                    <span>FPS Quality (Weft)</span>
                    {isFieldLocked('fpsQualityWeft') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
                  </label>
                  <input type="text" disabled={isFieldLocked('fpsQualityWeft')} value={form.fpsQualityWeft} onChange={(e) => setF('fpsQualityWeft', e.target.value)} className={inputCls} />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>Bale Weight (kgs)</span>
                {isFieldLocked('baleWeightKgs') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <input type="number" step="any" disabled={isFieldLocked('baleWeightKgs')} value={form.baleWeightKgs} onChange={(e) => setF('baleWeightKgs', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>Packsheet Weight (kgs)</span>
                {isFieldLocked('packsheetWeightKgs') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <input type="number" step="any" disabled={isFieldLocked('packsheetWeightKgs')} value={form.packsheetWeightKgs} onChange={(e) => setF('packsheetWeightKgs', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Batch Code</label>
              <input type="text" value={form.batchCode} onChange={(e) => setF('batchCode', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>Standard Moisture</span>
                {isFieldLocked('standardMoisture') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <input type="number" step="any" disabled={isFieldLocked('standardMoisture')} value={form.standardMoisture} onChange={(e) => setF('standardMoisture', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>No. of Chatak</span>
                {isFieldLocked('noOfChatak') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <input type="number" step="any" disabled={isFieldLocked('noOfChatak')} value={form.noOfChatak} onChange={(e) => setF('noOfChatak', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={`${labelCls} flex items-center gap-1`}>
                <span>Chatak Conversion Rate</span>
                {isFieldLocked('chatakConversionRate') && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />}
              </label>
              <input type="number" step="any" disabled={isFieldLocked('chatakConversionRate')} value={form.chatakConversionRate} onChange={(e) => setF('chatakConversionRate', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Twist/inch</label>
              <input type="number" step="any" value={form.twistPerInch} onChange={(e) => setF('twistPerInch', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Target efficiency</label>
              <input type="number" step="any" value={form.targetEfficiency} onChange={(e) => setF('targetEfficiency', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Delivery Speed (RPM)</label>
              <input type="number" step="any" value={form.deliverySpeedRpm} onChange={(e) => setF('deliverySpeedRpm', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Calculation Shot</label>
              <input type="number" step="any" value={form.calculationShot} onChange={(e) => setF('calculationShot', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Rate</label>
              <input type="number" step="any" value={form.rate} onChange={(e) => setF('rate', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Effective From</label>
              <input type="date" value={form.effectiveFrom} onChange={(e) => setF('effectiveFrom', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Target Prod. DOFF (Kg)</label>
              <input type="number" step="any" value={form.targetProductionDoffKg} onChange={(e) => setF('targetProductionDoffKg', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Target Prod. / Machine (Kg)</label>
              <input type="number" step="any" value={form.targetProdPerMachineKg} onChange={(e) => setF('targetProdPerMachineKg', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Standard Production</label>
              <input type="number" step="any" value={form.standardProduction} onChange={(e) => setF('standardProduction', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Standard Spindles</label>
              <input type="number" step="any" value={form.standardSpindles} onChange={(e) => setF('standardSpindles', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Input Output Ratio</label>
              <input type="number" step="any" value={form.inputOutputRatio} onChange={(e) => setF('inputOutputRatio', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Factor</label>
              <input type="number" step="any" value={form.factor} onChange={(e) => setF('factor', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>SW. TW. REQD PER YARD</label>
              <input type="number" step="any" value={form.swTwReqdPerYard} onChange={(e) => setF('swTwReqdPerYard', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Finisher Length</label>
              <input type="number" step="any" value={form.finisherLength} onChange={(e) => setF('finisherLength', e.target.value)} className={inputCls} />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
            <button type="button" onClick={handleRefresh} className={btnSecondaryCls}>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            {(editingId ? canEdit : canCreate) && (
              <button type="submit" disabled={saving} className={btnPrimaryCls}>
                {saving ? 'Saving...' : editingId ? 'Update' : 'Save'}
              </button>
            )}
          </div>
        </form>

        {/* Right Side: Matched List + Quality List */}
        <div className="xl:col-span-7 space-y-5">
          {/* Composition Matched Quality List */}
          <section className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#CBD5E1] dark:border-[#243041] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#A61C24] dark:text-[#F87171]">
                Composition Matched Quality List
              </h2>
              <span className="font-mono text-xs text-[#334155] dark:text-[#CBD5E1] tabular-nums">
                {matchedQualities.length} match{matchedQualities.length === 1 ? '' : 'es'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Code</th>
                    <th className="px-3 py-2 font-medium">CGS Name</th>
                    <th className="px-3 py-2 font-medium">HSNC</th>
                    <th className="px-3 py-2 font-medium">Composition Code Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                  {matchedQualities.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-[#334155] dark:text-[#CBD5E1]">
                        No existing qualities match this exact composition signature.
                      </td>
                    </tr>
                  ) : (
                    matchedQualities.map((m) => (
                      <tr key={m.id} className="bg-[#FEF3C7]/40 dark:bg-[#451A03]/20">
                        <td className="px-3 py-2 font-mono font-semibold tabular-nums">{m.qualityCode}</td>
                        <td className="px-3 py-2 max-w-[200px] truncate">{m.qualityNameCgs}</td>
                        <td className="px-3 py-2 font-mono">{m.hsnCode}</td>
                        <td className="px-3 py-2 font-mono text-[12.5px]">{m.codeDescription}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Quality List */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">Quality List</h2>
            <ModuleFilterBar
              search={listSearch}
              onSearchChange={setListSearch}
              searchPlaceholder="Search quality code, name, group, HSN..."
              qualityValue={listQualityFilter}
              onQualityChange={setListQualityFilter}
              qualityLabel="All Quality Groups"
              qualityOptions={qualityFilterOptions}
              fromDate={listFromDate}
              onFromDateChange={setListFromDate}
              toDate={listToDate}
              onToDateChange={setListToDate}
              onDownloadCsv={handleDownloadCsv}
              csvDisabled={filteredQualityList.length === 0}
              resultCount={filteredQualityList.length}
            />
            <div className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[560px]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Old</th>
                      <th className="px-3 py-2 font-medium">New</th>
                      <th className="px-3 py-2 font-medium">Group</th>
                      <th className="px-3 py-2 font-medium">Name</th>
                      <th className="px-3 py-2 font-medium">HSNC</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {filteredQualityList.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-[#334155] dark:text-[#CBD5E1]">
                          No qualities match your current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredQualityList.map((q) => (
                        <tr key={q.id} className="hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]">
                          <td className="px-3 py-2.5 font-mono tabular-nums text-[#334155] dark:text-[#CBD5E1]">{q.oldQualityCode || '—'}</td>
                          <td className="px-3 py-2.5 font-mono font-semibold tabular-nums">{q.qualityCode}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">{q.qualityGroup}</td>
                          <td className="px-3 py-2.5 max-w-[200px] truncate" title={q.qualityNameCgs}>{q.qualityNameCgs}</td>
                          <td className="px-3 py-2.5 font-mono">{q.hsnCode}</td>
                          <td className="px-3 py-2.5"><StatusLabel status={q.status} /></td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => handleEditQuality(q)}
                                  className="p-1.5 rounded hover:bg-[#EAECEF] dark:hover:bg-[#243041] text-[#374151] dark:text-[#CBD5E1] cursor-pointer"
                                  aria-label={`Edit quality ${q.qualityCode}`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(q)}
                                  className="p-1.5 rounded hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/50 text-[#B91C1C] dark:text-[#F87171] cursor-pointer"
                                  aria-label={`Delete quality ${q.qualityCode}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Duplicate Quality Popup Modal */}
      <Modal
        open={Boolean(duplicateAlert)}
        onClose={() => setDuplicateAlert(null)}
        title="Quality Already Exists"
        size="sm"
      >
        {duplicateAlert && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#B45309] dark:text-[#FBBF24]" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  This quality already exists.
                </p>
                <p className="text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                  {duplicateAlert.reason}
                </p>
              </div>
            </div>
            <div className="p-3 bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#CBD5E1] dark:border-[#243041] rounded-md text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#475569] dark:text-[#94A3B8]">Quality Code</span>
                <span className="font-mono font-semibold">{duplicateAlert.existing.qualityCode}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#475569] dark:text-[#94A3B8]">Group</span>
                <span className="font-medium">{duplicateAlert.existing.qualityGroup}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-[#475569] dark:text-[#94A3B8] shrink-0">Quality Name</span>
                <span className="font-medium text-right">{duplicateAlert.existing.qualityNameCgs}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#475569] dark:text-[#94A3B8]">End Product / HSN</span>
                <span className="font-mono">{duplicateAlert.existing.endProduct} / {duplicateAlert.existing.hsnCode}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#475569] dark:text-[#94A3B8]">Status</span>
                <StatusLabel status={duplicateAlert.existing.status} />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const existingFull = qualityList.find((q) => q.id === duplicateAlert.existing.id);
                    setDuplicateAlert(null);
                    if (existingFull) handleEditQuality(existingFull);
                  }}
                  className={btnSecondaryCls}
                >
                  Load Existing
                </button>
              )}
              <button
                type="button"
                onClick={() => setDuplicateAlert(null)}
                className={btnPrimaryCls}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Quality Record"
        message={`Delete quality ${deleteTarget?.qualityCode} (${deleteTarget?.qualityGroup})? This action is permanently recorded in the audit log.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
