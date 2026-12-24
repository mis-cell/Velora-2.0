import React from 'react';
import { Download, Search, X } from 'lucide-react';
import { btnSecondaryCls, inputCls } from './Primitives.tsx';

export interface FilterOption {
  value: string;
  label: string;
}

export function ModuleFilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search...',
  qualityValue,
  onQualityChange,
  qualityLabel = 'All Qualities',
  qualityOptions,
  fromDate,
  onFromDateChange,
  toDate,
  onToDateChange,
  onDownloadCsv,
  csvLabel = 'Download CSV',
  csvDisabled = false,
  resultCount,
  extra,
}: {
  search: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  qualityValue?: string;
  onQualityChange?: (val: string) => void;
  qualityLabel?: string;
  qualityOptions?: FilterOption[];
  fromDate: string;
  onFromDateChange: (val: string) => void;
  toDate: string;
  onToDateChange: (val: string) => void;
  onDownloadCsv?: () => void;
  csvLabel?: string;
  csvDisabled?: boolean;
  resultCount?: number;
  extra?: React.ReactNode;
}) {
  const hasFilters = Boolean(
    search.trim() ||
      (qualityValue && qualityValue !== 'all') ||
      fromDate ||
      toDate
  );

  const clearAll = () => {
    onSearchChange('');
    if (onQualityChange) onQualityChange('all');
    onFromDateChange('');
    onToDateChange('');
  };

  return (
    <div className="p-3 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg space-y-2.5 no-print">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className={`${inputCls} pl-9`}
          />
        </div>

        {/* Quality / Category filter */}
        {onQualityChange && qualityOptions && (
          <select
            value={qualityValue ?? 'all'}
            onChange={(e) => onQualityChange(e.target.value)}
            aria-label={qualityLabel}
            className={`${inputCls} w-auto min-w-[165px] max-w-[240px]`}
          >
            <option value="all">{qualityLabel}</option>
            {qualityOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {/* Date range: From / To */}
        <div className="flex items-center gap-1.5">
          <label className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
            From
          </label>
          <input
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(e) => onFromDateChange(e.target.value)}
            aria-label="From date"
            className={`${inputCls} w-[148px] text-xs`}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <label className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
            To
          </label>
          <input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(e) => onToDateChange(e.target.value)}
            aria-label="To date"
            className={`${inputCls} w-[148px] text-xs`}
          />
        </div>

        {extra}

        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#A61C24]/20 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}

        {onDownloadCsv && (
          <button
            type="button"
            onClick={onDownloadCsv}
            disabled={csvDisabled}
            className={`${btnSecondaryCls} ml-auto`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{csvLabel}</span>
          </button>
        )}
      </div>

      {resultCount !== undefined && (
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
          Showing <strong className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">{resultCount}</strong> record{resultCount === 1 ? '' : 's'}
          {hasFilters ? ' matching active filters' : ''}
        </p>
      )}
    </div>
  );
}
