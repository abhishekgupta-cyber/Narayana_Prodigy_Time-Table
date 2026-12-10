import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Plus,
  Clock,
  Mail,
  Phone,
  X,
  Edit,
  Trash2,
  AlertTriangle,
  FolderKanban,
  ExternalLink,
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { BatchFolder, ClassSession, Faculty, UserProfile } from '../types';
import { EditClassModal } from './EditClassModal';
import { MonthWeekSelector } from './MonthWeekSelector';
import {
  filterClassesByWeek,
  doesClassBelongToFaculty,
  deduplicateFacultyList,
  getCurrentISTWeekAndMonth,
  getCurrentDayOfWeek,
  getISTTodayISO,
  getISTDayNameForDate,
  sortClassesChronologically,
  isCurrentAcademicWeek,
  formatMonthLabel,
  getMondayOfWeek,
  getOwningMonthForWeek,
  MonthOption,
} from '../utils/weekUtils';
import { isDoubtSession } from '../utils/overlapDetection';

interface FacultyViewProps {
  facultyList: Faculty[];
  classes: ClassSession[];
  currentUser: UserProfile;
  availableBatches?: string[];
  batchFolders?: BatchFolder[];
  availableMonths?: MonthOption[];
  onAddClassSession?: (session: Partial<ClassSession>) => void | Promise<void>;
  onUpdateClassStatus?: (classId: string, updates: Partial<ClassSession>) => void | Promise<void>;
  onDeleteClassSession?: (classId: string) => void | Promise<void>;
  onAddFaculty?: (newFac: Faculty) => void | Promise<void>;
  onUpdateFaculty?: (facultyId: string, updates: Partial<Faculty>) => void | Promise<void>;
  onDeleteFaculty?: (facultyId: string) => void | Promise<void>;
}

const parseTimeToMinutes = (timeStr?: string): number | null => {
  if (!timeStr) return null;
  const clean = timeStr.trim();
  const match12 = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let h = parseInt(match12[1], 10);
    const m = parseInt(match12[2], 10);
    const ampm = match12[3].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  }
  const match24 = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h = parseInt(match24[1], 10);
    const m = parseInt(match24[2], 10);
    return h * 60 + m;
  }
  return null;
};

const formatMinutesToHrsMins = (totalMins: number): string => {
  if (totalMins <= 0) return '0h 00m';
  const hrs = Math.floor(totalMins / 60);
  const mins = Math.round(totalMins % 60);
  return `${hrs}h ${mins.toString().padStart(2, '0')}m`;
};

export const FacultyView: React.FC<FacultyViewProps> = ({
  facultyList,
  classes,
  currentUser,
  availableBatches = [],
  batchFolders = [],
  availableMonths: availableMonthsProp,
  onAddClassSession,
  onUpdateClassStatus,
  onDeleteClassSession,
  onAddFaculty,
  onUpdateFaculty,
  onDeleteFaculty,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const uniqueFacultyList = useMemo(() => deduplicateFacultyList(facultyList), [facultyList]);
  const initialIST = useMemo(() => getCurrentISTWeekAndMonth(), []);

  const [selectedFacultyId, setSelectedFacultyId] = useState<string>(() => {
    if (!isAdmin && currentUser.facultyId) {
      return currentUser.facultyId;
    }
    return uniqueFacultyList[0]?.id || facultyList[0]?.id || '';
  });

  React.useEffect(() => {
    if (!isAdmin && currentUser.facultyId) {
      setSelectedFacultyId(currentUser.facultyId);
    } else if (isAdmin && !selectedFacultyId && uniqueFacultyList[0]?.id) {
      setSelectedFacultyId(uniqueFacultyList[0].id);
    }
  }, [currentUser, isAdmin, selectedFacultyId, uniqueFacultyList]);

  const [selectedAnalyticsDay, setSelectedAnalyticsDay] = useState<ClassSession['day']>(() =>
    getCurrentDayOfWeek()
  );
  const [facultyDayFilter, setFacultyDayFilter] = useState<ClassSession['day'] | 'all'>(() =>
    getCurrentDayOfWeek()
  );
  const [breakdownMode, setBreakdownMode] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [selectedWeekMonth, setSelectedWeekMonth] = useState<string>(() => initialIST.owningMonth);
  const [selectedWeekFilter, setSelectedWeekFilter] = useState<string>(() => initialIST.week.id);
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>(() => initialIST.owningMonth);

  const [showAddClassModal, setShowAddClassModal] = useState<boolean>(false);
  const [showFacultyModal, setShowFacultyModal] = useState<boolean>(false);
  const [editingFaculty, setEditingFaculty] = useState<Faculty | null>(null);
  const [showDeleteFacultyConfirm, setShowDeleteFacultyConfirm] = useState<boolean>(false);
  const [editingClass, setEditingClass] = useState<ClassSession | null>(null);

  const batchList = useMemo(
    () => Array.from(new Set([...availableBatches, ...classes.map(c => c.batchName)].filter(Boolean))),
    [availableBatches, classes]
  );

  // Add Class Form State (Admin only)
  const [newDay, setNewDay] = useState<ClassSession['day']>(() => getCurrentDayOfWeek());
  const [newSubject, setNewSubject] = useState<ClassSession['subject']>(
    (uniqueFacultyList[0]?.subject as ClassSession['subject']) || 'Physics'
  );
  const [newFacultyId, setNewFacultyId] = useState<string>(() => uniqueFacultyList[0]?.id || '');
  const [newBatchName, setNewBatchName] = useState<string>(batchList[0] || '');
  const [newClassType, setNewClassType] = useState<ClassSession['classType']>('class');
  const [newStartTime, setNewStartTime] = useState<string>('05:00 PM');
  const [newEndTime, setNewEndTime] = useState<string>('05:55 PM');
  const [newDateISO, setNewDateISO] = useState<string>(() => getISTTodayISO());

  React.useEffect(() => {
    if (!newBatchName && batchList.length > 0) {
      setNewBatchName(batchList[0]);
    }
  }, [batchList, newBatchName]);

  // Faculty Form State (Admin only)
  const [facName, setFacName] = useState<string>('');
  const [facSubject, setFacSubject] = useState<Faculty['subject']>('Physics');
  const [facInitials, setFacInitials] = useState<string>('');
  const [facEmail, setFacEmail] = useState<string>('');
  const [facPhone, setFacPhone] = useState<string>('');
  const [facColor, setFacColor] = useState<string>('#0072BC');

  const selectedFaculty = useMemo(() => {
    if (!isAdmin && currentUser.facultyId) {
      return (
        uniqueFacultyList.find(f => f.id === currentUser.facultyId) || {
          id: currentUser.facultyId,
          name: currentUser.name,
          subject: (currentUser.subject as Faculty['subject']) || 'General',
          initials: currentUser.initials || currentUser.name.slice(0, 2).toUpperCase(),
          color: '#0072BC',
          borderColor: 'border-sky-500',
          badgeBg: 'bg-sky-500/15 text-sky-600',
          classesThisWeek: 0,
        }
      );
    }
    return uniqueFacultyList.find(f => f.id === selectedFacultyId) || uniqueFacultyList[0];
  }, [isAdmin, currentUser, uniqueFacultyList, selectedFacultyId]);

  const allFacultyClasses = useMemo(() => {
    if (!selectedFaculty) return [];
    return sortClassesChronologically(
      classes.filter(c => doesClassBelongToFaculty(c, selectedFaculty, uniqueFacultyList))
    );
  }, [classes, selectedFaculty, uniqueFacultyList]);

  const facultyClasses = useMemo(() => {
    return sortClassesChronologically(filterClassesByWeek(allFacultyClasses, selectedWeekFilter));
  }, [allFacultyClasses, selectedWeekFilter]);

  const activeFacultyClasses = useMemo(
    () => facultyClasses.filter(c => !c.isCancelled && !c.isHoliday),
    [facultyClasses]
  );

  const displayedFacultyClasses = useMemo(() => {
    if (facultyDayFilter === 'all') {
      return facultyClasses;
    }
    return facultyClasses.filter(c => c.day === facultyDayFilter);
  }, [facultyClasses, facultyDayFilter]);

  const allActiveFacultyClasses = useMemo(
    () => allFacultyClasses.filter(c => !c.isCancelled && !c.isHoliday),
    [allFacultyClasses]
  );

  // Batch Drive links relevant to the selected faculty's batches
  const facultyBatchFolders = useMemo(() => {
    const batchNames = new Set(allFacultyClasses.map(c => (c.batchName || '').trim().toUpperCase()));
    return batchFolders.filter(b => batchNames.has((b.batchName || '').trim().toUpperCase()));
  }, [allFacultyClasses, batchFolders]);

  // Available months merged from server/prop and scheduled classes
  const availableMonths = useMemo(() => {
    const map = new Map<string, MonthOption>();
    if (availableMonthsProp) {
      for (const m of availableMonthsProp) {
        map.set(m.yearMonth, m);
      }
    }
    const curMonth = initialIST.owningMonth;
    if (!map.has(curMonth)) {
      map.set(curMonth, {
        yearMonth: curMonth,
        label: formatMonthLabel(curMonth),
        isCurrent: true,
      });
    }
    for (const c of classes) {
      if (c.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(c.dateISO)) {
        const ym = c.dateISO.slice(0, 7);
        if (!map.has(ym)) {
          map.set(ym, {
            yearMonth: ym,
            label: formatMonthLabel(ym),
            isCurrent: ym === curMonth,
          });
        }
        try {
          const owner = getOwningMonthForWeek(getMondayOfWeek(c.dateISO));
          if (!map.has(owner)) {
            map.set(owner, {
              yearMonth: owner,
              label: formatMonthLabel(owner),
              isCurrent: owner === curMonth,
            });
          }
        } catch {
          // ignore invalid dates
        }
      }
    }
    return Array.from(map.values())
      .sort((a, b) => a.yearMonth.localeCompare(b.yearMonth))
      .map(m => ({ id: m.yearMonth, label: m.label }));
  }, [availableMonthsProp, classes, initialIST.owningMonth]);

  /**
   * ACCURATE WORKLOAD & BUFFER CALCULATION ENGINE (PRESERVED EXACTLY AS BEFORE)
   */
  const computeDateGroupWorkload = (sessionList: ClassSession[]) => {
    if (sessionList.length === 0) {
      return {
        totalSlots: 0,
        lectureSlots: 0,
        doubtSlots: 0,
        netMinutes: 0,
        bufferMinutes: 0,
        totalSpanWithBufferMinutes: 0,
        windowLabel: 'No sessions'
      };
    }

    const byDate = new Map<string, ClassSession[]>();
    sessionList.forEach(s => {
      const dateKey = s.dateISO || s.dateStr || s.day;
      const list = byDate.get(dateKey) || [];
      list.push(s);
      byDate.set(dateKey, list);
    });

    let totalNet = 0;
    let totalSpan = 0;
    let totalBuffer = 0;
    const windowLabels: string[] = [];

    byDate.forEach(dateSessions => {
      let earliestStart = Infinity;
      let latestEnd = -Infinity;
      let earliestStr = '';
      let latestStr = '';
      let dayNet = 0;

      dateSessions.forEach(s => {
        const st = parseTimeToMinutes(s.startTime);
        const et = parseTimeToMinutes(s.endTime);
        if (st !== null && et !== null && et > st) {
          const rawDur = et - st;
          dayNet += rawDur;
          if (st < earliestStart) {
            earliestStart = st;
            earliestStr = s.startTime;
          }
          const effectiveEnd = et % 60 === 55 ? et + 5 : et;
          if (effectiveEnd > latestEnd) {
            latestEnd = effectiveEnd;
            latestStr = s.endTime;
          }
        } else {
          dayNet += 60;
        }
      });

      const daySpan =
        earliestStart !== Infinity && latestEnd !== -Infinity && latestEnd > earliestStart
          ? latestEnd - earliestStart
          : dayNet;
      const dayBuffer = Math.max(0, daySpan - dayNet);

      totalNet += dayNet;
      totalSpan += daySpan;
      totalBuffer += dayBuffer;
      if (earliestStr && latestStr) {
        windowLabels.push(`${earliestStr} -> ${latestStr}`);
      }
    });

    return {
      totalSlots: sessionList.length,
      lectureSlots: sessionList.filter(c => !isDoubtSession(c)).length,
      doubtSlots: sessionList.filter(c => isDoubtSession(c)).length,
      netMinutes: totalNet,
      bufferMinutes: totalBuffer,
      totalSpanWithBufferMinutes: totalSpan,
      windowLabel: windowLabels[0] || 'Active Window'
    };
  };

  const workloadAnalytics = useMemo(() => {
    const daysOrder: ClassSession['day'][] = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday'
    ];

    const totalAssignedLectures = activeFacultyClasses.filter(c => !isDoubtSession(c)).length;
    const totalDoubtSessions = activeFacultyClasses.filter(c => isDoubtSession(c)).length;

    const perDayStats: Record<
      string,
      {
        totalSlots: number;
        lectureSlots: number;
        doubtSlots: number;
        netMinutes: number;
        bufferMinutes: number;
        totalSpanWithBufferMinutes: number;
        windowLabel: string;
      }
    > = {};

    let weeklySpanWithBufferMinutes = 0;
    let weeklyNetMinutes = 0;
    let weeklyBufferMinutes = 0;

    daysOrder.forEach(d => {
      const daySlots = activeFacultyClasses.filter(c => c.day === d);
      const stat = computeDateGroupWorkload(daySlots);
      perDayStats[d] = stat;
      weeklySpanWithBufferMinutes += stat.totalSpanWithBufferMinutes;
      weeklyNetMinutes += stat.netMinutes;
      weeklyBufferMinutes += stat.bufferMinutes;
    });

    const monthActiveClasses = allActiveFacultyClasses.filter(c => {
      if (selectedMonthFilter === 'all') return true;
      if (c.dateISO && c.dateISO.startsWith(selectedMonthFilter)) return true;
      return false;
    });

    const monthAllClasses = allFacultyClasses.filter(c => {
      if (selectedMonthFilter === 'all') return true;
      if (c.dateISO && c.dateISO.startsWith(selectedMonthFilter)) return true;
      return false;
    });
    const monthlyCancelledClasses = monthAllClasses.filter(c => c.isCancelled).length;

    const monthWorkload = computeDateGroupWorkload(monthActiveClasses);
    const monthlyTotalAllotted = monthWorkload.lectureSlots + monthWorkload.doubtSlots + monthlyCancelledClasses;

    return {
      totalAssignedLectures,
      totalDoubtSessions,
      totalActiveWeeklySessions: activeFacultyClasses.length,
      perDayStats,
      weeklySpanWithBufferMinutes,
      weeklyNetMinutes,
      weeklyBufferMinutes,
      monthlyTotalSessions: monthWorkload.totalSlots,
      monthlyLectures: monthWorkload.lectureSlots,
      monthlyDoubts: monthWorkload.doubtSlots,
      monthlyCancelled: monthlyCancelledClasses,
      monthlyTotalAllotted,
      monthlySpanWithBufferMinutes: monthWorkload.totalSpanWithBufferMinutes,
      monthlyNetMinutes: monthWorkload.netMinutes,
      monthlyBufferMinutes: monthWorkload.bufferMinutes
    };
  }, [activeFacultyClasses, allActiveFacultyClasses, allFacultyClasses, selectedMonthFilter]);

  const currentDayStat = workloadAnalytics.perDayStats[selectedAnalyticsDay] || {
    totalSlots: 0,
    lectureSlots: 0,
    doubtSlots: 0,
    netMinutes: 0,
    bufferMinutes: 0,
    totalSpanWithBufferMinutes: 0,
    windowLabel: 'No sessions'
  };

  const handleFacultyChange = (fId: string) => {
    setNewFacultyId(fId);
    const fac = uniqueFacultyList.find(f => f.id === fId);
    if (fac) {
      setNewSubject(fac.subject as ClassSession['subject']);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !onAddClassSession) return;
    const fac = uniqueFacultyList.find(f => f.id === newFacultyId);
    await onAddClassSession({
      day: newDay,
      dateStr: newDateISO,
      dateISO: newDateISO,
      startTime: newStartTime,
      endTime: newEndTime,
      slotName: newClassType === 'doubt' ? 'DOUBT' : 'S1',
      subject: newSubject,
      facultyId: newFacultyId,
      facultyName: fac?.name || 'Educator',
      batchName: newBatchName,
      roomNo: newBatchName,
      classType: newClassType,
      notesStatus: 'pending',
      taskComplete: false
    });
    setShowAddClassModal(false);
  };

  const handleOpenAddFacultyModal = () => {
    if (!isAdmin) return;
    setEditingFaculty(null);
    setFacName('');
    setFacSubject('Physics');
    setFacInitials('');
    setFacEmail('');
    setFacPhone('');
    setFacColor('#0072BC');
    setShowFacultyModal(true);
  };

  const handleOpenEditFacultyModal = (fac: Faculty) => {
    if (!isAdmin) return;
    setEditingFaculty(fac);
    setFacName(fac.name);
    setFacSubject(fac.subject);
    setFacInitials(fac.initials);
    setFacEmail(fac.email || '');
    setFacPhone(fac.phone || '');
    setFacColor(fac.color || '#0072BC');
    setShowFacultyModal(true);
  };

  const handleSaveFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const initials =
      facInitials.trim() ||
      facName
        .trim()
        .split(' ')
        .map(p => p[0])
        .join('')
        .slice(0, 3)
        .toUpperCase();

    if (editingFaculty) {
      if (onUpdateFaculty) {
        await onUpdateFaculty(editingFaculty.id, {
          name: facName.trim(),
          subject: facSubject,
          initials,
          email: facEmail.trim(),
          phone: facPhone.trim(),
          color: facColor
        });
      }
    } else if (onAddFaculty) {
      const newId = `fac-${Date.now().toString().slice(-4)}`;
      await onAddFaculty({
        id: newId,
        name: facName.trim(),
        subject: facSubject,
        initials,
        color: facColor,
        borderColor: 'border-sky-500',
        badgeBg: 'bg-sky-500/15 text-sky-600',
        classesThisWeek: 0,
        email: facEmail.trim(),
        phone: facPhone.trim()
      });
      setSelectedFacultyId(newId);
    }
    setShowFacultyModal(false);
  };

  const handleDeleteFaculty = async () => {
    if (!isAdmin || !selectedFaculty || !onDeleteFaculty) return;
    await onDeleteFaculty(selectedFaculty.id);
    setShowDeleteFacultyConfirm(false);
    const remaining = uniqueFacultyList.filter(f => f.id !== selectedFaculty.id);
    if (remaining.length > 0) {
      setSelectedFacultyId(remaining[0].id);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-grotesk font-extrabold text-xl text-slate-900 dark:text-white tracking-tight">
            {isAdmin ? 'Faculty Workload & Roster Analytics' : 'My Teaching Workload & Schedule'}
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-xs mt-1">
            Daily, Weekly & Monthly workload metrics (including slot buffer & gap time), lectures vs doubts, and batch resources
          </p>
        </div>

        {/* Admin-only Action Buttons */}
        {isAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleOpenAddFacultyModal}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white font-manrope font-bold text-xs uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={15} className="text-[#0072BC] dark:text-sky-400" />
              <span>Add Educator</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (selectedFaculty) {
                  setNewFacultyId(selectedFaculty.id);
                  setNewSubject(selectedFaculty.subject);
                }
                setShowAddClassModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-extrabold text-xs uppercase tracking-wider transition shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <Calendar size={15} />
              <span>Add Class / Doubt</span>
            </button>
          </div>
        )}
      </div>

      {/* Admin-only Faculty Selector Grid */}
      {isAdmin && uniqueFacultyList.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {uniqueFacultyList.map(fac => {
            const isSelected = selectedFaculty?.id === fac.id;
            const facActiveClasses = classes.filter(
              c => !c.isCancelled && !c.isHoliday && doesClassBelongToFaculty(c, fac, uniqueFacultyList)
            );
            const facLectures = facActiveClasses.filter(c => !isDoubtSession(c)).length;
            const facDoubts = facActiveClasses.filter(c => isDoubtSession(c)).length;

            return (
              <GlassCard
                key={fac.id}
                onClick={() => setSelectedFacultyId(fac.id)}
                className={`p-3.5 transition cursor-pointer ${
                  isSelected
                    ? 'border-[#0072BC] dark:border-sky-500 ring-1 ring-[#0072BC]/40 bg-sky-50/70 dark:bg-sky-500/10'
                    : ''
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-manrope font-extrabold text-xs text-white flex-shrink-0"
                    style={{ backgroundColor: fac.color || '#0072BC' }}
                  >
                    {fac.initials}
                  </div>
                  <div className="overflow-hidden flex-1 min-w-0">
                    <h4 className="font-grotesk font-bold text-xs text-slate-900 dark:text-white truncate">
                      {fac.name}
                    </h4>
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap tabular-nums">
                      <span className="inline-block px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[9px]">
                        {fac.subject}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                        {facLectures}L{facDoubts > 0 ? `+${facDoubts}D` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* Selected Faculty Details, Workload Analytics & Chronological Diary */}
      {selectedFaculty && (
        <div className="space-y-5">
          {/* Educator Summary Header + Week Selector */}
          <GlassCard className="p-5 sm:p-6" hover={false}>
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center font-manrope font-extrabold text-lg text-white flex-shrink-0"
                  style={{ backgroundColor: selectedFaculty.color || '#0072BC' }}
                >
                  {selectedFaculty.initials}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-grotesk font-extrabold text-lg sm:text-xl text-slate-900 dark:text-white">
                      {selectedFaculty.name}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-[#0072BC] dark:text-sky-300 font-manrope font-bold text-[10px] uppercase">
                      {selectedFaculty.subject}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 mt-1 flex-wrap">
                    {selectedFaculty.email && (
                      <span className="flex items-center gap-1.5">
                        <Mail size={13} className="text-slate-400" />
                        <span>{selectedFaculty.email}</span>
                      </span>
                    )}
                    {selectedFaculty.phone && (
                      <span className="flex items-center gap-1.5">
                        <Phone size={13} className="text-slate-400" />
                        <span>{selectedFaculty.phone}</span>
                      </span>
                    )}
                    {!isAdmin && (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        Read-only faculty schedule view
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <MonthWeekSelector
                  selectedMonth={selectedWeekMonth}
                  selectedWeekId={selectedWeekFilter}
                  availableMonths={availableMonthsProp}
                  includeAllOption
                  onMonthChange={(ym, defaultWeekId) => {
                    setSelectedWeekMonth(ym);
                    setSelectedWeekFilter(defaultWeekId);
                    if (isCurrentAcademicWeek(defaultWeekId)) {
                      const today = getCurrentDayOfWeek();
                      setSelectedAnalyticsDay(today);
                      setFacultyDayFilter(today);
                    } else {
                      setSelectedAnalyticsDay('Monday');
                      setFacultyDayFilter('Monday');
                    }
                  }}
                  onWeekChange={newW => {
                    setSelectedWeekFilter(newW);
                    if (isCurrentAcademicWeek(newW)) {
                      const today = getCurrentDayOfWeek();
                      setSelectedAnalyticsDay(today);
                      setFacultyDayFilter(today);
                    } else {
                      setSelectedAnalyticsDay('Monday');
                      setFacultyDayFilter('Monday');
                    }
                  }}
                />

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOpenEditFacultyModal(selectedFaculty)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-manrope font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Edit size={13} className="text-[#0072BC] dark:text-sky-400" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowDeleteFacultyConfirm(true)}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 font-manrope font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </GlassCard>

          {/* Delete Faculty Confirmation Alert (Admin only) */}
          {isAdmin && showDeleteFacultyConfirm && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/40 space-y-2">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-grotesk font-bold text-sm">
                <AlertTriangle size={18} />
                <span>Confirm Educator Removal ({selectedFaculty.name})</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Removing this educator will not delete existing scheduled classes in the database.
              </p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteFacultyConfirm(false)}
                  className="px-4 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteFaculty}
                  className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase transition cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          )}

          {/* WORKLOAD ANALYTICS BENTO GRID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Tile 1: Daily Workload */}
            <GlassCard className="p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-manrope font-bold text-[10px] text-[#0072BC] dark:text-sky-400 uppercase tracking-wider">
                  Daily Workload ({selectedAnalyticsDay.slice(0, 3)})
                </span>
                <select
                  value={selectedAnalyticsDay}
                  onChange={e => {
                    const d = e.target.value as ClassSession['day'];
                    setSelectedAnalyticsDay(d);
                    setFacultyDayFilter(d);
                  }}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5 text-[10px] font-bold text-slate-800 dark:text-white cursor-pointer"
                >
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="font-grotesk font-extrabold text-2xl text-slate-900 dark:text-white tabular-nums">
                {formatMinutesToHrsMins(currentDayStat.totalSpanWithBufferMinutes)}
              </div>
              <div className="text-[11px] text-slate-700 dark:text-slate-300 mt-1">
                <span className="font-bold text-[#0072BC] dark:text-sky-300">
                  {currentDayStat.lectureSlots} Lecture(s)
                </span>
                {currentDayStat.doubtSlots > 0 && (
                  <span className="text-purple-700 dark:text-purple-300 font-bold ml-1">
                    + {currentDayStat.doubtSlots} Doubt(s)
                  </span>
                )}
                <span className="mx-1">·</span>
                <span>{currentDayStat.windowLabel}</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 tabular-nums">
                Net: {formatMinutesToHrsMins(currentDayStat.netMinutes)} + Gap: {formatMinutesToHrsMins(currentDayStat.bufferMinutes)}
              </div>
            </GlassCard>

            {/* Tile 2: Weekly Lectures & Doubts */}
            <GlassCard className="p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-manrope font-bold text-[10px] text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                  Weekly Lectures & Doubts
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 my-1">
                <div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25">
                  <span className="text-[10px] font-manrope font-extrabold text-[#0072BC] dark:text-sky-400 uppercase block tracking-wider">
                    Lectures
                  </span>
                  <div className="font-grotesk font-extrabold text-2xl text-slate-900 dark:text-sky-300 tabular-nums">
                    {workloadAnalytics.totalAssignedLectures}
                  </div>
                </div>

                <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/25">
                  <span className="text-[10px] font-manrope font-extrabold text-purple-700 dark:text-purple-400 uppercase block tracking-wider">
                    Doubts
                  </span>
                  <div className="font-grotesk font-extrabold text-2xl text-slate-900 dark:text-purple-300 tabular-nums">
                    {workloadAnalytics.totalDoubtSessions}
                  </div>
                </div>
              </div>

              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-1 tabular-nums">
                Span: {formatMinutesToHrsMins(workloadAnalytics.weeklySpanWithBufferMinutes)} (Net {formatMinutesToHrsMins(workloadAnalytics.weeklyNetMinutes)})
              </div>
            </GlassCard>

            {/* Tile 3: Actual Monthly Workload */}
            <GlassCard className="p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-manrope font-bold text-[10px] text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                  Monthly Workload
                </span>
                <select
                  value={selectedMonthFilter}
                  onChange={e => setSelectedMonthFilter(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5 text-[10px] font-bold text-slate-800 dark:text-white cursor-pointer"
                >
                  {availableMonths.map(m => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                  <option value="all">All Scheduled</option>
                </select>
              </div>
              <div className="font-grotesk font-extrabold text-2xl text-slate-900 dark:text-white tabular-nums">
                {formatMinutesToHrsMins(workloadAnalytics.monthlySpanWithBufferMinutes)}
              </div>
              <div className="text-[11px] text-slate-700 dark:text-slate-300 mt-1">
                <span className="font-bold text-amber-700 dark:text-amber-300">
                  {workloadAnalytics.monthlyLectures} Lecture(s)
                </span>
                {workloadAnalytics.monthlyDoubts > 0 && (
                  <span className="text-purple-700 dark:text-purple-300 font-bold ml-1">
                    + {workloadAnalytics.monthlyDoubts} Doubt(s)
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 tabular-nums">
                Net: {formatMinutesToHrsMins(workloadAnalytics.monthlyNetMinutes)} + Gap: {formatMinutesToHrsMins(workloadAnalytics.monthlyBufferMinutes)}
              </div>
            </GlassCard>

            {/* Tile 4: Breakdown */}
            <GlassCard className="p-4">
              <div className="flex flex-col h-full justify-between">
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span className="font-manrope font-bold text-[10px] text-purple-700 dark:text-purple-300 uppercase tracking-wider">
                      Classes vs Doubts
                    </span>
                    <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      {(['daily', 'weekly', 'monthly'] as const).map(mode => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setBreakdownMode(mode)}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase transition cursor-pointer ${
                            breakdownMode === mode
                              ? 'bg-[#0072BC] text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {mode === 'daily' ? 'Day' : mode === 'weekly' ? 'Wk' : 'Mo'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    if (breakdownMode === 'monthly') {
                      const lectures = workloadAnalytics.monthlyLectures;
                      const doubts = workloadAnalytics.monthlyDoubts;
                      const cancelled = workloadAnalytics.monthlyCancelled;
                      const totalAllotted = workloadAnalytics.monthlyTotalAllotted;
                      const lecPct = totalAllotted > 0 ? Math.round((lectures / totalAllotted) * 100) : 0;
                      const doubtPct = totalAllotted > 0 ? Math.round((doubts / totalAllotted) * 100) : 0;
                      const cancelPct = totalAllotted > 0 ? Math.max(0, 100 - lecPct - doubtPct) : 0;

                      return (
                        <>
                          <div className="grid grid-cols-3 gap-1 text-center mt-1 tabular-nums">
                            <div className="bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 rounded-lg py-1 px-1">
                              <div className="font-grotesk font-bold text-base text-[#0072BC] dark:text-sky-400">{lectures}</div>
                              <div className="text-[9px] text-slate-600 dark:text-slate-300">Classes</div>
                            </div>
                            <div className="bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/20 rounded-lg py-1 px-1">
                              <div className="font-grotesk font-bold text-base text-purple-700 dark:text-purple-400">{doubts}</div>
                              <div className="text-[9px] text-slate-600 dark:text-slate-300">Doubts</div>
                            </div>
                            <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-lg py-1 px-1">
                              <div className="font-grotesk font-bold text-base text-rose-600 dark:text-rose-400">{cancelled}</div>
                              <div className="text-[9px] text-slate-600 dark:text-slate-300">Cancelled</div>
                            </div>
                          </div>

                          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex mt-2">
                            <div style={{ width: `${lecPct}%` }} className="bg-[#0072BC]" />
                            <div style={{ width: `${doubtPct}%` }} className="bg-purple-500" />
                            <div style={{ width: `${cancelPct}%` }} className="bg-rose-500" />
                          </div>

                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5 flex justify-between tabular-nums">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              Allotted: {totalAllotted}
                            </span>
                            <span className="text-rose-600 dark:text-rose-300">
                              {cancelled} Cancelled
                            </span>
                          </div>
                        </>
                      );
                    }

                    const isDaily = breakdownMode === 'daily';
                    const label = isDaily ? `Daily (${selectedAnalyticsDay.slice(0, 3)})` : 'Weekly';
                    const lectures = isDaily ? currentDayStat.lectureSlots : workloadAnalytics.totalAssignedLectures;
                    const doubts = isDaily ? currentDayStat.doubtSlots : workloadAnalytics.totalDoubtSessions;
                    const total = isDaily ? currentDayStat.totalSlots : workloadAnalytics.totalActiveWeeklySessions;
                    const lecturePercent = total > 0 ? Math.round((lectures / total) * 100) : 0;

                    return (
                      <>
                        <div className="flex items-baseline justify-between mt-1 tabular-nums">
                          <div>
                            <span className="font-grotesk font-extrabold text-xl text-[#0072BC] dark:text-sky-400">{lectures}</span>
                            <span className="text-[11px] text-slate-600 dark:text-slate-300 ml-1">Classes</span>
                          </div>
                          <span className="text-slate-300 dark:text-slate-700">|</span>
                          <div>
                            <span className="font-grotesk font-extrabold text-xl text-purple-700 dark:text-purple-400">{doubts}</span>
                            <span className="text-[11px] text-slate-600 dark:text-slate-300 ml-1">Doubts</span>
                          </div>
                        </div>

                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex mt-2">
                          <div style={{ width: `${lecturePercent}%` }} className="bg-[#0072BC]" />
                          <div style={{ width: `${100 - lecturePercent}%` }} className="bg-purple-500" />
                        </div>

                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5 flex justify-between tabular-nums">
                          <span className="font-semibold text-slate-900 dark:text-white">{label}: {total}</span>
                          <span>{doubts} Doubts</span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </GlassCard>
          </div>

          {/* Assigned Batch Drive Folders Strip */}
          {facultyBatchFolders.length > 0 && (
            <GlassCard className="p-4" hover={false}>
              <div className="flex items-center gap-2 mb-3">
                <FolderKanban size={15} className="text-[#0072BC] dark:text-sky-400" />
                <span className="font-grotesk font-bold text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                  Batch Google Drive Folders ({facultyBatchFolders.length})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {facultyBatchFolders.map(folder => (
                  <div
                    key={folder.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-grotesk font-bold text-xs text-slate-900 dark:text-white truncate">
                        {folder.batchName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {folder.category}
                      </div>
                    </div>
                    {folder.driveUrl ? (
                      <a
                        href={folder.driveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0072BC] hover:bg-[#005fa3] text-white text-[11px] font-semibold flex-shrink-0 transition"
                      >
                        <ExternalLink size={12} />
                        <span>Drive</span>
                      </a>
                    ) : (
                      <span className="text-[11px] text-slate-400">No link</span>
                    )}
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {/* 7-Day Continuous Breakdown */}
          <GlassCard className="p-4" hover={false}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Clock size={15} className="text-[#0072BC] dark:text-sky-400" />
                <span className="font-grotesk font-bold text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                  7-Day Workload Breakdown (Monday – Sunday)
                </span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any day to filter sessions below
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const).map(d => {
                const st = workloadAnalytics.perDayStats[d];
                const isCurr = selectedAnalyticsDay === d && facultyDayFilter !== 'all';
                const isTodayInWeek = isCurrentAcademicWeek(selectedWeekFilter) && d === getCurrentDayOfWeek();

                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setSelectedAnalyticsDay(d);
                      setFacultyDayFilter(d);
                    }}
                    className={`text-left p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                      isCurr
                        ? 'bg-sky-50 dark:bg-sky-500/15 border-[#0072BC] dark:border-sky-400 text-slate-900 dark:text-white'
                        : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    } ${
                      isTodayInWeek ? 'ring-2 ring-emerald-500/70' : ''
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-[11px]">{d.slice(0, 3)}</span>
                      <span className="font-mono text-[10px] text-[#0072BC] dark:text-sky-400 tabular-nums">
                        {st.lectureSlots}L{st.doubtSlots > 0 ? `+${st.doubtSlots}D` : ''}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-sm text-slate-900 dark:text-white mt-1 tabular-nums">
                      {formatMinutesToHrsMins(st.totalSpanWithBufferMinutes)}
                    </div>
                    <div className="text-[9px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {st.windowLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </GlassCard>

          {/* Scheduled Sessions Diary */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h4 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Clock size={16} className="text-[#0072BC] dark:text-sky-400" />
                  <span>
                    Scheduled Sessions {facultyDayFilter === 'all' ? '(Full Week)' : `(${facultyDayFilter})`}
                  </span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {facultyDayFilter === 'all'
                    ? `All ${facultyClasses.length} sessions in selected week for ${selectedFaculty.name}`
                    : `${displayedFacultyClasses.length} session(s) on ${facultyDayFilter} for ${selectedFaculty.name}`}
                </p>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFacultyDayFilter(selectedAnalyticsDay)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    facultyDayFilter !== 'all'
                      ? 'bg-[#0072BC] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Single Day ({selectedAnalyticsDay.slice(0, 3)})
                </button>
                <button
                  type="button"
                  onClick={() => setFacultyDayFilter('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    facultyDayFilter === 'all'
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  All Week ({facultyClasses.length})
                </button>
              </div>
            </div>

            {displayedFacultyClasses.length === 0 ? (
              <GlassCard className="p-8 text-center text-slate-500 dark:text-slate-400" hover={false}>
                <Calendar size={28} className="mx-auto mb-2 opacity-60" />
                <p className="font-grotesk font-bold text-sm text-slate-700 dark:text-slate-300">
                  No scheduled classes for {selectedFaculty.name} on {facultyDayFilter === 'all' ? 'this week' : facultyDayFilter}.
                </p>
                {facultyDayFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setFacultyDayFilter('all')}
                    className="mt-3 px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 text-xs font-bold transition cursor-pointer"
                  >
                    View All Days of the Week ({facultyClasses.length} total)
                  </button>
                )}
              </GlassCard>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {displayedFacultyClasses.map(cls => {
                  const batchDrive = batchFolders.find(
                    b => b.batchName.toLowerCase() === (cls.batchName || '').toLowerCase()
                  );
                  return (
                    <GlassCard
                      key={cls.id}
                      className={`p-4 ${
                        cls.isHoliday
                          ? 'border-amber-300 dark:border-amber-500/50 bg-amber-50/60 dark:bg-amber-950/20'
                          : cls.isCancelled
                          ? 'border-rose-300 dark:border-rose-500/50 bg-rose-50/60 dark:bg-rose-950/20'
                          : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900 dark:text-white">{cls.day}</span>
                            <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                              {cls.startTime} - {cls.endTime}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {cls.classType === 'doubt' ? (
                              <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-500/25 text-purple-800 dark:text-purple-300 font-bold text-[9px] uppercase">
                                Doubt
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 font-bold text-[9px] uppercase">
                                Lecture
                              </span>
                            )}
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
                        </div>

                        <div>
                          <div className="text-xs font-manrope font-extrabold text-[#0072BC] dark:text-sky-400 uppercase tracking-wide">
                            BATCH: <span className="text-slate-900 dark:text-white">{cls.batchName}</span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                            Subject: {cls.subject} · Date: {cls.dateISO || cls.dateStr || '-'}
                          </p>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                          {batchDrive?.driveUrl ? (
                            <a
                              href={batchDrive.driveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#0072BC] dark:text-sky-400 hover:underline font-semibold"
                            >
                              <ExternalLink size={12} />
                              <span>Batch Drive</span>
                            </a>
                          ) : (
                            <span className={cls.notesUrl ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                              {cls.notesUrl ? 'Notes Attached' : 'Scheduled'}
                            </span>
                          )}

                          {isAdmin && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingClass(cls)}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 dark:bg-slate-800 dark:hover:bg-sky-500/20 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                              >
                                <Edit size={11} className="text-[#0072BC] dark:text-sky-400" />
                                <span>Edit</span>
                              </button>
                              {onDeleteClassSession && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteClassSession(cls.id)}
                                  className="p-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/20 transition cursor-pointer"
                                  title="Delete Session"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </GlassCard>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin-Only Add / Edit Faculty Modal */}
      {isAdmin && showFacultyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <GlassCard className="max-w-md w-full p-6 space-y-4" hover={false}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h4 className="font-grotesk font-bold text-base text-slate-900 dark:text-white">
                {editingFaculty ? 'Edit Educator Profile' : 'Add New Educator'}
              </h4>
              <button
                type="button"
                onClick={() => setShowFacultyModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveFaculty} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={facName}
                  onChange={e => setFacName(e.target.value)}
                  required
                  placeholder="Educator Name"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                    Subject
                  </label>
                  <select
                    value={facSubject}
                    onChange={e => setFacSubject(e.target.value as Faculty['subject'])}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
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

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                    Initials
                  </label>
                  <input
                    type="text"
                    value={facInitials}
                    onChange={e => setFacInitials(e.target.value)}
                    placeholder="Auto or Custom"
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={facEmail}
                  onChange={e => setFacEmail(e.target.value)}
                  placeholder="faculty@narayanagroup.com"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Phone / WhatsApp
                </label>
                <input
                  type="text"
                  value={facPhone}
                  onChange={e => setFacPhone(e.target.value)}
                  placeholder="+91 98XXX XXXXX"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Profile Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={facColor}
                    onChange={e => setFacColor(e.target.value)}
                    className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border border-slate-300 dark:border-slate-700"
                  />
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{facColor}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowFacultyModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-bold uppercase tracking-wider cursor-pointer"
                >
                  Save Educator
                </button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      {/* Admin-Only Add Class Modal */}
      {isAdmin && showAddClassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <GlassCard className="max-w-md w-full p-6 space-y-4" hover={false}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h4 className="font-grotesk font-bold text-base text-slate-900 dark:text-white">
                Add Class / Doubt Session
              </h4>
              <button
                type="button"
                onClick={() => setShowAddClassModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateSession} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Educator</label>
                <select
                  value={newFacultyId}
                  onChange={e => handleFacultyChange(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold cursor-pointer"
                >
                  {uniqueFacultyList.map(f => (
                    <option key={f.id} value={f.id}>{f.name} ({f.subject})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                    Batch
                  </label>
                  <select
                    value={newBatchName}
                    onChange={e => setNewBatchName(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold cursor-pointer"
                  >
                    {batchList.map(b => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                    Session Type
                  </label>
                  <select
                    value={newClassType}
                    onChange={e => setNewClassType(e.target.value as ClassSession['classType'])}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold cursor-pointer"
                  >
                    <option value="class">Regular Class</option>
                    <option value="doubt">Doubt Session</option>
                    <option value="workshop">Workshop</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Day</label>
                  <select
                    value={newDay}
                    onChange={e => setNewDay(e.target.value as ClassSession['day'])}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
                  >
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Date (IST)</label>
                  <input
                    type="date"
                    value={newDateISO}
                    onChange={e => {
                      const val = e.target.value;
                      setNewDateISO(val);
                      if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                        setNewDay(getISTDayNameForDate(val));
                      }
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">Start Time</label>
                  <input
                    type="text"
                    value={newStartTime}
                    onChange={e => setNewStartTime(e.target.value)}
                    placeholder="05:00 PM"
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">End Time</label>
                  <input
                    type="text"
                    value={newEndTime}
                    onChange={e => setNewEndTime(e.target.value)}
                    placeholder="05:55 PM"
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddClassModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-bold uppercase tracking-wider cursor-pointer"
                >
                  Save Session
                </button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      {/* Admin-Only Edit Class Modal */}
      {isAdmin && editingClass && (
        <EditClassModal
          cls={editingClass}
          facultyList={uniqueFacultyList}
          availableBatches={batchList}
          isOpen={Boolean(editingClass)}
          onClose={() => setEditingClass(null)}
          onSave={updated => {
            if (onUpdateClassStatus) onUpdateClassStatus(updated.id, updated);
          }}
          onDelete={classId => {
            if (onDeleteClassSession) onDeleteClassSession(classId);
          }}
        />
      )}
    </div>
  );
};
export default FacultyView;
