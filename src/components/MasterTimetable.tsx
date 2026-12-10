import React, { useMemo, useState } from 'react';
import { Search, Edit, Trash2, Video } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { ClassSession, Faculty, UserProfile } from '../types';
import {
  filterClassesByWeek,
  sortClassesChronologically,
  getCurrentISTWeekAndMonth,
  getSafeMeetingUrl,
  MonthOption,
} from '../utils/weekUtils';
import { MonthWeekSelector } from './MonthWeekSelector';
import { EditClassModal } from './EditClassModal';

interface MasterTimetableProps {
  classes: ClassSession[];
  currentUser: UserProfile;
  facultyList?: Faculty[];
  availableMonths?: MonthOption[];
  onUpdateClassStatus?: (classId: string, updates: Partial<ClassSession>) => void;
  onDeleteClassSession?: (classId: string) => void;
}

export const MasterTimetable: React.FC<MasterTimetableProps> = ({
  classes,
  currentUser,
  facultyList = [],
  availableMonths,
  onUpdateClassStatus,
  onDeleteClassSession,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const initialIST = useMemo(() => getCurrentISTWeekAndMonth(), []);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [selectedDay, setSelectedDay] = useState<string>('All');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => initialIST.owningMonth);
  const [selectedWeek, setSelectedWeek] = useState<string>(() => initialIST.week.id);
  const [editingClass, setEditingClass] = useState<ClassSession | null>(null);

  const weekClasses = useMemo(
    () => filterClassesByWeek(classes, selectedWeek),
    [classes, selectedWeek]
  );

  const filtered = useMemo(
    () =>
      sortClassesChronologically(
        weekClasses.filter(c => {
          const matchesSearch =
            c.batchName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            c.facultyName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            c.subject.toLowerCase().includes(searchTerm.toLowerCase());

          const matchesSubject = selectedSubject === 'All' || c.subject === selectedSubject;
          const matchesDay = selectedDay === 'All' || c.day === selectedDay;

          return matchesSearch && matchesSubject && matchesDay;
        })
      ),
    [weekClasses, searchTerm, selectedSubject, selectedDay]
  );

  const handleSaveClass = (updated: ClassSession) => {
    if (isAdmin && onUpdateClassStatus) {
      onUpdateClassStatus(updated.id, updated);
    }
  };

  const handleDeleteClass = (classId: string) => {
    if (isAdmin && onDeleteClassSession) {
      onDeleteClassSession(classId);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron font-extrabold text-xl text-slate-900 dark:text-white tracking-wide">
            MASTER TIMETABLE DIRECTORY
          </h2>
          <p className="font-inter text-slate-600 dark:text-slate-400 text-xs mt-0.5">
            {isAdmin
              ? 'Complete institute schedule roster across all batches, educators & subjects'
              : `Read-only schedule directory for ${currentUser.name}`}
          </p>
        </div>
      </div>

      {/* Search & Filter Header Bar */}
      <GlassCard className="p-4" hover={false}>
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
          <div className="relative w-full xl:w-72">
            <Search size={16} className="absolute left-3.5 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search batch, educator, subject..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-inter text-xs focus:outline-none focus:border-[#0072BC]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <MonthWeekSelector
              selectedMonth={selectedMonth}
              selectedWeekId={selectedWeek}
              availableMonths={availableMonths}
              includeAllOption
              onMonthChange={(ym, defaultWeekId) => {
                setSelectedMonth(ym);
                setSelectedWeek(defaultWeekId);
              }}
              onWeekChange={setSelectedWeek}
            />

            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-grotesk font-bold text-slate-800 dark:text-white focus:outline-none cursor-pointer"
            >
              <option value="All">All Subjects</option>
              <option value="Astronomy">Astronomy</option>
              <option value="Maths">Maths</option>
              <option value="Botany">Botany</option>
              <option value="Zoology">Zoology</option>
              <option value="Chemistry">Chemistry</option>
              <option value="Physics">Physics</option>
              <option value="Biology">Biology</option>
            </select>

            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-grotesk font-bold text-slate-800 dark:text-white focus:outline-none cursor-pointer"
            >
              <option value="All">All Days</option>
              <option value="Monday">Monday</option>
              <option value="Tuesday">Tuesday</option>
              <option value="Wednesday">Wednesday</option>
              <option value="Thursday">Thursday</option>
              <option value="Friday">Friday</option>
              <option value="Saturday">Saturday</option>
              <option value="Sunday">Sunday</option>
            </select>
          </div>
        </div>
      </GlassCard>

      {/* Mobile Card View (<768px) */}
      <div className="md:hidden space-y-3">
        {filtered.length === 0 ? (
          <GlassCard className="p-8 text-center text-slate-500 dark:text-slate-400 font-grotesk text-sm" hover={false}>
            No matching master timetable records found.
          </GlassCard>
        ) : (
          filtered.map(cls => {
            const meetUrl = getSafeMeetingUrl(cls);
            return (
              <GlassCard key={cls.id} className="p-4 space-y-2.5" hover={false}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-grotesk font-extrabold text-[#005792] dark:text-sky-300 text-sm">
                    {cls.batchName}
                  </span>
                  {cls.isHoliday ? (
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-[10px] uppercase">
                      Holiday
                    </span>
                  ) : cls.isCancelled ? (
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold text-[10px] uppercase">
                      Cancelled
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] uppercase">
                      Active
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900 dark:text-white">{cls.subject}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    {cls.day} · {cls.startTime} - {cls.endTime}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>{cls.facultyName}</span>
                  <span className="font-mono tabular-nums">{cls.dateISO || cls.dateStr || '-'}</span>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  {meetUrl ? (
                    <a
                      href={meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] flex-1 px-3 py-2 rounded-xl bg-[#0072BC] text-white font-grotesk font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Video size={14} />
                      <span>Join Meeting</span>
                    </a>
                  ) : (
                    <span className="min-h-[44px] flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-grotesk font-semibold text-xs flex items-center justify-center gap-1.5">
                      <Video size={14} />
                      <span>No Link</span>
                    </span>
                  )}

                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingClass(cls)}
                        className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-1 cursor-pointer"
                        title="Edit Class Details"
                      >
                        <Edit size={15} className="text-[#0072BC] dark:text-sky-400" />
                      </button>
                      {onDeleteClassSession && (
                        <button
                          type="button"
                          onClick={() => handleDeleteClass(cls.id)}
                          className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center cursor-pointer"
                          title="Delete Class"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </GlassCard>
            );
          })
        )}
      </div>

      {/* Desktop Directory Table View (>=768px) */}
      <GlassCard className="hidden md:block p-0 overflow-hidden" hover={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-manrope font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                <th className="py-3.5 px-4">Day & Time</th>
                <th className="py-3.5 px-4">Batch Name</th>
                <th className="py-3.5 px-4">Subject</th>
                <th className="py-3.5 px-4">Educator</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 font-inter text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-500 font-grotesk">
                    No matching master timetable records found.
                  </td>
                </tr>
              ) : (
                filtered.map((cls) => (
                  <tr key={cls.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-bold text-slate-900 dark:text-white">{cls.day}</div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {cls.startTime} - {cls.endTime}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-grotesk font-extrabold text-[#005792] dark:text-sky-300 text-sm">
                        {cls.batchName}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {cls.subject}
                    </td>

                    <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap font-medium">
                      {cls.facultyName}
                    </td>

                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap font-mono text-[11px] tabular-nums">
                      {cls.dateISO || cls.dateStr || '-'}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {cls.isHoliday ? (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-[9px] uppercase">
                          Holiday
                        </span>
                      ) : cls.isCancelled ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold text-[9px] uppercase">
                          Cancelled
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[9px] uppercase">
                          Active
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        {(() => {
                          const meetUrl = getSafeMeetingUrl(cls);
                          if (!meetUrl) {
                            return (
                              <span
                                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-grotesk font-semibold text-[11px] flex items-center gap-1 cursor-not-allowed select-none"
                                title="No link allotted yet"
                              >
                                <Video size={12} />
                                <span>No Link</span>
                              </span>
                            );
                          }
                          return (
                            <a
                              href={meetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-[#0072BC]/15 hover:bg-[#0072BC]/25 text-[#005792] dark:text-sky-300 font-grotesk font-bold text-[11px] flex items-center gap-1 transition"
                              title="Launch Meeting in New Window"
                            >
                              <Video size={12} />
                              <span>Join</span>
                            </a>
                          );
                        })()}

                        {isAdmin && (
                          <>
                            <button
                              onClick={() => setEditingClass(cls)}
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-500/20 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                              title="Edit Class Details"
                            >
                              <Edit size={13} className="text-[#0072BC] dark:text-sky-400" />
                            </button>

                            {onDeleteClassSession && (
                              <button
                                onClick={() => handleDeleteClass(cls.id)}
                                className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-500 hover:text-rose-500 transition cursor-pointer"
                                title="Delete Class"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {isAdmin && editingClass && (
        <EditClassModal
          cls={editingClass}
          facultyList={facultyList}
          isOpen={Boolean(editingClass)}
          onClose={() => setEditingClass(null)}
          onSave={handleSaveClass}
          onDelete={handleDeleteClass}
        />
      )}
    </div>
  );
};
