import React, { useMemo, useState } from 'react';
import {
  Download,
  Upload,
  Database,
  CheckCircle2,
  RotateCcw,
  Calendar,
  Cpu,
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  Play,
  History,
  X,
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { ClassSession, PreRestoreBackupSlot, RollingBackupSlot } from '../types';
import { getISTTodayISO } from '../utils/weekUtils';

interface BackupCenterProps {
  classes: ClassSession[];
  rollingBackups?: RollingBackupSlot[];
  preRestoreBackups?: PreRestoreBackupSlot[];
  autoRollingBackupEnabled?: boolean;
  onTriggerRollingBackup?: () => Promise<RollingBackupSlot | void>;
  onRestoreBackup: (importedClasses: ClassSession[], reason?: string) => void | Promise<void>;
  onRestorePreRestoreBackup?: (id: string) => void | Promise<void>;
}

const DAYS_ORDER: RollingBackupSlot['dayName'][] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

type PendingRestoreState =
  | {
      kind: 'snapshot';
      title: string;
      subtitle: string;
      classes: ClassSession[];
      reason: string;
      slotId?: string;
    }
  | {
      kind: 'pre-restore';
      title: string;
      subtitle: string;
      recordCount: number;
      slotId: string;
    };

export const BackupCenter: React.FC<BackupCenterProps> = ({
  classes,
  rollingBackups = [],
  preRestoreBackups = [],
  autoRollingBackupEnabled = true,
  onTriggerRollingBackup,
  onRestoreBackup,
  onRestorePreRestoreBackup,
}) => {
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string>('');
  const [pendingRestore, setPendingRestore] = useState<PendingRestoreState | null>(null);

  const showNotice = (msg: string) => {
    setErrorMessage('');
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(''), 5500);
  };

  const latestRollingSlot = useMemo(() => {
    const nonEmpty = rollingBackups.filter(b => b.recordCount > 0 && b.dateISO);
    if (nonEmpty.length === 0) return null;
    return [...nonEmpty].sort((a, b) => b.dateISO.localeCompare(a.dateISO))[0];
  }, [rollingBackups]);

  const activeSlotCount = useMemo(
    () => rollingBackups.filter(b => b.dateISO).length,
    [rollingBackups]
  );

  const handleDownloadSnapshot = (snapshotClasses: ClassSession[], label: string) => {
    const dataStr =
      'data:text/json;charset=utf-8,' +
      encodeURIComponent(JSON.stringify(snapshotClasses, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
      'download',
      `Narayana_Prodigy_${label.replace(/\s+/g, '_')}_${getISTTodayISO()}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showNotice(`Downloaded backup JSON for ${label} (${snapshotClasses.length} records).`);
  };

  const handleRunMorningBackupNow = async () => {
    if (!onTriggerRollingBackup) return;
    setBusyAction('trigger');
    setErrorMessage('');
    try {
      const slot = await onTriggerRollingBackup();
      if (slot && 'dayName' in slot) {
        showNotice(`Captured Manual Snapshot for ${slot.dayName} (${slot.dateISO}, ${slot.recordCount} records).`);
      } else {
        showNotice('Manual Snapshot captured into rolling backup slot.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to capture manual snapshot.');
    } finally {
      setBusyAction('');
    }
  };

  const validateImportedClasses = (list: unknown): ClassSession[] => {
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('Backup JSON must contain at least 1 valid class session.');
    }
    for (let i = 0; i < list.length; i++) {
      const item = list[i] as Record<string, any> | null;
      if (!item || typeof item !== 'object') {
        throw new Error(`Invalid record at index ${i}.`);
      }
      const dateISO = String(item.dateISO || '').trim();
      const batchName = String(item.batchName || '').trim();
      const startTime = String(item.startTime || '').trim();
      const facultyName = String(item.facultyName || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !batchName || !startTime || !facultyName) {
        throw new Error(
          `Record #${i + 1} is missing required timetable fields (dateISO YYYY-MM-DD, batchName, startTime, facultyName).`
        );
      }
    }
    return list as ClassSession[];
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage('');
    const fileReader = new FileReader();
    fileReader.readAsText(file, 'UTF-8');
    fileReader.onload = event => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.classes)
            ? parsed.classes
            : null;
        const validated = validateImportedClasses(list);
        setPendingRestore({
          kind: 'snapshot',
          title: 'Confirm External JSON Restore',
          subtitle: `File "${file.name}" contains ${validated.length} class record(s). Confirming will save an automatic Pre-Restore Safety Backup of the current live schedule first, then replace live classes with this snapshot.`,
          classes: validated,
          reason: `External JSON Restore (${file.name})`,
        });
      } catch (err: any) {
        setErrorMessage(err?.message || 'Malformed or invalid backup JSON file.');
      }
    };
    e.target.value = '';
  };

  const executeConfirmedRestore = async () => {
    if (!pendingRestore) return;
    setBusyAction('restore');
    setErrorMessage('');
    try {
      if (pendingRestore.kind === 'snapshot') {
        await onRestoreBackup(pendingRestore.classes, pendingRestore.reason);
        showNotice(
          `Restored ${pendingRestore.classes.length} class records. Pre-Restore Safety Backup saved automatically.`
        );
      } else if (pendingRestore.kind === 'pre-restore' && onRestorePreRestoreBackup) {
        await onRestorePreRestoreBackup(pendingRestore.slotId);
        showNotice(
          `Rolled back ${pendingRestore.recordCount} class records from Pre-Restore Safety Backup.`
        );
      }
      setPendingRestore(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Restore failed. Live timetable remains unchanged.');
      setPendingRestore(null);
    } finally {
      setBusyAction('');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-grotesk font-extrabold text-xl text-slate-900 dark:text-white tracking-wide uppercase">
              7-Day Rolling Backup &amp; Scale Center
            </h2>
            <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-500/20 border border-sky-300 dark:border-sky-500/40 text-[#005792] dark:text-sky-300 font-mono font-bold text-[10px] tracking-wider uppercase">
              PROD
            </span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-[10px] tracking-wider uppercase">
              LIVE SYNC
            </span>
          </div>
          <p className="font-inter text-slate-600 dark:text-slate-400 text-sm sm:text-xs">
            Automated Monday–Sunday morning snapshots, manual backup triggers, and safe transactional JSON recovery
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction === 'trigger'}
            onClick={handleRunMorningBackupNow}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-60 text-white font-manrope font-extrabold text-xs uppercase tracking-wider flex items-center gap-2 transition cursor-pointer"
          >
            <Play size={14} />
            <span>{busyAction === 'trigger' ? 'Saving...' : 'Run Morning Backup Now'}</span>
          </button>

          {latestRollingSlot && (
            <button
              type="button"
              onClick={() =>
                setPendingRestore({
                  kind: 'snapshot',
                  title: '1-Click Restore Latest Backup',
                  subtitle: `Restore ${latestRollingSlot.recordCount} class record(s) from ${latestRollingSlot.dayName} (${latestRollingSlot.dateISO} · ${latestRollingSlot.timestamp}). A Pre-Restore Safety Backup will be created automatically first.`,
                  classes: latestRollingSlot.classesSnapshot,
                  reason: `1-Click Restore (${latestRollingSlot.dayName} ${latestRollingSlot.dateISO})`,
                  slotId: latestRollingSlot.id,
                })
              }
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F37021] hover:bg-[#ff7f32] text-slate-950 font-manrope font-extrabold text-xs uppercase tracking-wider flex items-center gap-2 transition cursor-pointer"
            >
              <RotateCcw size={14} />
              <span>1-Click Restore Latest Backup</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleDownloadSnapshot(classes, 'Live_Database_Snapshot')}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-manrope font-extrabold text-xs uppercase tracking-wider flex items-center gap-2 transition cursor-pointer"
          >
            <Download size={15} />
            <span>Export Full JSON Backup</span>
          </button>
        </div>
      </div>

      {/* Auto-backup OFF amber warning banner */}
      {!autoRollingBackupEnabled && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-inter flex items-start gap-2.5">
          <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Automated Morning Rolling Backup is currently OFF</div>
            <p className="mt-0.5 text-[11px] opacity-90">
              Scheduled 06:00 AM IST backups are paused. Re-enable this toggle inside Settings or use &ldquo;Run Morning Backup Now&rdquo; to capture a manual snapshot.
            </p>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-inter flex items-center gap-2">
          <CheckCircle2 size={16} className="flex-shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-inter flex items-center gap-2">
          <AlertCircle size={16} className="flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Strictly 2 Summary Cards per spec */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <GlassCard className="p-4" hover={false}>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              <Cpu size={20} />
            </div>
            <div>
              <div className="font-grotesk font-extrabold text-sm text-slate-900 dark:text-white">
                Postgres Server Persistence
              </div>
              <p className="font-inter text-xs sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Live rolling &amp; safety snapshots persisted in Neon Postgres
              </p>
            </div>
          </div>
        </GlassCard>

        <GlassCard className="p-4" hover={false}>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/20 text-[#F37021] dark:text-amber-400">
              <Calendar size={20} />
            </div>
            <div>
              <div className="font-grotesk font-extrabold text-sm text-slate-900 dark:text-white">
                IST Date Standard
              </div>
              <p className="font-inter text-xs sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Today: {getISTTodayISO()} (Asia/Kolkata) · Daily Cron 06:00 AM IST
              </p>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* 7-Day Monday-Sunday Rolling Backup Table + Mobile Cards */}
      <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Database size={16} className="text-[#0072BC] dark:text-sky-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white uppercase">
              Monday–Sunday Rolling Snapshot Slots
            </h3>
          </div>
          <span className="self-start sm:self-auto px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-xs text-slate-700 dark:text-slate-200">
            Active Rolling Slots: {activeSlotCount} / 7 Max
          </span>
        </div>

        {/* Desktop 7-Day Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left font-inter text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-manrope uppercase font-bold text-[10px]">
                <th className="py-2.5 px-3">Day</th>
                <th className="py-2.5 px-3">Date &amp; IST Time</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Records &amp; Size</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {DAYS_ORDER.map(dayName => {
                const slot = rollingBackups.find(b => b.dayName === dayName);
                if (!slot) {
                  return (
                    <tr key={dayName} className="text-slate-600 dark:text-slate-400">
                      <td className="py-3 px-3 font-bold text-slate-700 dark:text-slate-200">{dayName}</td>
                      <td className="py-3 px-3 font-mono text-[11px]">—</td>
                      <td className="py-3 px-3 text-[11px]">Scheduled 06:00 AM IST</td>
                      <td className="py-3 px-3 font-mono text-[11px]">—</td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-[10px] uppercase">
                          Pending
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right text-[11px]">Awaiting snapshot</td>
                    </tr>
                  );
                }
                return (
                  <tr key={dayName} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">{dayName}</td>
                    <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-300">
                      {slot.dateISO} • {slot.timestamp}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-[#005792] dark:text-sky-300 font-semibold text-[10px]">
                        {slot.type}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-300">
                      {slot.recordCount} classes · {slot.size}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] uppercase">
                        {slot.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={slot.recordCount === 0}
                          onClick={() =>
                            setPendingRestore({
                              kind: 'snapshot',
                              title: `Restore ${slot.dayName} Backup`,
                              subtitle: `Restore ${slot.recordCount} class record(s) from ${slot.dayName} (${slot.dateISO} · ${slot.timestamp}). A Pre-Restore Safety Backup will be saved automatically first.`,
                              classes: slot.classesSnapshot,
                              reason: `Rolling Slot Restore (${slot.dayName} ${slot.dateISO})`,
                              slotId: slot.id,
                            })
                          }
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 text-white font-bold text-[11px] cursor-pointer flex items-center gap-1"
                        >
                          <RotateCcw size={12} />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadSnapshot(slot.classesSnapshot, `${slot.dayName}_${slot.dateISO}`)
                          }
                          aria-label={`Download ${slot.dayName} backup JSON`}
                          className="min-h-[34px] p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Download size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards for 7-Day Rolling Slots */}
        <div className="md:hidden space-y-2.5">
          {DAYS_ORDER.map(dayName => {
            const slot = rollingBackups.find(b => b.dayName === dayName);
            return (
              <div
                key={dayName}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
                    {dayName}
                  </span>
                  {slot ? (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] uppercase">
                      {slot.status}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold text-[10px] uppercase">
                      Pending
                    </span>
                  )}
                </div>
                {slot ? (
                  <>
                    <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {slot.dateISO} • {slot.timestamp}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {slot.type} · {slot.recordCount} classes ({slot.size})
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={slot.recordCount === 0}
                        onClick={() =>
                          setPendingRestore({
                            kind: 'snapshot',
                            title: `Restore ${slot.dayName} Backup`,
                            subtitle: `Restore ${slot.recordCount} class record(s) from ${slot.dayName} (${slot.dateISO}). A Pre-Restore Safety Backup will be saved automatically first.`,
                            classes: slot.classesSnapshot,
                            reason: `Rolling Slot Restore (${slot.dayName} ${slot.dateISO})`,
                            slotId: slot.id,
                          })
                        }
                        className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw size={13} />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadSnapshot(slot.classesSnapshot, `${slot.dayName}_${slot.dateISO}`)
                        }
                        aria-label={`Download ${slot.dayName} backup JSON`}
                        className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Download size={15} />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Scheduled 06:00 AM IST — awaiting first snapshot for this weekday.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Export & External JSON Restore */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <Download size={18} className="text-[#0072BC] dark:text-sky-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
              Manual Full Snapshot Export
            </h3>
          </div>
          <p className="font-inter text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Package and download all {classes.length} live timetable records as a standalone JSON file.
          </p>

          <button
            type="button"
            onClick={() => handleDownloadSnapshot(classes, 'Manual_Full_Backup')}
            className="w-full min-h-[44px] py-3 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Download size={16} />
            <span>Download Instant JSON Backup</span>
          </button>
        </GlassCard>

        <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <Upload size={18} className="text-[#0072BC] dark:text-sky-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
              Restore from External JSON File
            </h3>
          </div>
          <p className="font-inter text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Strictly validates your <code className="font-mono">.json</code> file and automatically saves a Pre-Restore Safety Snapshot before replacing live Postgres records.
          </p>

          <label className="w-full min-h-[44px] py-3 rounded-xl border border-[#0072BC]/40 bg-sky-50 dark:bg-sky-500/10 hover:bg-sky-100 dark:hover:bg-sky-500/20 text-[#005792] dark:text-sky-300 font-manrope font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition">
            <Upload size={16} />
            <span>Select Backup JSON File</span>
            <input type="file" accept=".json" onChange={handleRestoreFileChange} className="hidden" />
          </label>
        </GlassCard>
      </div>

      {/* Pre-Restore Safety Backups (Last 3) */}
      <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <History size={16} className="text-[#F37021] dark:text-amber-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white uppercase">
              Pre-Restore Safety Backups (Last 3)
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {preRestoreBackups.length} / 3 saved
          </span>
        </div>

        {preRestoreBackups.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No safety backups recorded yet. An automatic safety snapshot is saved inside Postgres immediately before any restore executes.
          </p>
        ) : (
          <div className="space-y-2.5">
            {preRestoreBackups.map(slot => (
              <div
                key={slot.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                    {slot.timestamp} · {slot.recordCount} classes
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Trigger: {slot.reason}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={slot.recordCount === 0}
                    onClick={() =>
                      setPendingRestore({
                        kind: 'pre-restore',
                        title: 'Rollback to Pre-Restore Safety Backup',
                        subtitle: `Restore ${slot.recordCount} class record(s) from safety checkpoint (${slot.timestamp}). Current live classes will be replaced transactionally.`,
                        recordCount: slot.recordCount,
                        slotId: slot.id,
                      })
                    }
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>Rollback</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadSnapshot(slot.classesSnapshot, `PreRestore_${slot.id}`)
                    }
                    aria-label="Download safety backup JSON"
                    className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <Download size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Restore Confirmation Modal */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-confirm-title"
        >
          <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-[#F37021] dark:text-amber-400">
                <ShieldAlert size={20} />
                <h4
                  id="restore-confirm-title"
                  className="font-grotesk font-bold text-base text-slate-900 dark:text-white"
                >
                  {pendingRestore.title}
                </h4>
              </div>
              <button
                type="button"
                disabled={busyAction === 'restore'}
                onClick={() => setPendingRestore(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>{pendingRestore.subtitle}</p>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 font-mono font-bold text-amber-800 dark:text-amber-300">
                Records to restore:{' '}
                {pendingRestore.kind === 'snapshot'
                  ? pendingRestore.classes.length
                  : pendingRestore.recordCount}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={busyAction === 'restore'}
                onClick={() => setPendingRestore(null)}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === 'restore'}
                onClick={executeConfirmedRestore}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-[#F37021] hover:bg-[#ff7f32] disabled:opacity-60 text-slate-950 font-extrabold text-xs uppercase cursor-pointer"
              >
                {busyAction === 'restore' ? 'Restoring...' : 'Confirm & Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
