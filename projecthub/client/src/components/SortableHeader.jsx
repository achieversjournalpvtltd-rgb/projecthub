import React from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';

export default function SortableHeader({ label, sortKey, sortConfig, onSort, className = '' }) {
  const isActive = sortConfig?.key === sortKey;
  const direction = isActive ? sortConfig.direction : null;

  return (
    <th className={`px-4 py-3 font-medium select-none ${className}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors uppercase tracking-wider text-[11px]"
      >
        <span>{label}</span>
        {direction === 'asc' ? (
          <ArrowUp className="w-3.5 h-3.5 text-slate-900 dark:text-indigo-400" />
        ) : direction === 'desc' ? (
          <ArrowDown className="w-3.5 h-3.5 text-slate-900 dark:text-indigo-400" />
        ) : (
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-70" />
        )}
      </button>
    </th>
  );
}
