import React, { useState, useMemo, useEffect } from 'react';
import {
  CalendarDays,
  Clock,
  Upload,
  AlertTriangle,
  CheckCircle2,
  FileCheck,
  ExternalLink,
  BookOpenCheck,
  KeyRound,
  FolderKanban,
  Image,
  CalendarPlus,
  CloudCog,
  Settings,
  Plus,
  Megaphone,
  X,
  FileUp,
  XCircle,
  Users,
  FileDown,
  Link2,
  RotateCcw,
  Edit,
  Trash2,
  Bell,
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { ClassSession, UserProfile, CircularNotice, BatchFolder, Faculty } from '../types';
import { SchedulePdfModal } from './SchedulePdfModal';
import { AiDailyBrief } from './AiDailyBrief';
import { MonthWeekSelector } from './MonthWeekSelector';
import {
  filterClassesByWeek,
  doesClassBelongToFaculty,
  getCurrentISTWeekAndMonth,
  getCurrentDayOfWeek,
  getISTTodayISO,
  sortClassesChronologically,
  isCurrentAcademicWeek,
  getSafeMeetingUrl,
  parseTimeToMinutes,
  MonthOption,
} from '../utils/weekUtils';
import { EditClassModal } from './EditClassModal';

interface DashboardProps {
  classes: ClassSession[];
  currentUser: UserProfile;
  notices: CircularNotice[];
  facultyList?: Faculty[];
  batchFolders?: BatchFolder[];
  availableMonths?: MonthOption[];
  onNavigateTab: (tabId: string) => void;
  onUpdateClassStatus?: (classId: string, updates: Partial<ClassSession>) => void | Promise<void>;
  onDeleteClassSession?: (classId: string) => void | Promise<void>;
}

const getISTShiftedDate = (now: Date = new Date()): Date =>
  new Date(now.getTime() + 5.5 * 60 * 60 * 1000);

const FacultyCountdownTile: React.FC<{
  upcomingSession: ClassSession | null;
  liveSession: ClassSession | null;
  todaySessionCount: number;
  onNavigateTab?: (tabId: string) => void;
}> = ({ upcomingSession, liveSession, todaySessionCount, onNavigateTab }) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!upcomingSession) return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [upcomingSession?.id]);

  if (liveSession) {
    return (
      <GlassCard className="p-4 border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/20">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-manrope font-semibold text-[11px] text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              Live In Progress
            </div>
            <div className="font-grotesk font-extrabold text-2xl text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
              LIVE NOW
            </div>
            <div className="text-[11px] text-slate-700 dark:text-slate-300 font-inter mt-0.5 truncate max-w-[200px]">
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">Batch:</span>{' '}
              {liveSession.batchName} ({liveSession.subject})
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <Clock size={18} />
          </div>
        </div>
      </GlassCard>
    );
  }

  if (upcomingSession) {
    const ist = getISTShiftedDate(now);
    const currentMinutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
    const currentSeconds = ist.getUTCSeconds();
    const targetStartM = parseTimeToMinutes(upcomingSession.startTime);
    const diffMinutesTotal = targetStartM - currentMinutes - 1;

    if (diffMinutesTotal >= 0) {
      const remHours = Math.floor(diffMinutesTotal / 60);
      const remMinutes = diffMinutesTotal % 60;
      const remSeconds = 59 - currentSeconds;
      const pad = (n: number) => n.toString().padStart(2, '0');
      const isWithin30Mins = diffMinutesTotal <= 30;

      return (
        <GlassCard
          className={`p-4 transition ${
            isWithin30Mins
              ? 'border-amber-500/60 bg-amber-50/70 dark:bg-amber-950/25'
              : 'border-amber-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="font-manrope font-semibold text-[11px] text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                {isWithin30Mins && (
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping flex-shrink-0" />
                )}
                <span>
                  {isWithin30Mins ? '30-Min Alert Next:' : 'Next:'}{' '}
                  <span className="text-[#0072BC] dark:text-sky-300 font-bold">
                    {upcomingSession.batchName}
                  </span>
                </span>
              </div>
              <div
                className={`font-mono font-bold text-2xl mt-1 tabular-nums ${
                  isWithin30Mins ? 'text-amber-600 dark:text-amber-400' : 'text-[#F37021]'
                }`}
              >
                {remHours > 0 ? `${remHours}h ` : ''}
                {pad(remMinutes)}m {pad(remSeconds)}s
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 font-inter mt-0.5 truncate max-w-[200px]">
                Starts at {upcomingSession.startTime} IST • {upcomingSession.batchName}
              </div>
              {isWithin30Mins && onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('class-id')}
                  className="mt-2 text-[11px] font-manrope font-bold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <KeyRound size={11} />
                  <span>Open Class ID & Link →</span>
                </button>
              )}
            </div>
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                isWithin30Mins
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-600 dark:text-amber-400'
                  : 'bg-[#F37021]/10 border-[#F37021]/25 text-[#F37021]'
              }`}
            >
              <Clock size={18} />
            </div>
          </div>
        </GlassCard>
      );
    }
  }

  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-manrope font-semibold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Next Session
          </div>
          <div className="font-grotesk font-bold text-xl text-slate-800 dark:text-slate-200 mt-1">
            {todaySessionCount > 0 ? 'All Done Today' : 'No Sessions Today'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-inter mt-0.5">
            {todaySessionCount > 0
              ? 'All scheduled classes for today finished'
              : 'No scheduled lectures for today'}
          </div>
        </div>
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center">
          <Clock size={18} />
        </div>
      </div>
    </GlassCard>
  );
};

export const Dashboard: React.FC<DashboardProps> = ({
  classes,
  currentUser,
  notices,
  facultyList = [],
  batchFolders = [],
  availableMonths,
  onNavigateTab,
  onUpdateClassStatus,
  onDeleteClassSession,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const initialIST = useMemo(() => getCurrentISTWeekAndMonth(), []);
  const todayDayName = getCurrentDayOfWeek();
  const todayISO = getISTTodayISO();

  const [activeDay, setActiveDay] = useState<string>('Today');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => initialIST.owningMonth);
  const [selectedWeek, setSelectedWeek] = useState<string>(() => initialIST.week.id);
  const [showNoticeBanner, setShowNoticeBanner] = useState<boolean>(true);
  const [uploadNoteModalClass, setUploadNoteModalClass] = useState<ClassSession | null>(null);
  const [notesUrlInput, setNotesUrlInput] = useState<string>('');
  const [cancelModalClass, setCancelModalClass] = useState<ClassSession | null>(null);
  const [cancellationReasonInput, setCancellationReasonInput] = useState<string>('');
  const [editingClass, setEditingClass] = useState<ClassSession | null>(null);
  const [showPdfModal, setShowPdfModal] = useState<boolean>(false);
  const [currentTimestamp, setCurrentTimestamp] = useState<Date>(() => new Date());
  const [dismissedAlertClassIds, setDismissedAlertClassIds] = useState<string[]>([]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTimestamp(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);

  const istNow = getISTShiftedDate(currentTimestamp);
  const currentMinutes = istNow.getUTCHours() * 60 + istNow.getUTCMinutes();

  const getGreeting = () => {
    const hour = istNow.getUTCHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const getFormattedDate = () => {
    return new Date().toLocaleDateString('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const filteredClasses = useMemo(() => {
    if (!isAdmin && currentUser.facultyId) {
      return classes.filter(c =>
        doesClassBelongToFaculty(
          c,
          { id: currentUser.facultyId!, name: currentUser.name, initials: currentUser.initials },
          facultyList
        )
      );
    }
    return classes;
  }, [classes, currentUser, facultyList, isAdmin]);

  const isClassForToday = (c: ClassSession): boolean => {
    if (c.dateISO) return c.dateISO === todayISO;
    if (c.dateStr && c.dateStr.trim().length > 0) return false;
    return c.day === todayDayName;
  };

  const todayActualClasses = useMemo(
    () => sortClassesChronologically(filteredClasses.filter(isClassForToday)),
    [filteredClasses, todayISO, todayDayName]
  );

  const allInstituteTodayClasses = useMemo(
    () => sortClassesChronologically(classes.filter(isClassForToday)),
    [classes, todayISO, todayDayName]
  );

  const weekScopedClasses = useMemo(
    () => sortClassesChronologically(filterClassesByWeek(filteredClasses, selectedWeek)),
    [filteredClasses, selectedWeek]
  );

  const currentViewClasses = useMemo(() => {
    if (activeDay === 'Today') return todayActualClasses;
    if (activeDay === 'All') return weekScopedClasses;
    return sortClassesChronologically(weekScopedClasses.filter(c => c.day === activeDay));
  }, [activeDay, todayActualClasses, weekScopedClasses]);

  const handleWeekChange = (newWeek: string) => {
    setSelectedWeek(newWeek);
    if (isCurrentAcademicWeek(newWeek)) {
      setActiveDay('Today');
    } else {
      setActiveDay('All');
    }
  };

  const classesWithoutNotes = filteredClasses.filter(
    c => !c.isCancelled && !c.isHoliday && !c.notesUrl
  ).length;
  const classesWithNotes = filteredClasses.filter(
    c => !c.isCancelled && !c.isHoliday && Boolean(c.notesUrl)
  ).length;

  const cancelledClasses = useMemo(
    () => filteredClasses.filter(c => c.isCancelled),
    [filteredClasses]
  );

  const classesStartingWithin30Mins = useMemo(() => {
    const candidateClasses = isAdmin ? allInstituteTodayClasses : todayActualClasses;
    return candidateClasses
      .filter(c => !c.isCancelled && !c.isHoliday && !dismissedAlertClassIds.includes(c.id))
      .map(c => ({ cls: c, diffMins: parseTimeToMinutes(c.startTime) - currentMinutes }))
      .filter(item => item.diffMins >= 0 && item.diffMins <= 30)
      .sort((a, b) => a.diffMins - b.diffMins);
  }, [isAdmin, todayActualClasses, allInstituteTodayClasses, currentMinutes, dismissedAlertClassIds]);

  const todayFacultyActive = useMemo(() => {
    if (isAdmin) return [];
    return todayActualClasses
      .filter(c => !c.isCancelled)
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  }, [todayActualClasses, isAdmin]);

  const liveSession =
    todayFacultyActive.find(c => {
      const startM = parseTimeToMinutes(c.startTime);
      const endM = parseTimeToMinutes(c.endTime);
      return currentMinutes >= startM && currentMinutes <= endM;
    }) || null;

  const upcomingSession =
    todayFacultyActive.find(c => parseTimeToMinutes(c.startTime) > currentMinutes) || null;

  const uniqueBatches = useMemo(
    () => new Set(classes.map(c => c.batchName).filter(Boolean)).size,
    [classes]
  );
  const uniqueFaculty = useMemo(
    () => new Set(classes.map(c => c.facultyName).filter(Boolean)).size,
    [classes]
  );

  const visibleBatchFolders = useMemo(() => {
    if (isAdmin) return batchFolders;
    const myBatchNames = new Set(
      filteredClasses.map(c => (c.batchName || '').trim().toUpperCase()).filter(Boolean)
    );
    const matching = batchFolders.filter(b =>
      myBatchNames.has((b.batchName || '').trim().toUpperCase())
    );
    return matching.length > 0 ? matching : batchFolders;
  }, [batchFolders, filteredClasses, isAdmin]);

  const handleOpenUploadModal = (cls: ClassSession) => {
    if (!isAdmin) return;
    setUploadNoteModalClass(cls);
    setNotesUrlInput(cls.notesUrl || '');
  };

  const handleSaveNotes = async () => {
    if (!isAdmin || !uploadNoteModalClass || !onUpdateClassStatus) return;
    const cleanUrl = notesUrlInput.trim();
    await onUpdateClassStatus(uploadNoteModalClass.id, {
      notesStatus: cleanUrl ? 'uploaded' : 'pending',
      notesUrl: cleanUrl || undefined,
      taskComplete: Boolean(cleanUrl),
    });
    setUploadNoteModalClass(null);
  };

  const handleOpenCancelModal = (cls: ClassSession) => {
    if (!isAdmin) return;
    setCancelModalClass(cls);
    setCancellationReasonInput(cls.cancellationReason || 'Rescheduled due to academic adjustment');
  };

  const handleConfirmCancel = async () => {
    if (!isAdmin || !cancelModalClass || !onUpdateClassStatus) return;
    await onUpdateClassStatus(cancelModalClass.id, {
      isCancelled: true,
      cancellationReason: cancellationReasonInput.trim() || 'Cancelled by Admin',
    });
    setCancelModalClass(null);
  };

  const handleRestoreClass = async (classId: string) => {
    if (!isAdmin || !onUpdateClassStatus) return;
    await onUpdateClassStatus(classId, {
      isCancelled: false,
      cancellationReason: undefined,
    });
  };

  const handleSaveEditedClass = async (updated: ClassSession) => {
    if (!isAdmin || !onUpdateClassStatus) return;
    await onUpdateClassStatus(updated.id, updated);
  };

  const handleDeleteClass = async (classId: string) => {
    if (!isAdmin || !onDeleteClassSession) return;
    await onDeleteClassSession(classId);
  };

  const quickShortcuts = [
    { id: 'daily', label: 'Daily View', icon: CalendarDays, color: 'text-[#0072BC] dark:text-sky-400' },
    { id: 'timetable', label: 'Master Timetable', icon: BookOpenCheck, color: 'text-[#F37021] dark:text-amber-400' },
    { id: 'faculty-view', label: 'Workload & Diary', icon: Users, color: 'text-indigo-600 dark:text-indigo-400' },
    { id: 'class-id', label: 'Class ID & QR', icon: KeyRound, color: 'text-emerald-600 dark:text-emerald-400' },
    { id: 'drive', label: 'Drive & Hub', icon: FolderKanban, color: 'text-violet-600 dark:text-violet-400' },
    ...(isAdmin
      ? [
          { id: 'poster', label: 'Poster Studio', icon: Image, color: 'text-purple-600 dark:text-purple-400' },
          { id: 'schedule', label: 'Schedule Editor', icon: CalendarPlus, color: 'text-rose-700 dark:text-rose-400' },
          { id: 'backup', label: 'Backup Center', icon: CloudCog, color: 'text-blue-600 dark:text-blue-400' },
          { id: 'settings', label: 'Settings', icon: Settings, color: 'text-slate-600 dark:text-slate-300' },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 pb-16">
      {/* Executive Header Bento Tile */}
      <GlassCard className="p-5 sm:p-6" hover={false}>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#0072BC] text-white flex items-center justify-center font-grotesk font-extrabold text-base flex-shrink-0">
              {currentUser.initials || 'NP'}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-grotesk font-extrabold text-lg sm:text-xl text-slate-900 dark:text-white">
                  {getGreeting()},{' '}
                  <span className="text-[#0072BC] dark:text-sky-400">{currentUser.name}</span>
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#0072BC]/10 dark:bg-sky-500/15 border border-[#0072BC]/25 dark:border-sky-500/30 text-[10px] font-manrope font-bold text-[#005792] dark:text-sky-300 uppercase">
                  {isAdmin ? 'Administrator' : `${currentUser.subject || 'Faculty'} · Read-Only`}
                </span>
              </div>
              <p className="font-inter text-slate-600 dark:text-slate-400 text-xs flex items-center gap-2 flex-wrap">
                <span>{getFormattedDate()} (IST)</span>
                <span>•</span>
                <span>Narayana Prodigy Academic Hub</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto justify-start md:justify-end flex-wrap">
            <button
              type="button"
              onClick={() => setShowPdfModal(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white font-manrope font-bold text-xs uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
              title="Generate printable PDF report of weekly schedule"
            >
              <FileDown size={14} className="text-[#0072BC] dark:text-sky-400" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('faculty-view')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-manrope font-bold text-xs uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
            >
              <Users size={14} className="text-[#0072BC] dark:text-sky-400" />
              <span>{isAdmin ? 'Roster & Workload' : 'My Workload'}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigateTab('schedule')}
                className="px-3.5 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-bold text-xs tracking-wider uppercase transition flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} />
                <span>Add Class</span>
              </button>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Notice Banner */}
      {showNoticeBanner && notices.length > 0 && (
        <GlassCard className="p-3.5 bg-sky-50/80 dark:bg-sky-950/20 border-sky-200 dark:border-sky-500/30" hover={false}>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-1.5 rounded-lg bg-[#0072BC]/15 text-[#005792] dark:text-sky-400 flex-shrink-0">
                <Megaphone size={16} />
              </div>
              <div className="overflow-hidden">
                <span className="font-manrope font-bold text-[10px] text-[#005792] dark:text-sky-400 uppercase tracking-wider block">
                  Campus Circular Bulletin
                </span>
                <p className="font-inter text-xs text-slate-700 dark:text-slate-300 truncate">
                  {notices[0]?.title}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowNoticeBanner(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg cursor-pointer"
              title="Dismiss banner"
            >
              <X size={15} />
            </button>
          </div>
        </GlassCard>
      )}

      {/* 30-Minute Pre-Class Alert */}
      {classesStartingWithin30Mins.length > 0 && (
        <div className="space-y-3">
          {classesStartingWithin30Mins.map(({ cls, diffMins }) => {
            const hasLink = Boolean(cls.directLink || cls.zoomMeetingId);
            return (
              <GlassCard
                key={`alert-${cls.id}`}
                className="p-4 bg-amber-50/80 dark:bg-amber-950/25 border-amber-300 dark:border-amber-500/50"
                hover={false}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/40 flex-shrink-0 mt-0.5">
                      <Bell size={18} />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 font-manrope font-extrabold text-[10px] uppercase border border-amber-500/40">
                          30-Minute Pre-Class Alert
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white text-xs tabular-nums">
                          Starts in {diffMins === 0 ? '< 1' : diffMins} min ({cls.startTime} IST)
                        </span>
                      </div>

                      <div className="text-slate-900 dark:text-white font-grotesk font-bold text-sm flex items-center gap-2 flex-wrap">
                        <span>
                          Batch: <span className="text-[#0072BC] dark:text-amber-300">{cls.batchName}</span>
                        </span>
                        <span className="text-slate-400">•</span>
                        <span>{cls.subject}</span>
                        <span className="text-slate-400">•</span>
                        <span className="text-slate-600 dark:text-slate-300 font-normal">
                          Educator: <span className="font-semibold text-slate-900 dark:text-white">{cls.facultyName}</span>
                        </span>
                      </div>

                      <div className="text-xs font-inter">
                        {hasLink ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
                            <CheckCircle2 size={13} /> Class Meeting Link Ready
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1">
                            <AlertTriangle size={13} />
                            {isAdmin
                              ? 'Link not allotted yet — allot Class ID before start'
                              : 'Meeting link pending from coordinator'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0 self-end md:self-center">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('class-id')}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-manrope font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <KeyRound size={14} />
                      <span>
                        {hasLink
                          ? 'View Class ID Link'
                          : isAdmin
                            ? 'Allot Class ID Link'
                            : 'Open Class ID'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDismissedAlertClassIds(prev => [...prev, cls.id])}
                      className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                      title="Dismiss alert"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* 4 Bento Stat Command Center Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-manrope font-semibold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                {isAdmin
                  ? `Institute Today (${todayDayName})`
                  : `My Today's Sessions (${todayDayName})`}
              </div>
              <div className="font-grotesk font-extrabold text-2xl text-slate-900 dark:text-white mt-1 tabular-nums">
                {isAdmin ? allInstituteTodayClasses.length : todayActualClasses.length}{' '}
                <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">slots</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-inter mt-0.5">
                {isAdmin
                  ? allInstituteTodayClasses.length === 0
                    ? 'No sessions scheduled today'
                    : `${allInstituteTodayClasses.filter(c => !c.isCancelled).length} active · ${allInstituteTodayClasses.filter(c => c.isCancelled).length} cancelled`
                  : todayActualClasses.length === 0
                    ? 'No sessions scheduled for you today'
                    : `${todayActualClasses.filter(c => !c.isCancelled).length} active · ${todayActualClasses.filter(c => c.isCancelled).length} cancelled`}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#0072BC]/10 dark:bg-sky-500/15 border border-[#0072BC]/20 dark:border-sky-500/25 text-[#0072BC] dark:text-sky-400 flex items-center justify-center">
              <CalendarDays size={18} />
            </div>
          </div>
        </GlassCard>

        {isAdmin ? (
          <GlassCard className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-manrope font-semibold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Active Batches & Faculty
                </div>
                <div className="font-grotesk font-extrabold text-2xl text-[#0072BC] dark:text-sky-400 mt-1 tabular-nums">
                  {uniqueBatches}{' '}
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">batches</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-inter mt-0.5">
                  {uniqueFaculty} educators in roster
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#0072BC]/10 dark:bg-sky-500/15 border border-[#0072BC]/20 dark:border-sky-500/25 text-[#0072BC] dark:text-sky-400 flex items-center justify-center">
                <Users size={18} />
              </div>
            </div>
          </GlassCard>
        ) : (
          <FacultyCountdownTile
            upcomingSession={upcomingSession}
            liveSession={liveSession}
            todaySessionCount={todayFacultyActive.length}
            onNavigateTab={onNavigateTab}
          />
        )}

        <GlassCard className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-manrope font-semibold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Lecture Notes Status
              </div>
              <div className="font-grotesk font-extrabold text-2xl text-[#F37021] dark:text-amber-400 mt-1 tabular-nums">
                {classesWithNotes}{' '}
                <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">
                  / {filteredClasses.filter(c => !c.isCancelled).length}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-inter mt-0.5">
                {classesWithoutNotes > 0
                  ? `${classesWithoutNotes} sessions without notes link`
                  : 'All scheduled sessions have notes attached'}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#F37021]/10 dark:bg-amber-500/15 border border-[#F37021]/25 text-[#F37021] dark:text-amber-400 flex items-center justify-center">
              <Upload size={18} />
            </div>
          </div>
        </GlassCard>

        <GlassCard
          onClick={() => {
            const el = document.getElementById('cancelled-section');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
          className={`p-4 cursor-pointer transition ${
            cancelledClasses.length > 0 ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/20' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="font-manrope font-semibold text-[11px] text-rose-700 dark:text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                {isAdmin ? 'Total Cancelled (All)' : 'My Cancelled Slots'}
              </div>
              <div className="font-grotesk font-extrabold text-2xl text-rose-700 dark:text-rose-400 mt-1 tabular-nums">
                {cancelledClasses.length}{' '}
                <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">slots</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-inter mt-0.5">
                {isAdmin ? 'Across all faculty members' : `For ${currentUser.name}`}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-400 flex items-center justify-center">
              <AlertTriangle size={18} />
            </div>
          </div>
        </GlassCard>
      </div>

      {/* AI Daily Brief */}
      <AiDailyBrief
        currentUser={currentUser}
        activeDay={activeDay === 'Today' ? todayDayName : activeDay}
        classes={currentViewClasses}
        notices={notices}
        pendingNotesCount={classesWithoutNotes}
      />

      {/* Batch Drive Folders & Syllabus Hub */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderKanban size={18} className="text-[#0072BC] dark:text-sky-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white tracking-wide uppercase">
              {isAdmin ? 'Batch Drive Folders & Syllabus Hub' : 'My Batch Drive Folders'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('drive')}
            className="text-xs font-semibold text-[#0072BC] dark:text-sky-400 hover:underline cursor-pointer"
          >
            View All in Drive Hub →
          </button>
        </div>

        {visibleBatchFolders.length === 0 ? (
          <GlassCard className="p-6 text-center text-xs text-slate-500 dark:text-slate-400" hover={false}>
            No batch Drive folders assigned yet.
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {visibleBatchFolders.slice(0, 8).map(folder => (
              <GlassCard key={folder.id} className="p-4 flex flex-col justify-between min-h-[140px]">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-grotesk font-bold text-xs text-slate-900 dark:text-white truncate">
                      {folder.batchName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full font-manrope font-bold text-[9px] uppercase bg-sky-50 dark:bg-sky-500/15 text-[#005792] dark:text-sky-300 border border-sky-200 dark:border-sky-500/30 flex-shrink-0">
                      {folder.category}
                    </span>
                  </div>
                  <p className="font-inter text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {folder.description || 'Batch Drive materials, notes & DPPs'}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 mt-2">
                  {folder.driveUrl ? (
                    <a
                      href={folder.driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-[#0072BC] hover:text-white text-slate-800 dark:text-slate-200 font-manrope font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition"
                    >
                      <span>Open Drive</span>
                      <ExternalLink size={11} />
                    </a>
                  ) : (
                    <span className="block text-center text-[11px] text-slate-400 py-1">
                      Drive URL Pending
                    </span>
                  )}
                </div>
              </GlassCard>
            ))}
          </div>
        )}
      </div>

      {/* Sessions & Timetable Section */}
      <div className="space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white tracking-wide uppercase flex items-center gap-2">
              <CalendarDays size={16} className="text-[#0072BC] dark:text-sky-400" />
              <span>
                {activeDay === 'Today'
                  ? `Today's Sessions (${todayDayName})`
                  : activeDay === 'All'
                    ? 'All Weekly Sessions'
                    : `${activeDay} Sessions`}{' '}
                ({currentViewClasses.length})
              </span>
            </h3>
            <span className="font-manrope text-xs text-slate-500 dark:text-slate-400">
              {!isAdmin ? `• ${currentUser.name}` : '• All Educators'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <MonthWeekSelector
              selectedMonth={selectedMonth}
              selectedWeekId={selectedWeek}
              availableMonths={availableMonths}
              includeAllOption
              onMonthChange={(ym, defaultWeekId) => {
                setSelectedMonth(ym);
                handleWeekChange(defaultWeekId);
              }}
              onWeekChange={handleWeekChange}
            />

            <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-1">
              {(isCurrentAcademicWeek(selectedWeek)
                ? ['Today', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'All']
                : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'All']
              ).map(dayName => {
                const isSelected = activeDay === dayName;
                const isActuallyToday =
                  isCurrentAcademicWeek(selectedWeek) &&
                  (dayName === 'Today' || dayName === todayDayName);

                return (
                  <button
                    key={dayName}
                    type="button"
                    onClick={() => setActiveDay(dayName)}
                    className={`px-2.5 py-1.5 rounded-xl font-manrope font-bold text-[10px] uppercase transition cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? 'bg-[#0072BC] text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    } ${isActuallyToday && !isSelected ? 'ring-1 ring-emerald-500/70 text-emerald-700 dark:text-emerald-300' : ''}`}
                  >
                    <span>
                      {dayName === 'Today' ? `Today (${todayDayName.slice(0, 3)})` : dayName.slice(0, 3)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Timetable Session Cards */}
        {currentViewClasses.length === 0 ? (
          <GlassCard className="p-8 text-center space-y-2">
            <CalendarDays size={32} className="mx-auto text-slate-400" />
            <h4 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
              No Sessions Scheduled for {activeDay === 'Today' ? `Today (${todayDayName})` : activeDay}
            </h4>
            <p className="font-inter text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Switch the day or week selector above to inspect other scheduled slots.
            </p>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {currentViewClasses.map(cls => {
              const isClassLive =
                isClassForToday(cls) &&
                currentMinutes >= parseTimeToMinutes(cls.startTime) &&
                currentMinutes <= parseTimeToMinutes(cls.endTime) &&
                !cls.isCancelled;
              const meetUrl = getSafeMeetingUrl(cls);

              return (
                <GlassCard
                  key={cls.id}
                  className={`p-4 transition ${
                    cls.isCancelled
                      ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/15'
                      : isClassLive
                        ? 'border-emerald-400 dark:border-emerald-500/60 ring-1 ring-emerald-400/40'
                        : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full font-manrope font-bold text-[10px] uppercase bg-sky-50 dark:bg-sky-500/15 text-[#005792] dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                          {cls.subject}
                        </span>
                        <span className="font-mono text-xs text-slate-700 dark:text-slate-300 font-semibold tabular-nums">
                          {cls.startTime} - {cls.endTime}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          ({cls.day})
                        </span>
                      </div>

                      {cls.isCancelled ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white font-manrope font-bold text-[9px] uppercase">
                          CANCELLED
                        </span>
                      ) : isClassLive ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-manrope font-bold text-[9px] uppercase">
                          LIVE NOW
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-manrope font-bold text-[10px] truncate max-w-[160px]">
                          {cls.slotName}
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-manrope font-extrabold text-[10px] uppercase text-[#005792] dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15 px-2 py-0.5 rounded border border-sky-200 dark:border-sky-500/25">
                          BATCH
                        </span>
                        <h4
                          className={`font-grotesk font-extrabold text-base text-slate-900 dark:text-white ${
                            cls.isCancelled ? 'line-through text-slate-400' : ''
                          }`}
                        >
                          {cls.batchName}
                        </h4>
                      </div>
                      <p className="font-inter text-xs text-slate-600 dark:text-slate-300 mt-1">
                        Educator:{' '}
                        <span className="text-slate-900 dark:text-white font-semibold">
                          {cls.facultyName}
                        </span>{' '}
                        ({cls.subject})
                      </p>
                      {cls.dateISO && (
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          Date: {cls.dateISO} ({cls.day})
                        </p>
                      )}
                      {cls.cancellationReason && (
                        <p className="font-inter text-xs text-rose-700 dark:text-rose-400 mt-1 italic">
                          Reason: {cls.cancellationReason}
                        </p>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                      {!cls.isCancelled ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          {cls.notesUrl ? (
                            <>
                              <a
                                href={cls.notesUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-manrope font-bold text-xs flex items-center gap-1.5"
                              >
                                <FileCheck size={13} />
                                <span>Open Notes</span>
                              </a>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenUploadModal(cls)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-manrope text-[11px] cursor-pointer"
                                >
                                  Edit Link
                                </button>
                              )}
                            </>
                          ) : isAdmin ? (
                            <button
                              type="button"
                              onClick={() => handleOpenUploadModal(cls)}
                              className="px-3 py-1.5 rounded-lg bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                            >
                              <FileUp size={13} />
                              <span>Upload Notes</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Notes Pending
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-rose-700 dark:text-rose-400 italic">
                          Session cancelled
                        </span>
                      )}

                      <div className="flex items-center gap-2 ml-auto flex-wrap">
                        {!cls.isCancelled && meetUrl && (
                          <a
                            href={meetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-grotesk font-semibold text-[#0072BC] dark:text-sky-400 hover:underline flex items-center gap-1"
                          >
                            <span>Join Class</span>
                            <ExternalLink size={11} />
                          </a>
                        )}

                        {isAdmin && (
                          <>
                            {!cls.isCancelled ? (
                              <button
                                type="button"
                                onClick={() => handleOpenCancelModal(cls)}
                                className="px-2 py-1 rounded-lg text-[10px] font-manrope font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 border border-rose-200 dark:border-rose-500/25 cursor-pointer"
                              >
                                Cancel
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRestoreClass(cls.id)}
                                className="px-2.5 py-1 rounded-lg text-xs font-manrope font-bold bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/35 cursor-pointer flex items-center gap-1"
                              >
                                <RotateCcw size={12} />
                                <span>Restore</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setEditingClass(cls)}
                              className="px-2.5 py-1 rounded-lg text-xs font-manrope font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer flex items-center gap-1"
                            >
                              <Edit size={12} className="text-[#0072BC] dark:text-sky-400" />
                              <span>Edit</span>
                            </button>

                            {onDeleteClassSession && (
                              <button
                                type="button"
                                onClick={() => handleDeleteClass(cls.id)}
                                className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                title="Delete class"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )}
      </div>

      {/* Cancelled Classes Section */}
      <div id="cancelled-section" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-grotesk font-bold text-sm text-rose-700 dark:text-rose-400 tracking-wide uppercase flex items-center gap-2">
            <XCircle size={16} />
            <span>
              {isAdmin ? 'All Institute Cancelled Classes' : 'My Cancelled Classes'} ({cancelledClasses.length})
            </span>
          </h3>
        </div>

        {cancelledClasses.length === 0 ? (
          <GlassCard className="p-4 bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-inter text-xs font-medium flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>All scheduled sessions are currently active.</span>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {cancelledClasses.map(cls => (
              <GlassCard
                key={cls.id}
                className="p-4 border-rose-200 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/20"
              >
                <div className="flex items-center justify-between">
                  <span className="font-grotesk font-bold text-xs text-slate-900 dark:text-white line-through">
                    {cls.batchName} ({cls.subject})
                  </span>
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-manrope font-bold text-[9px] uppercase">
                    CANCELLED
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 font-inter mt-1.5 space-y-0.5">
                  <div>
                    {cls.day} {cls.dateISO ? `(${cls.dateISO})` : ''} • {cls.startTime} - {cls.endTime}
                  </div>
                  {isAdmin && (
                    <div className="text-[#0072BC] dark:text-sky-300 font-semibold">
                      Educator: {cls.facultyName}
                    </div>
                  )}
                </div>
                <p className="font-inter text-xs text-rose-700 dark:text-rose-300 mt-2 p-2 rounded-lg bg-white/70 dark:bg-black/30 border border-rose-200 dark:border-rose-500/20">
                  <span className="font-bold">Reason:</span>{' '}
                  {cls.cancellationReason || 'Rescheduled / Academic adjustment'}
                </p>

                {isAdmin && (
                  <div className="pt-2 mt-2 border-t border-rose-200 dark:border-rose-500/20 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingClass(cls)}
                      className="px-2.5 py-1 rounded-lg text-xs font-manrope font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer flex items-center gap-1"
                    >
                      <Edit size={12} className="text-[#0072BC] dark:text-sky-400" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRestoreClass(cls.id)}
                      className="px-2.5 py-1 rounded-lg text-xs font-manrope font-bold bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/35 cursor-pointer flex items-center gap-1"
                    >
                      <RotateCcw size={12} />
                      <span>Restore</span>
                    </button>
                  </div>
                )}
              </GlassCard>
            ))}
          </div>
        )}
      </div>

      {/* Quick Access Shortcuts */}
      <div className="space-y-3">
        <h3 className="font-grotesk font-bold text-xs text-slate-500 dark:text-slate-400 tracking-wider uppercase">
          Quick Navigation Shortcuts
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
          {quickShortcuts.map(item => {
            const Icon = item.icon;
            return (
              <GlassCard
                key={item.id}
                onClick={() => onNavigateTab(item.id)}
                className="p-3.5 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className={`p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 ${item.color}`}>
                    <Icon size={17} />
                  </div>
                  <span className="font-grotesk font-bold text-xs text-slate-900 dark:text-white">
                    {item.label}
                  </span>
                </div>
              </GlassCard>
            );
          })}
        </div>
      </div>

      {/* Admin-only Modals */}
      {isAdmin && uploadNoteModalClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <GlassCard className="max-w-md w-full p-6 space-y-4" hover={false}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h4 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
                  Upload Notes — {uploadNoteModalClass.batchName}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-inter">
                  {uploadNoteModalClass.subject} • {uploadNoteModalClass.day} ({uploadNoteModalClass.startTime})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadNoteModalClass(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-manrope font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Google Drive Notes Link / Resource URL
              </label>
              <div className="relative">
                <input
                  type="url"
                  value={notesUrlInput}
                  onChange={e => setNotesUrlInput(e.target.value)}
                  placeholder="https://drive.google.com/your-lecture-notes-link"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0072BC] pl-9"
                  autoFocus
                />
                <Link2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              </div>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setUploadNoteModalClass(null)}
                className="flex-1 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-manrope font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNotes}
                className="flex-1 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-bold text-xs uppercase cursor-pointer"
              >
                Save Notes Link
              </button>
            </div>
          </GlassCard>
        </div>
      )}

      {isAdmin && cancelModalClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <GlassCard className="max-w-md w-full p-6 space-y-4" hover={false}>
            <div className="flex items-center justify-between border-b border-rose-200 dark:border-rose-500/20 pb-3">
              <div>
                <h4 className="font-grotesk font-bold text-sm text-rose-700 dark:text-rose-400">
                  Cancel Class Session
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-inter">
                  Batch: {cancelModalClass.batchName} ({cancelModalClass.subject}) • {cancelModalClass.day}{' '}
                  {cancelModalClass.startTime}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalClass(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-manrope font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Reason for Cancellation
              </label>
              <input
                type="text"
                value={cancellationReasonInput}
                onChange={e => setCancellationReasonInput(e.target.value)}
                placeholder="e.g. Rescheduled Olympiad Workshop"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-rose-300 dark:border-rose-500/30 text-slate-900 dark:text-rose-200 font-inter text-xs focus:outline-none"
                autoFocus
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalClass(null)}
                className="flex-1 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-manrope font-bold text-xs cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-manrope font-bold text-xs uppercase cursor-pointer"
              >
                Confirm Cancellation
              </button>
            </div>
          </GlassCard>
        </div>
      )}

      {isAdmin && editingClass && (
        <EditClassModal
          cls={editingClass}
          facultyList={facultyList}
          isOpen={Boolean(editingClass)}
          onClose={() => setEditingClass(null)}
          onSave={handleSaveEditedClass}
          onDelete={handleDeleteClass}
        />
      )}

      <SchedulePdfModal
        isOpen={showPdfModal}
        onClose={() => setShowPdfModal(false)}
        classes={classes}
        currentUser={currentUser}
      />
    </div>
  );
};
