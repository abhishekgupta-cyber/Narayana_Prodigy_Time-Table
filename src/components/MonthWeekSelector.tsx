import React, { useMemo } from 'react';
import { Calendar } from 'lucide-react';
import {
  formatMonthLabel,
  getCurrentISTWeekAndMonth,
  getWeeksForMonth,
  MonthOption,
  WeekOption,
} from '../utils/weekUtils';

interface MonthWeekSelectorProps {
  selectedMonth: string; // YYYY-MM
  selectedWeekId: string; // "startDate__endDate" or "all"
  onMonthChange: (yearMonth: string, defaultWeekId: string) => void;
  onWeekChange: (weekId: string) => void;
  availableMonths?: MonthOption[];
  includeAllOption?: boolean;
  className?: string;
}

export const MonthWeekSelector: React.FC<MonthWeekSelectorProps> = ({
  selectedMonth,
  selectedWeekId,
  onMonthChange,
  onWeekChange,
  availableMonths,
  includeAllOption = false,
  className = '',
}) => {
  const { owningMonth: currentOwningMonth, week: currentWeek } = useMemo(
    () => getCurrentISTWeekAndMonth(),
    []
  );

  const monthOptions: MonthOption[] = useMemo(() => {
    const base =
      availableMonths && availableMonths.length > 0
        ? [...availableMonths]
        : [{ yearMonth: currentOwningMonth, label: formatMonthLabel(currentOwningMonth), isCurrent: true }];
    if (selectedMonth && !base.some(m => m.yearMonth === selectedMonth)) {
      base.push({
        yearMonth: selectedMonth,
        label: formatMonthLabel(selectedMonth),
        isCurrent: selectedMonth === currentOwningMonth,
      });
      base.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
    }
    return base;
  }, [availableMonths, currentOwningMonth, selectedMonth]);

  const weekOptions: WeekOption[] = useMemo(() => {
    const weeks = getWeeksForMonth(selectedMonth || currentOwningMonth);
    if (includeAllOption) {
      return [
        ...weeks,
        { id: 'all', label: 'All Weeks (Full Portal)', startDate: '', endDate: '' },
      ];
    }
    return weeks;
  }, [selectedMonth, currentOwningMonth, includeAllOption]);

  const handleMonthSelect = (newMonth: string) => {
    const weeksInNewMonth = getWeeksForMonth(newMonth);
    const defaultWeek =
      weeksInNewMonth.find(w => w.id === currentWeek.id) ||
      weeksInNewMonth[0] ||
      { id: 'all' };
    onMonthChange(newMonth, defaultWeek.id);
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-2.5 py-1.5">
        <Calendar size={14} className="text-[#0072BC] dark:text-sky-400 flex-shrink-0" />
        <select
          aria-label="Select Month"
          value={selectedMonth}
          onChange={e => handleMonthSelect(e.target.value)}
          className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer tabular-nums"
        >
          {monthOptions.map(m => (
            <option key={m.yearMonth} value={m.yearMonth}>
              {m.label}{m.isCurrent ? ' (Current)' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-2.5 py-1.5">
        <select
          aria-label="Select Week"
          value={selectedWeekId}
          onChange={e => onWeekChange(e.target.value)}
          className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer tabular-nums"
        >
          {weekOptions.map(w => (
            <option key={w.id} value={w.id}>
              {w.label}{w.isCurrent ? ' · Current' : ''}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

export default MonthWeekSelector;
