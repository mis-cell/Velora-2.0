import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { QualityRecord, SafeUser } from '../../../shared/types.ts';
import { apiRequest, can, formatNum } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar } from '../ui/ModuleFilterBar.tsx';
import { btnPrimaryCls, inputCls, labelCls, SkeletonRows } from '../ui/Primitives.tsx';

type BuyerQualityRow = QualityRecord & { packingDisplay: string };

export function BuyerDescriptionView({
  user,
  onNotify,
}: {
  user: SafeUser;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [qualityFilter, setQualityFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [rows, setRows] = useState<BuyerQualityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [groupDescription, setGroupDescription] = useState('');
  const [baleWeightKgs, setBaleWeightKgs] = useState('');
  const [packsheetWeightKgs, setPacksheetWeightKgs] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = can(user, 'buyer_description', 'edit');
  const canDelete = can(user, 'buyer_description', 'delete');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ records: BuyerQualityRow[] }>('/api/buyer-descriptions');
      setRows(res.records);
      setSelectedId((prev) => {
        if (prev && res.records.some((r) => r.id === prev)) return prev;
        return res.records[0]?.id || null;
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load buyer descriptions.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const qualityOptions = useMemo(() => {
    const groups = new Set<string>();
    for (const r of rows) {
      if (r.qualityGroup) groups.add(r.qualityGroup);
    }
    return Array.from(groups).sort().map((g) => ({ value: g, label: g }));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (qualityFilter !== 'all' && r.qualityGroup !== qualityFilter) return false;
      if (!matchesDateRange(r.effectiveFrom || r.updatedAt || r.createdAt, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        String(r.qualityCode).includes(s) ||
        r.qualityGroup.toLowerCase().includes(s) ||
        r.qualityNameCgs.toLowerCase().includes(s) ||
        r.qualityNameFps.toLowerCase().includes(s) ||
        r.groupDescription.toLowerCase().includes(s) ||
        r.endProduct.toLowerCase().includes(s) ||
        r.buyerDescriptions.some((bd) => bd.description.toLowerCase().includes(s))
      );
    });
  }, [rows, search, qualityFilter, fromDate, toDate]);

  const handleDownloadCsv = () => {
    downloadCsv(
      `velora-buyer-descriptions-${todayFileStamp()}.csv`,
      ['#', 'Quality Code', 'Group', 'End Product', 'CGS Name', 'FPS Name', 'Group Description', 'Packing', 'Bale Wt (kgs)', 'Pack Sheet Wt (kgs)', 'Buyer Descriptions'],
      filteredRows.map((r, idx) => [
        idx + 1,
        r.qualityCode,
        r.qualityGroup,
        r.endProduct,
        r.qualityNameCgs,
        r.qualityNameFps,
        r.groupDescription,
        r.packingDisplay,
        r.baleWeightKgs ?? '',
        r.packsheetWeightKgs ?? '',
        r.buyerDescriptions.map((bd) => bd.description).join('; '),
      ])
    );
  };

  const selected = rows.find((r) => r.id === selectedId) || null;

  useEffect(() => {
    if (!selected) return;
    setGroupDescription(selected.groupDescription);
    setBaleWeightKgs(selected.baleWeightKgs != null ? String(selected.baleWeightKgs) : '');
    setPacksheetWeightKgs(selected.packsheetWeightKgs != null ? String(selected.packsheetWeightKgs) : '');
    setNewDescription('');
  }, [selected]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await apiRequest(`/api/buyer-descriptions/${selected.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          groupDescription,
          baleWeightKgs: baleWeightKgs === '' ? null : Number(baleWeightKgs),
          packsheetWeightKgs: packsheetWeightKgs === '' ? null : Number(packsheetWeightKgs),
          newDescription: newDescription.trim(),
        }),
      });
      onNotify('success', `Buyer description saved for quality ${selected.qualityCode}.`);
      setNewDescription('');
      await fetchRows();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save buyer description.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!selected) return;
    try {
      await apiRequest(`/api/buyer-descriptions/${selected.id}/entries/${entryId}`, {
        method: 'DELETE',
      });
      onNotify('success', 'Buyer description entry removed.');
      await fetchRows();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete entry.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
          Quality Buyer Description
        </h1>
        <p className="mt-0.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
          Maintain buyer-facing descriptions, group descriptions, bale weights, and packsheet weights.
        </p>
      </div>

      {/* Search, Quality Filter, Date Filter & CSV Download */}
      <ModuleFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search quality code, name, description..."
        qualityValue={qualityFilter}
        onQualityChange={setQualityFilter}
        qualityLabel="All Quality Groups"
        qualityOptions={qualityOptions}
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        onDownloadCsv={handleDownloadCsv}
        csvDisabled={filteredRows.length === 0}
        resultCount={filteredRows.length}
      />

      {/* Master List */}
      <div className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
              <tr>
                <th className="px-3 py-2.5 font-medium">#</th>
                <th className="px-3 py-2.5 font-medium">Code</th>
                <th className="px-3 py-2.5 font-medium">CGS</th>
                <th className="px-3 py-2.5 font-medium">FPS</th>
                <th className="px-3 py-2.5 font-medium">Group Description</th>
                <th className="px-3 py-2.5 font-medium">Product</th>
                <th className="px-3 py-2.5 font-medium">Packing</th>
                <th className="px-3 py-2.5 font-medium text-right">Bale Wt. (kgs)</th>
                <th className="px-3 py-2.5 font-medium text-right">Pack Sheet Wt. (kgs)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {loading ? (
                <SkeletonRows rows={5} cols={9} />
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-[#334155] dark:text-[#CBD5E1]">
                    No qualities match your current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r, idx) => {
                  const isSel = r.id === selectedId;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedId(r.id)}
                      className={`cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-[#F9ECEC] dark:bg-[#A61C24]/20'
                          : 'hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[#334155] dark:text-[#CBD5E1]">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono font-semibold tabular-nums">{r.qualityCode}</td>
                      <td className="px-3 py-2.5 max-w-[200px] truncate" title={r.qualityNameCgs}>{r.qualityNameCgs}</td>
                      <td className="px-3 py-2.5 max-w-[200px] truncate" title={r.qualityNameFps}>{r.qualityNameFps}</td>
                      <td className="px-3 py-2.5 max-w-[180px] truncate" title={r.groupDescription}>{r.groupDescription}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{r.endProduct}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{r.packingDisplay}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(r.baleWeightKgs, 3)}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatNum(r.packsheetWeightKgs, 3)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Quality Editor Panel */}
      {selected && (
        <section className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg p-5 space-y-4">
          <div className="pb-3 border-b border-[#E2E8F0] dark:border-[#1E293B]">
            <p className="text-xs font-semibold text-[#A61C24] dark:text-[#F87171]">Selected Quality</p>
            <p className="mt-1 text-sm font-medium text-[#111827] dark:text-[#F1F5F9]">
              {selected.endProduct}: {selected.qualityNameCgs} || {selected.qualityNameFps}
            </p>
          </div>

          <div className="border border-[#CBD5E1] dark:border-[#243041] rounded-md overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-4 py-2 font-medium w-14">#</th>
                  <th className="px-4 py-2 font-medium">Buyer Description</th>
                  {canDelete && <th className="px-4 py-2 font-medium text-right w-20">Remove</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {selected.buyerDescriptions.length === 0 ? (
                  <tr>
                    <td colSpan={canDelete ? 3 : 2} className="px-4 py-4 text-center text-[#64748B]">
                      No buyer descriptions added yet for this quality.
                    </td>
                  </tr>
                ) : (
                  selected.buyerDescriptions.map((bd, i) => (
                    <tr key={bd.id}>
                      <td className="px-4 py-2.5 font-mono tabular-nums">{i + 1}</td>
                      <td className="px-4 py-2.5">{bd.description}</td>
                      {canDelete && (
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(bd.id)}
                            className="p-1 rounded text-[#B91C1C] hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/50 cursor-pointer"
                            aria-label="Remove buyer description"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-6">
                <label className={labelCls}>Group Description</label>
                <input
                  type="text"
                  required
                  disabled={!canEdit}
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="md:col-span-3">
                <label className={labelCls}>Bale Weight (kgs)</label>
                <input
                  type="number"
                  step="any"
                  disabled={!canEdit}
                  value={baleWeightKgs}
                  onChange={(e) => setBaleWeightKgs(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="md:col-span-3">
                <label className={labelCls}>Packsheet Weight (kgs)</label>
                <input
                  type="number"
                  step="any"
                  disabled={!canEdit}
                  value={packsheetWeightKgs}
                  onChange={(e) => setPacksheetWeightKgs(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className={labelCls}>Description (adds new buyer description row)</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Enter buyer-specific description..."
                  className={inputCls}
                />
              </div>
              {canEdit && (
                <button type="submit" disabled={saving} className={btnPrimaryCls}>
                  {saving ? 'Saving...' : 'Save'}
                </button>
              )}
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
