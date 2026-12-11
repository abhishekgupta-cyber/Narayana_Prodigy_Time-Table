import React, { useState, useMemo } from 'react';
import {
  Upload,
  Trash2,
  Calendar,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Palmtree,
  Layers,
  Plus,
  Edit3,
  Download,
  AlertTriangle,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { ClassSession, Faculty } from '../types';
import {
  isClassInWeek,
  filterClassesByWeek,
  getCurrentISTWeekAndMonth,
  getCurrentDayOfWeek,
  getISTTodayISO,
  getISTDayNameForDate,
  formatShortDateDDMMYY,
  getMondayOfWeek,
  getOwningMonthForWeek,
  parseWeekIdRange,
  addDaysISO,
  deduplicateFacultyList,
  MonthOption,
} from '../utils/weekUtils';
import {
  detectScheduleConflicts,
  mergeScheduleForValidation,
  ConflictDetectionResult,
} from '../utils/overlapDetection';
import { parseTimetableFile } from '../utils/excelParser';
import { MonthWeekSelector } from './MonthWeekSelector';
import { ConflictWarningModal } from './ConflictWarningModal';
import { PrePublishPreviewModal } from './PrePublishPreviewModal';

interface ScheduleEditorProps {
  classes: ClassSession[];
  facultyList: Faculty[];
  availableBatches?: string[];
  availableMonths?: MonthOption[];
  onAddClassSession: (session: Partial<ClassSession>, forceOverride?: boolean) => void | Promise<void>;
  onBulkAddClasses?: (sessions: Partial<ClassSession>[], forceOverride?: boolean) => void | Promise<void>;
  onDeleteClassSession: (classId: string) => void | Promise<void>;
  onDeleteWeekClasses?: (weekId: string) => number | Promise<number>;
  onUpdateClassStatus?: (classId: string, updates: Partial<ClassSession>) => void | Promise<void>;
  onAddBatch?: (newBatchName: string) => void | Promise<void>;
  onRenameBatch?: (oldBatchName: string, newBatchName: string) => void | Promise<void>;
  onDeclareDateHoliday?: (
    dateISO: string,
    batchTarget: string,
    holidayTitle: string,
    endDateISO?: string
  ) => number | Promise<number>;
}

export const ScheduleEditor: React.FC<ScheduleEditorProps> = ({
  classes,
  facultyList,
  availableBatches = [],
  availableMonths,
  onAddClassSession,
  onBulkAddClasses,
  onDeleteClassSession,
  onDeleteWeekClasses,
  onUpdateClassStatus,
  onAddBatch,
  onRenameBatch,
  onDeclareDateHoliday,
}) => {
  const initialIST = useMemo(() => getCurrentISTWeekAndMonth(), []);
  const defaultTodayISO = getISTTodayISO();

  const allBatches = useMemo(
    () => Array.from(new Set([...availableBatches, ...classes.map(c => c.batchName)].filter(Boolean))).sort(),
    [availableBatches, classes]
  );

  const uniqueFacultyList = useMemo(() => deduplicateFacultyList(facultyList), [facultyList]);

  // Add Class Form State
  const [sessionDate, setSessionDate] = useState<string>(defaultTodayISO);
  const [day, setDay] = useState<ClassSession['day']>(() => getCurrentDayOfWeek());
  const [facultyId, setFacultyId] = useState<string>(() => uniqueFacultyList[0]?.id || '');
  const [subject, setSubject] = useState<ClassSession['subject']>(
    (uniqueFacultyList[0]?.subject as ClassSession['subject']) || 'Physics'
  );
  const [batchName, setBatchName] = useState<string>(allBatches[0] || '');
  const [classType, setClassType] = useState<ClassSession['classType']>('class');
  const [startTime, setStartTime] = useState<string>('05:00 PM');
  const [endTime, setEndTime] = useState<string>('05:55 PM');
  const [isHoliday, setIsHoliday] = useState<boolean>(false);
  const [holidayTitle, setHolidayTitle] = useState<string>('');
  const [isCancelled, setIsCancelled] = useState<boolean>(false);
  const [cancellationReason, setCancellationReason] = useState<string>('');

  // Batch Management State
  const [newBatchInput, setNewBatchInput] = useState<string>('');
  const [selectedBatchToRename, setSelectedBatchToRename] = useState<string>(allBatches[0] || '');
  const [renamedBatchInput, setRenamedBatchInput] = useState<string>('');

  // Holiday Declaration Tool State
  const [holidayDateISO, setHolidayDateISO] = useState<string>(defaultTodayISO);
  const [holidayEndDateISO, setHolidayEndDateISO] = useState<string>(defaultTodayISO);
  const [holidayBatchTarget, setHolidayBatchTarget] = useState<string>('ALL_BATCHES');
  const [holidayReasonInput, setHolidayReasonInput] = useState<string>('Academic Institute Holiday');

  // Conflict Detection & Pre-Publish Preview States
  const [conflictModalOpen, setConflictModalOpen] = useState<boolean>(false);
  const [currentConflicts, setCurrentConflicts] = useState<ConflictDetectionResult>({
    hasConflicts: false,
    overlapConflicts: [],
    duplicateConflicts: [],
    combinedClassesCount: 0,
    totalConflicts: 0,
    summary: '',
  });
  const [prePublishModalOpen, setPrePublishModalOpen] = useState<boolean>(false);
  const [pendingPublishClasses, setPendingPublishClasses] = useState<Partial<ClassSession>[]>([]);
  const [pendingCandidateSession, setPendingCandidateSession] = useState<Partial<ClassSession> | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);

  // Month/Week Selectors (Delete Week & Manage Sessions)
  const [deleteWeekMonth, setDeleteWeekMonth] = useState<string>(() => initialIST.owningMonth);
  const [weekToDelete, setWeekToDelete] = useState<string>(() => initialIST.week.id);
  const [confirmWeekDelete, setConfirmWeekDelete] = useState<boolean>(false);

  const [manageWeekMonth, setManageWeekMonth] = useState<string>(() => initialIST.owningMonth);
  const [manageWeekFilter, setManageWeekFilter] = useState<string>(() => initialIST.week.id);

  // Status notifications
  const [importStatus, setImportStatus] = useState<string>('');
  const [successMessage, setSuccessMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  React.useEffect(() => {
    if (!facultyId && uniqueFacultyList[0]?.id) {
      setFacultyId(uniqueFacultyList[0].id);
      setSubject(uniqueFacultyList[0].subject);
    }
    if (!batchName && allBatches[0]) setBatchName(allBatches[0]);
    if (!selectedBatchToRename && allBatches[0]) setSelectedBatchToRename(allBatches[0]);
  }, [uniqueFacultyList, allBatches, facultyId, batchName, selectedBatchToRename]);

  const showToast = (msg: string) => {
    setErrorMessage('');
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(''), 4500);
  };

  const showError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Operation failed. Please try again.';
    setErrorMessage(msg);
  };

  const handleDateChange = (newDateStr: string) => {
    setSessionDate(newDateStr);
    if (/^\d{4}-\d{2}-\d{2}$/.test(newDateStr)) {
      setDay(getISTDayNameForDate(newDateStr));
    }
  };

  const handleFacultySelect = (fId: string) => {
    setFacultyId(fId);
    const fac = uniqueFacultyList.find(f => f.id === fId);
    if (fac) {
      setSubject(fac.subject as ClassSession['subject']);
    }
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchName.trim()) {
      setErrorMessage('Please select or create a Batch before adding a class.');
      return;
    }
    const fac = uniqueFacultyList.find(f => f.id === facultyId);

    const candidateSession: Partial<ClassSession> = {
      day,
      dateStr: formatShortDateDDMMYY(sessionDate),
      dateISO: sessionDate,
      startTime,
      endTime,
      slotName: classType === 'doubt' ? 'DOUBT' : 'S1',
      subject,
      facultyId: fac?.id || facultyId || `fac-${Date.now().toString(36)}`,
      facultyName: fac?.name || 'Educator',
      batchName: batchName.trim(),
      roomNo: batchName.trim(),
      classType,
      isHoliday,
      holidayTitle: isHoliday ? holidayTitle || 'Academic Class Holiday' : undefined,
      isCancelled: isHoliday ? true : isCancelled,
      cancellationReason: isHoliday
        ? `HOLIDAY: ${holidayTitle || 'Academic Class Holiday'}`
        : isCancelled
          ? cancellationReason || 'Cancelled by Admin'
          : undefined,
      notesStatus: 'pending',
      taskComplete: false,
    };

    if (!isHoliday && !isCancelled) {
      const checkResult = detectScheduleConflicts([...classes, candidateSession]);
      if (checkResult.hasConflicts) {
        setCurrentConflicts(checkResult);
        setPendingCandidateSession(candidateSession);
        setConflictModalOpen(true);
        return;
      }
    }

    try {
      await onAddClassSession(candidateSession);
      showToast(
        isHoliday
          ? `Class Holiday declared for ${batchName} on ${sessionDate}.`
          : `Session saved for ${batchName} (${day}, ${sessionDate}).`
      );
    } catch (err) {
      showError(err);
    }
  };

  const handleForceSaveCandidate = async () => {
    try {
      if (pendingCandidateSession) {
        await onAddClassSession(pendingCandidateSession, true);
        showToast(`Admin Override: Session saved for ${pendingCandidateSession.batchName}.`);
        setPendingCandidateSession(null);
      } else if (pendingPublishClasses.length > 0) {
        await commitPendingClasses(true);
      }
      setConflictModalOpen(false);
    } catch (err) {
      showError(err);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newBatchInput.trim().toUpperCase().replace(/\s+/g, '_');
    if (!clean) return;
    try {
      if (onAddBatch) await onAddBatch(clean);
      setBatchName(clean);
      setSelectedBatchToRename(clean);
      setNewBatchInput('');
      showToast(`Batch "${clean}" created.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleRenameBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNew = renamedBatchInput.trim();
    if (!selectedBatchToRename || !cleanNew || selectedBatchToRename === cleanNew) return;
    try {
      if (onRenameBatch) {
        await onRenameBatch(selectedBatchToRename, cleanNew);
      }
      if (batchName === selectedBatchToRename) setBatchName(cleanNew);
      setSelectedBatchToRename(cleanNew);
      setRenamedBatchInput('');
      showToast(`Batch "${selectedBatchToRename}" renamed to "${cleanNew}".`);
    } catch (err) {
      showError(err);
    }
  };

  const handleDeclareHolidaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDateISO || !onDeclareDateHoliday) return;
    const effectiveEnd =
      holidayEndDateISO && holidayEndDateISO >= holidayDateISO ? holidayEndDateISO : holidayDateISO;
    const title = holidayReasonInput.trim() || 'Institute Class Holiday';
    const totalDays =
      Math.round(
        (new Date(`${effectiveEnd}T00:00:00.000Z`).getTime() -
          new Date(`${holidayDateISO}T00:00:00.000Z`).getTime()) /
          86400000
      ) + 1;
    try {
      const affected = await onDeclareDateHoliday(
        holidayDateISO,
        holidayBatchTarget,
        title,
        effectiveEnd
      );
      const rangeLabel =
        effectiveEnd === holidayDateISO
          ? holidayDateISO
          : `${holidayDateISO} to ${effectiveEnd} (${totalDays} days)`;
      showToast(`Holiday "${title}" applied for ${rangeLabel} (${affected} record(s) marked).`);
    } catch (err) {
      showError(err);
    }
  };

  const handleConfirmDeleteWeek = async () => {
    const range = parseWeekIdRange(weekToDelete);
    if (!range) {
      setErrorMessage('Select a specific week (not "All Weeks") before wiping.');
      return;
    }
    try {
      let removedCount = 0;
      if (onDeleteWeekClasses) {
        removedCount = await onDeleteWeekClasses(weekToDelete);
      } else {
        const toRemove = classes.filter(c => isClassInWeek(c, weekToDelete));
        for (const c of toRemove) {
          await onDeleteClassSession(c.id);
        }
        removedCount = toRemove.length;
      }
      setConfirmWeekDelete(false);
      showToast(`Deleted ${removedCount} session(s) in week ${range.startDate} to ${range.endDate}.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleDownloadExcelTemplate = () => {
    const defaultBatchCols = [
      'Roots',
      'Horizon MWF',
      'Horizon TTS',
      'Foundation',
      '9thNSEJS',
      '9thINJSO',
      '10th Elevate(JEE)',
      '10th Elevate(NEET)',
    ];
    const templateBatches = Array.from(new Set([...defaultBatchCols, ...allBatches]));
    const headers = ['Day', 'Time Slot', ...templateBatches];

    const mondayISO = initialIST.week.startDate;
    const toDDMMYYYY = (iso: string) => {
      const [y, m, d] = iso.split('-');
      return `${d}-${m}-${y}`;
    };

    const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
    const standardSlots = [
      '4:15–4:45 PM',
      '5:00–5:55 PM',
      '6:00–6:55 PM',
      '7:00–7:55 PM',
      '8:00–8:30 PM',
    ];

    const rows: string[][] = [headers];
    dayNames.forEach((dayLabel, dayIdx) => {
      const dateDDMMYYYY = toDDMMYYYY(addDaysISO(mondayISO, dayIdx));
      rows.push([`${dayLabel} (${dateDDMMYYYY})`, '', ...templateBatches.map(() => '')]);

      standardSlots.forEach((slotLabel, slotIdx) => {
        const sampleCells = templateBatches.map((batchName, batchIdx) => {
          if (dayIdx === 0 && slotIdx === 1 && batchIdx === 1) return 'Maths (Ram Niwas Sir)';
          if (dayIdx === 0 && slotIdx === 1 && (batchName === 'Foundation' || batchName === '9thNSEJS')) {
            return 'Physics (Lokesh Sir)';
          }
          return '';
        });
        rows.push([dayLabel, slotLabel, ...sampleCells]);
      });
    });

    const csvContent =
      '\uFEFF' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Narayana_Timetable_Template_${toDDMMYYYY(mondayISO)}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Matrix Timetable Template downloaded! Fill in Excel (.xlsx) or .csv and upload below.');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage('');
    try {
      const parsed = await parseTimetableFile(file, uniqueFacultyList);
      if (parsed.length === 0) {
        setErrorMessage(`No valid dated rows found in "${file.name}". Verify column headers (Date, Batch, Faculty, Time).`);
        return;
      }

      const mergedSchedule = mergeScheduleForValidation(classes, parsed);
      const conflictResult = detectScheduleConflicts(mergedSchedule);
      setCurrentConflicts(conflictResult);
      setPendingPublishClasses(parsed);
      setPrePublishModalOpen(true);
      setImportStatus(`Parsed ${parsed.length} session(s) from ${file.name}. Review below before publishing.`);
    } catch (err) {
      showError(err);
    }
  };

  const commitPendingClasses = async (forceOverride: boolean = false) => {
    if (pendingPublishClasses.length === 0) return;
    setIsPublishing(true);
    try {
      if (onBulkAddClasses) {
        await onBulkAddClasses(pendingPublishClasses, forceOverride);
      } else {
        for (const s of pendingPublishClasses) {
          await onAddClassSession(s, forceOverride);
        }
      }

      // Automatically switch Manage Week view to the uploaded week's IST owning month & week
      const firstDated = pendingPublishClasses.find(c => c.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(c.dateISO));
      if (firstDated?.dateISO) {
        const mon = getMondayOfWeek(firstDated.dateISO);
        const sun = (() => {
          const d = new Date(`${mon}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() + 6);
          return d.toISOString().slice(0, 10);
        })();
        const ownerMonth = getOwningMonthForWeek(mon);
        setManageWeekMonth(ownerMonth);
        setManageWeekFilter(`${mon}__${sun}`);
      }

      const publishedCount = pendingPublishClasses.length;
      setPrePublishModalOpen(false);
      setPendingPublishClasses([]);
      setImportStatus('');
      showToast(`Successfully published ${publishedCount} timetable session(s) to database.`);
    } catch (err) {
      showError(err);
    } finally {
      setIsPublishing(false);
    }
  };

  const handleConfirmPublishLive = async () => {
    if (currentConflicts.hasConflicts) {
      setConflictModalOpen(true);
      return;
    }
    await commitPendingClasses(false);
  };

  const handleToggleCancel = async (cls: ClassSession) => {
    if (!onUpdateClassStatus) return;
    try {
      await onUpdateClassStatus(cls.id, {
        isCancelled: !cls.isCancelled,
        isHoliday: false,
        holidayTitle: undefined,
        cancellationReason: !cls.isCancelled ? 'Cancelled by Institute Admin' : undefined,
      });
    } catch (err) {
      showError(err);
    }
  };

  const handleToggleHoliday = async (cls: ClassSession) => {
    if (!onUpdateClassStatus) return;
    const nextHoliday = !cls.isHoliday;
    try {
      await onUpdateClassStatus(cls.id, {
        isHoliday: nextHoliday,
        isCancelled: nextHoliday,
        holidayTitle: nextHoliday ? 'Academic Class Holiday' : undefined,
        cancellationReason: nextHoliday ? 'HOLIDAY: Academic Class Holiday' : undefined,
      });
    } catch (err) {
      showError(err);
    }
  };

  const handleDeleteOne = async (id: string) => {
    try {
      await onDeleteClassSession(id);
      showToast('Class deleted from database.');
    } catch (err) {
      showError(err);
    }
  };

  const selectedWeekCount = useMemo(
    () => classes.filter(c => isClassInWeek(c, weekToDelete)).length,
    [classes, weekToDelete]
  );

  const managedWeekClasses = useMemo(
    () => filterClassesByWeek(classes, manageWeekFilter),
    [classes, manageWeekFilter]
  );

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-grotesk font-extrabold text-xl text-slate-900 dark:text-white tracking-tight">
            Master Schedule & Excel Uploader
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-xs mt-1">
            Upload `.xlsx` / `.csv` timetables, add/edit/delete sessions, declare holidays, and manage batches (IST)
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadExcelTemplate}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition cursor-pointer flex-shrink-0"
        >
          <Download size={14} />
          <span>Template (.CSV)</span>
        </button>
      </div>

      {successMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 size={16} className="flex-shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle size={16} className="flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* TOP MANAGEMENT STRIP */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Batch Management */}
        <GlassCard className="p-5 space-y-3.5" hover={false}>
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
            <Layers size={16} className="text-[#0072BC] dark:text-sky-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">Batch Management</h3>
          </div>

          <form onSubmit={handleCreateBatch} className="space-y-1.5 text-xs">
            <label className="block text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
              Add New Academic Batch
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newBatchInput}
                onChange={e => setNewBatchInput(e.target.value)}
                placeholder="e.g. OLYMPIAD_ELITE_10"
                className="flex-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} />
                <span>Add</span>
              </button>
            </div>
          </form>

          <form onSubmit={handleRenameBatchSubmit} className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <label className="block text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
              Rename Batch Globally
            </label>
            <select
              value={selectedBatchToRename}
              onChange={e => {
                setSelectedBatchToRename(e.target.value);
                setRenamedBatchInput(e.target.value);
              }}
              className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#0072BC] dark:text-sky-300 font-bold text-xs cursor-pointer"
            >
              {allBatches.map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={renamedBatchInput}
                onChange={e => setRenamedBatchInput(e.target.value)}
                placeholder="Corrected Batch Name..."
                className="flex-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Edit3 size={13} />
                <span>Rename</span>
              </button>
            </div>
          </form>
        </GlassCard>

        {/* Card 2: Declare Class Holiday (Single or Multi-Day Range) */}
        <GlassCard className="p-5 space-y-3" hover={false}>
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Palmtree size={16} className="text-[#F37021] dark:text-amber-400" />
              <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">Declare Class Holiday</h3>
            </div>
            {holidayDateISO && (
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                {(() => {
                  const endVal =
                    holidayEndDateISO && holidayEndDateISO >= holidayDateISO
                      ? holidayEndDateISO
                      : holidayDateISO;
                  const days =
                    Math.round(
                      (new Date(`${endVal}T00:00:00.000Z`).getTime() -
                        new Date(`${holidayDateISO}T00:00:00.000Z`).getTime()) /
                        86400000
                    ) + 1;
                  return `${days} ${days === 1 ? 'Day' : 'Days'}`;
                })()}
              </span>
            )}
          </div>

          <form onSubmit={handleDeclareHolidaySubmit} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={holidayDateISO}
                  onChange={e => {
                    const val = e.target.value;
                    setHolidayDateISO(val);
                    if (!holidayEndDateISO || holidayEndDateISO < val) {
                      setHolidayEndDateISO(val);
                    }
                  }}
                  className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  value={holidayEndDateISO}
                  min={holidayDateISO}
                  onChange={e => setHolidayEndDateISO(e.target.value)}
                  className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] mb-1">
                Target Batch
              </label>
              <select
                value={holidayBatchTarget}
                onChange={e => setHolidayBatchTarget(e.target.value)}
                className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs cursor-pointer"
              >
                <option value="ALL_BATCHES">All Batches (Entire Institute)</option>
                {allBatches.map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] mb-1">
                Holiday Title
              </label>
              <input
                type="text"
                value={holidayReasonInput}
                onChange={e => setHolidayReasonInput(e.target.value)}
                placeholder="Holiday Title..."
                className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#F37021] hover:bg-orange-600 text-white font-bold text-xs uppercase tracking-wider transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Palmtree size={14} />
              <span>Declare Holiday</span>
            </button>
          </form>
        </GlassCard>

        {/* Card 3: Delete Entire Week Timetable */}
        <GlassCard className="p-5 space-y-3" hover={false}>
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
            <Trash2 size={16} className="text-rose-600 dark:text-rose-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">Clear Week Timetable</h3>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Remove all classes in a Monday–Sunday week directly in Postgres before re-uploading.
          </p>

          <MonthWeekSelector
            selectedMonth={deleteWeekMonth}
            selectedWeekId={weekToDelete}
            availableMonths={availableMonths}
            onMonthChange={(ym, defWeek) => {
              setDeleteWeekMonth(ym);
              setWeekToDelete(defWeek);
              setConfirmWeekDelete(false);
            }}
            onWeekChange={w => {
              setWeekToDelete(w);
              setConfirmWeekDelete(false);
            }}
          />

          <div className="text-[11px] text-rose-600 dark:text-rose-300 font-mono tabular-nums">
            Matching sessions in week: {selectedWeekCount}
          </div>

          {!confirmWeekDelete ? (
            <button
              type="button"
              onClick={() => setConfirmWeekDelete(true)}
              className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 font-bold text-xs uppercase tracking-wider transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={14} />
              <span>Delete Selected Week</span>
            </button>
          ) : (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/50 space-y-2">
              <div className="text-[11px] text-rose-700 dark:text-rose-200 font-bold flex items-center gap-1">
                <AlertTriangle size={13} />
                <span>Confirm wiping {selectedWeekCount} session(s)?</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmWeekDelete(false)}
                  className="flex-1 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteWeek}
                  className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase cursor-pointer"
                >
                  Yes, Wipe
                </button>
              </div>
            </div>
          )}
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form: Add Session */}
        <GlassCard className="lg:col-span-5 p-6 space-y-4" hover={false}>
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">Add New Class Session</h3>
            <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded">
              IST Date
            </span>
          </div>

          <form onSubmit={handleAddSession} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1 flex items-center gap-1">
                  <Calendar size={12} className="text-[#0072BC] dark:text-sky-400" />
                  <span>Date</span>
                </label>
                <input
                  type="date"
                  value={sessionDate}
                  onChange={e => handleDateChange(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Day</label>
                <select
                  value={day}
                  onChange={e => setDay(e.target.value as ClassSession['day'])}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold cursor-pointer"
                >
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Batch *</label>
                <select
                  value={batchName}
                  onChange={e => setBatchName(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold cursor-pointer"
                >
                  {allBatches.length === 0 && <option value="">Create batch first</option>}
                  {allBatches.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Category</label>
                <select
                  value={classType}
                  onChange={e => setClassType(e.target.value as ClassSession['classType'])}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold cursor-pointer"
                >
                  <option value="class">Regular Class</option>
                  <option value="doubt">Doubt Session</option>
                  <option value="workshop">Workshop</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Educator</label>
                <select
                  value={facultyId}
                  onChange={e => handleFacultySelect(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold cursor-pointer"
                >
                  {uniqueFacultyList.map(f => (
                    <option key={f.id} value={f.id}>{f.name} ({f.subject})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={e => setSubject(e.target.value as ClassSession['subject'])}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#0072BC] dark:text-sky-400 font-bold cursor-pointer"
                >
                  <option value="Physics">Physics</option>
                  <option value="Chemistry">Chemistry</option>
                  <option value="Maths">Maths</option>
                  <option value="Astronomy">Astronomy</option>
                  <option value="Biology">Biology</option>
                  <option value="Botany">Botany</option>
                  <option value="Zoology">Zoology</option>
                  <option value="General">General</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Start Time</label>
                <input
                  type="text"
                  value={startTime}
                  onChange={e => setStartTime(e.target.value)}
                  placeholder="05:00 PM"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">End Time</label>
                <input
                  type="text"
                  value={endTime}
                  onChange={e => setEndTime(e.target.value)}
                  placeholder="05:55 PM"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 inline-flex items-center gap-2 cursor-pointer text-amber-800 dark:text-amber-300 font-bold">
                <input
                  type="checkbox"
                  checked={isHoliday}
                  onChange={e => setIsHoliday(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Class Holiday</span>
              </label>

              <label className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 inline-flex items-center gap-2 cursor-pointer text-rose-700 dark:text-rose-300 font-bold">
                <input
                  type="checkbox"
                  checked={isCancelled}
                  onChange={e => setIsCancelled(e.target.checked)}
                  className="accent-rose-500"
                />
                <span>Mark Cancelled</span>
              </label>
            </div>

            {isHoliday && (
              <input
                type="text"
                placeholder="Holiday Title..."
                value={holidayTitle}
                onChange={e => setHolidayTitle(e.target.value)}
                className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-amber-300 dark:border-amber-500/30 text-slate-900 dark:text-amber-300 text-xs"
              />
            )}

            {isCancelled && !isHoliday && (
              <input
                type="text"
                placeholder="Cancellation reason..."
                value={cancellationReason}
                onChange={e => setCancellationReason(e.target.value)}
                className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-rose-300 dark:border-rose-500/30 text-slate-900 dark:text-rose-300 text-xs"
              />
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-extrabold uppercase text-xs tracking-wider transition cursor-pointer"
            >
              Save Class Session
            </button>
          </form>
        </GlassCard>

        {/* Right Panel: Excel (.xlsx) / CSV Uploader & Live Sessions List */}
        <div className="lg:col-span-7 space-y-6">
          <GlassCard className="p-6 space-y-3" hover={false}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={18} className="text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
                  Upload Timetable (.XLSX Excel / .CSV / .JSON)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  const conf = detectScheduleConflicts(classes);
                  setCurrentConflicts(conf);
                  setPendingPublishClasses(classes);
                  setPrePublishModalOpen(true);
                }}
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Sparkles size={12} />
                <span>Preview All ({classes.length})</span>
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              Format: <span className="font-mono text-slate-800 dark:text-slate-200">Day | Time Slot | Batch Columns...</span> with <span className="font-mono text-slate-800 dark:text-slate-200">Monday (DD-MM-YYYY)</span> &amp; <span className="font-mono text-slate-800 dark:text-slate-200">Subject (Faculty)</span> (same process for <span className="font-semibold">.xlsx</span> &amp; <span className="font-semibold">.csv</span>)
            </p>

            <label className="block p-5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#0072BC] dark:hover:border-sky-400 bg-slate-50/60 dark:bg-slate-900/60 text-center cursor-pointer transition space-y-1.5">
              <Upload size={26} className="mx-auto text-[#0072BC] dark:text-sky-400" />
              <div className="font-grotesk font-bold text-xs text-slate-900 dark:text-white">
                Click to Upload Excel (.xlsx), CSV (.csv), or JSON (.json)
              </div>
              <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                Identical Matrix &amp; Flat parser for .xlsx &amp; .csv (IST) · Combined multi-batch classes allowed
              </div>
              <input
                type="file"
                accept=".xlsx,.csv,.json"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            {importStatus && (
              <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 text-xs flex items-center gap-2">
                <CheckCircle2 size={16} />
                <span>{importStatus}</span>
              </div>
            )}
          </GlassCard>

          {/* Manage Scheduled Sessions */}
          <GlassCard className="p-4 space-y-3" hover={false}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-grotesk font-bold text-xs text-slate-700 dark:text-slate-300 uppercase tracking-wider tabular-nums">
                Manage Scheduled Sessions ({managedWeekClasses.length})
              </h3>
              <MonthWeekSelector
                selectedMonth={manageWeekMonth}
                selectedWeekId={manageWeekFilter}
                availableMonths={availableMonths}
                includeAllOption
                onMonthChange={(ym, defWeek) => {
                  setManageWeekMonth(ym);
                  setManageWeekFilter(defWeek);
                }}
                onWeekChange={setManageWeekFilter}
              />
            </div>

            <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
              {managedWeekClasses.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No classes scheduled in this week.
                </div>
              ) : (
                managedWeekClasses.map(cls => (
                  <div
                    key={cls.id}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition ${
                      cls.isHoliday
                        ? 'bg-amber-50 dark:bg-amber-950/25 border-amber-200 dark:border-amber-500/40'
                        : cls.isCancelled
                        ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-bold ${cls.isCancelled && !cls.isHoliday ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                          {cls.day} {cls.dateISO ? `(${cls.dateISO})` : ''}
                        </span>
                        <span className="text-[#0072BC] dark:text-sky-400 font-bold">{cls.batchName}</span>
                        <span className="text-slate-500 dark:text-slate-400">({cls.subject})</span>
                        {cls.isHoliday && (
                          <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[9px] uppercase">
                            Holiday
                          </span>
                        )}
                        {cls.isCancelled && !cls.isHoliday && (
                          <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[9px] uppercase">
                            Cancelled
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap tabular-nums">
                        <span>{cls.facultyName}</span>
                        <span>·</span>
                        <span className="font-mono">{cls.startTime} - {cls.endTime}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleHoliday(cls)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                          cls.isHoliday
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                        }`}
                      >
                        <Palmtree size={11} />
                        <span>{cls.isHoliday ? 'Unset' : 'Holiday'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleCancel(cls)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                          cls.isCancelled
                            ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40'
                            : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                        }`}
                      >
                        {cls.isCancelled ? (
                          <>
                            <RotateCcw size={11} />
                            <span>Restore</span>
                          </>
                        ) : (
                          <>
                            <XCircle size={11} />
                            <span>Cancel</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteOne(cls.id)}
                        className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/20 transition cursor-pointer"
                        title="Permanently Delete Class"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </GlassCard>
        </div>
      </div>

      <ConflictWarningModal
        isOpen={conflictModalOpen}
        onClose={() => setConflictModalOpen(false)}
        conflicts={currentConflicts}
        canForceSave={true}
        onForceSave={handleForceSaveCandidate}
      />

      <PrePublishPreviewModal
        isOpen={prePublishModalOpen}
        onClose={() => setPrePublishModalOpen(false)}
        pendingClasses={pendingPublishClasses}
        conflicts={currentConflicts}
        onConfirmPublish={handleConfirmPublishLive}
        isPublishing={isPublishing}
      />
    </div>
  );
};
export default ScheduleEditor;
