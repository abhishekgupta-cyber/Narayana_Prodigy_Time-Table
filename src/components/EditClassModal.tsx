import React, { useState } from 'react';
import { X, Calendar, Trash2, Save, AlertTriangle, Palmtree } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { ClassSession, Faculty } from '../types';
import {
  deduplicateFacultyList,
  formatShortDateDDMMYY,
  getISTDayNameForDate,
  getISTTodayISO,
} from '../utils/weekUtils';

interface EditClassModalProps {
  cls: ClassSession | null;
  facultyList: Faculty[];
  availableBatches?: string[];
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedClass: ClassSession) => void;
  onDelete?: (classId: string) => void;
}

export const EditClassModal: React.FC<EditClassModalProps> = ({
  cls,
  facultyList,
  availableBatches = [],
  isOpen,
  onClose,
  onSave,
  onDelete,
}) => {
  const batchList = Array.from(
    new Set([...availableBatches, cls?.batchName || ''].filter(Boolean))
  ).sort();

  const uniqueFacultyList = React.useMemo(() => deduplicateFacultyList(facultyList), [facultyList]);

  const [batchName, setBatchName] = useState(cls?.batchName || batchList[0] || '');
  const [subject, setSubject] = useState(cls?.subject || 'Physics');
  const [facultyId, setFacultyId] = useState(cls?.facultyId || uniqueFacultyList[0]?.id || '');
  const [classType, setClassType] = useState<ClassSession['classType']>(cls?.classType || 'class');
  const [day, setDay] = useState<ClassSession['day']>(cls?.day || 'Monday');
  const [dateISO, setDateISO] = useState(cls?.dateISO || getISTTodayISO());
  const [startTime, setStartTime] = useState(cls?.startTime || '05:00 PM');
  const [endTime, setEndTime] = useState(cls?.endTime || '05:55 PM');
  const [isHoliday, setIsHoliday] = useState(cls?.isHoliday || false);
  const [holidayTitle, setHolidayTitle] = useState(cls?.holidayTitle || '');
  const [isCancelled, setIsCancelled] = useState(cls?.isCancelled || false);
  const [cancellationReason, setCancellationReason] = useState(cls?.cancellationReason || '');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  React.useEffect(() => {
    if (cls && isOpen) {
      setBatchName(cls.batchName || batchList[0] || '');
      setSubject(cls.subject || 'Physics');
      setFacultyId(cls.facultyId || uniqueFacultyList[0]?.id || '');
      setClassType(cls.classType || 'class');
      setDay(cls.day || 'Monday');
      setDateISO(cls.dateISO || getISTTodayISO());
      setStartTime(cls.startTime || '05:00 PM');
      setEndTime(cls.endTime || '05:55 PM');
      setIsHoliday(cls.isHoliday || false);
      setHolidayTitle(cls.holidayTitle || '');
      setIsCancelled(cls.isCancelled || false);
      setCancellationReason(cls.cancellationReason || '');
      setShowDeleteConfirm(false);
    }
  }, [cls?.id, isOpen]);

  if (!isOpen || !cls) return null;

  const handleDateChange = (val: string) => {
    setDateISO(val);
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      setDay(getISTDayNameForDate(val));
    }
  };

  const handleFacultyChange = (fId: string) => {
    setFacultyId(fId);
    const selectedFac = uniqueFacultyList.find(f => f.id === fId);
    if (selectedFac) {
      setSubject(selectedFac.subject);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const fac = uniqueFacultyList.find(f => f.id === facultyId);
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? dateISO : cls.dateISO;

    const updated: ClassSession = {
      ...cls,
      batchName: batchName.trim(),
      roomNo: batchName.trim(),
      subject,
      facultyId,
      facultyName: fac?.name || cls.facultyName || 'Educator',
      classType,
      day,
      dateISO: cleanDate,
      dateStr: cleanDate ? formatShortDateDDMMYY(cleanDate) : cls.dateStr,
      startTime: startTime.trim(),
      endTime: endTime.trim(),
      isHoliday,
      holidayTitle: isHoliday ? holidayTitle.trim() || 'Academic Class Holiday' : undefined,
      isCancelled: isHoliday ? true : isCancelled,
      cancellationReason: isHoliday
        ? `HOLIDAY: ${holidayTitle.trim() || 'Academic Class Holiday'}`
        : isCancelled
          ? cancellationReason.trim() || 'Cancelled by Admin'
          : undefined,
    };

    onSave(updated);
    onClose();
  };

  const handleDelete = () => {
    if (onDelete) {
      onDelete(cls.id);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <GlassCard className="max-w-lg w-full p-6 space-y-4 my-8" hover={false}>
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="font-grotesk font-extrabold text-base text-slate-900 dark:text-white tracking-tight">
              Edit Class Session
            </h3>
            <p className="text-xs text-[#0072BC] dark:text-sky-400 mt-0.5">
              Batch: <span className="font-bold text-slate-900 dark:text-white">{cls.batchName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {showDeleteConfirm ? (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/40 text-center space-y-3">
            <AlertTriangle size={32} className="mx-auto text-rose-600 dark:text-rose-400" />
            <h4 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
              Delete this scheduled class?
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Permanently remove <strong className="text-slate-900 dark:text-white">{cls.batchName}</strong> ({cls.day} {cls.startTime})?
            </p>
            <div className="flex gap-2 justify-center pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
              >
                No, Keep Class
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase transition cursor-pointer"
              >
                Yes, Delete Class
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Batch
                </label>
                <select
                  value={batchName}
                  onChange={e => setBatchName(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs cursor-pointer"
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
                  value={classType}
                  onChange={e => setClassType(e.target.value as ClassSession['classType'])}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs cursor-pointer"
                >
                  <option value="class">Regular Lecture</option>
                  <option value="doubt">Doubt Session</option>
                  <option value="workshop">Olympiad Workshop</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Assigned Faculty
                </label>
                <select
                  value={facultyId}
                  onChange={e => handleFacultyChange(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold cursor-pointer"
                >
                  {uniqueFacultyList.map(f => (
                    <option key={f.id} value={f.id}>{f.name} ({f.subject})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Subject
                </label>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1 flex items-center gap-1">
                  <Calendar size={13} className="text-[#0072BC] dark:text-sky-400" />
                  <span>Date (IST)</span>
                </label>
                <input
                  type="date"
                  value={dateISO}
                  onChange={e => handleDateChange(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Day of Week
                </label>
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Start Time
                </label>
                <input
                  type="text"
                  value={startTime}
                  onChange={e => setStartTime(e.target.value)}
                  placeholder="05:00 PM"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  End Time
                </label>
                <input
                  type="text"
                  value={endTime}
                  onChange={e => setEndTime(e.target.value)}
                  placeholder="05:55 PM"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2">
                <label className="inline-flex items-center gap-2 cursor-pointer text-amber-800 dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={isHoliday}
                    onChange={e => {
                      setIsHoliday(e.target.checked);
                      if (e.target.checked) setIsCancelled(true);
                    }}
                    className="accent-amber-500 rounded cursor-pointer"
                  />
                  <Palmtree size={14} />
                  <span className="font-bold text-xs">Declare Holiday</span>
                </label>
                {isHoliday && (
                  <input
                    type="text"
                    value={holidayTitle}
                    onChange={e => setHolidayTitle(e.target.value)}
                    placeholder="Holiday Title..."
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 text-slate-900 dark:text-amber-200 text-xs"
                  />
                )}
              </div>

              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/20 space-y-2">
                <label className="inline-flex items-center gap-2 cursor-pointer text-rose-700 dark:text-rose-400">
                  <input
                    type="checkbox"
                    checked={isCancelled}
                    onChange={e => setIsCancelled(e.target.checked)}
                    className="accent-rose-500 rounded cursor-pointer"
                  />
                  <span className="font-bold text-xs">Mark Cancelled</span>
                </label>
                {isCancelled && !isHoliday && (
                  <input
                    type="text"
                    value={cancellationReason}
                    onChange={e => setCancellationReason(e.target.value)}
                    placeholder="Cancellation reason..."
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-500/30 text-slate-900 dark:text-rose-300 text-xs"
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800 gap-2">
              {onDelete && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Trash2 size={14} />
                  <span>Delete Class</span>
                </button>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-extrabold text-xs uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Save size={14} />
                  <span>Save Changes</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </GlassCard>
    </div>
  );
};
export default EditClassModal;
