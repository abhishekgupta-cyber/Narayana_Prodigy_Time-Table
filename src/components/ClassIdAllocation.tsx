import React, { useState, useMemo } from 'react';
import {
  KeyRound,
  Copy,
  ExternalLink,
  QrCode,
  Check,
  Search,
  X,
  Edit,
  Plus,
  Trash2,
  Link as LinkIcon,
  Clock,
  Layers,
  CheckCircle2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { GlassCard } from './GlassCard';
import { BatchFolder, ClassSession, UserProfile } from '../types';
import { MonthWeekSelector } from './MonthWeekSelector';
import {
  filterClassesByWeek,
  getCurrentDayOfWeek,
  getCurrentISTWeekAndMonth,
  getISTTodayISO,
  getSafeMeetingUrl,
  MonthOption,
  parseTimeToMinutes,
} from '../utils/weekUtils';

export interface ZoomBatchInfo {
  id: string;
  batchName: string;
  category: string;
  meetingId: string;
  password: string;
  directUrl?: string;
  driveUrl?: string;
}

interface ClassIdAllocationProps {
  currentUser: UserProfile;
  classes?: ClassSession[];
  availableBatches?: string[];
  batchFolders?: BatchFolder[];
  availableMonths?: MonthOption[];
  onUpdateClassSession?: (classId: string, updates: Partial<ClassSession>) => void | Promise<void>;
  onSaveBatchFolder?: (batch: Partial<BatchFolder>) => void | Promise<void>;
  onDeleteBatchFolder?: (batchId: string) => void | Promise<void>;
}

function getCurrentISTMinutes(): number {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}

export const ClassIdAllocation: React.FC<ClassIdAllocationProps> = ({
  currentUser,
  classes = [],
  availableBatches = [],
  batchFolders = [],
  availableMonths,
  onUpdateClassSession,
  onSaveBatchFolder,
  onDeleteBatchFolder,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const initialIST = useMemo(() => getCurrentISTWeekAndMonth(), []);
  const todayISO = getISTTodayISO();
  const todayDayName = getCurrentDayOfWeek();

  const [selectedMonth, setSelectedMonth] = useState<string>(() => initialIST.owningMonth);
  const [selectedWeek, setSelectedWeek] = useState<string>(() => initialIST.week.id);
  const [activeDayFilter, setActiveDayFilter] = useState<string>(todayDayName);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [qrModalData, setQrModalData] = useState<{
    title: string;
    batchName: string;
    timing?: string;
    subject?: string;
    educator?: string;
    url: string;
  } | null>(null);

  // Admin modal state
  const [editingBatch, setEditingBatch] = useState<ZoomBatchInfo | null>(null);
  const [isAddMode, setIsAddMode] = useState<boolean>(false);
  const [formBatchName, setFormBatchName] = useState<string>('');
  const [formCategory, setFormCategory] = useState<string>('FOUNDATION');
  const [formDirectUrl, setFormDirectUrl] = useState<string>('');
  const [formMeetingId, setFormMeetingId] = useState<string>('');
  const [formPassword, setFormPassword] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string>('');

  // Inline Link Paste input states (Admin only)
  const [inlineLinks, setInlineLinks] = useState<Record<string, string>>({});
  const [savedInlineId, setSavedInlineId] = useState<string | null>(null);

  const batches = useMemo<ZoomBatchInfo[]>(() => {
    const map = new Map<string, ZoomBatchInfo>();
    for (const bf of batchFolders) {
      const key = bf.batchName.trim().toUpperCase();
      if (!key) continue;
      map.set(key, {
        id: bf.id,
        batchName: bf.batchName.trim(),
        category: bf.category || 'BATCH',
        meetingId: '',
        password: '',
        driveUrl: bf.driveUrl || '',
      });
    }

    const extraNames = [
      ...availableBatches,
      ...classes.map(c => c.batchName),
    ].filter(Boolean);

    for (const rawName of extraNames) {
      const clean = rawName.trim();
      const key = clean.toUpperCase();
      if (!key || map.has(key)) continue;
      map.set(key, {
        id: `batch-${key}`,
        batchName: clean,
        category: 'ACADEMIC',
        meetingId: '',
        password: '',
      });
    }

    // Populate first known meetingId / directLink from classes for display
    for (const cls of classes) {
      const key = (cls.batchName || '').trim().toUpperCase();
      const existing = map.get(key);
      if (!existing) continue;
      if (!existing.directUrl && cls.directLink) existing.directUrl = cls.directLink;
      if (!existing.meetingId && cls.zoomMeetingId) existing.meetingId = cls.zoomMeetingId;
      if (isAdmin && !existing.password && cls.zoomPassword) existing.password = cls.zoomPassword;
    }

    return Array.from(map.values()).sort((a, b) => a.batchName.localeCompare(b.batchName));
  }, [batchFolders, availableBatches, classes, isAdmin]);

  const currentMinutes = getCurrentISTMinutes();

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSaveInlineLink = async (cls: ClassSession) => {
    if (!isAdmin || !onUpdateClassSession) return;
    const raw = (inlineLinks[cls.id] !== undefined ? inlineLinks[cls.id] : cls.directLink || '').trim();
    const normalized = raw
      ? raw.startsWith('http://') || raw.startsWith('https://')
        ? raw
        : `https://${raw}`
      : undefined;

    await onUpdateClassSession(cls.id, { directLink: normalized });
    setSavedInlineId(cls.id);
    setTimeout(() => setSavedInlineId(null), 2500);
  };

  const handleOpenEditBatch = (batch: ZoomBatchInfo) => {
    if (!isAdmin) return;
    setEditingBatch(batch);
    setIsAddMode(false);
    setFormBatchName(batch.batchName);
    setFormCategory(batch.category);
    setFormDirectUrl(batch.driveUrl || batch.directUrl || '');
    setFormMeetingId(batch.meetingId || '');
    setFormPassword(batch.password || '');
    setFormError('');
  };

  const handleOpenAdd = () => {
    if (!isAdmin) return;
    setEditingBatch(null);
    setIsAddMode(true);
    setFormBatchName('');
    setFormCategory('FOUNDATION');
    setFormDirectUrl('');
    setFormMeetingId('');
    setFormPassword('');
    setFormError('');
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!formBatchName.trim()) {
      setFormError('Please enter a Batch Name.');
      return;
    }

    const normalizedUrl = formDirectUrl.trim()
      ? formDirectUrl.trim().startsWith('http')
        ? formDirectUrl.trim()
        : `https://${formDirectUrl.trim()}`
      : '';

    if (onSaveBatchFolder) {
      await onSaveBatchFolder({
        id: editingBatch?.id?.startsWith('batch-') ? undefined : editingBatch?.id,
        batchName: formBatchName.trim(),
        category: formCategory.trim().toUpperCase() || 'ACADEMIC',
        description: `${formBatchName.trim()} Drive & class links`,
        driveUrl: normalizedUrl,
        iconType: 'foundation',
        iconColor: '#0072BC',
        chipColor: 'sky',
        resourceTypes: ['Notes', 'DPPs'],
      });
    }

    setSaveSuccessMsg(`Saved batch link details for "${formBatchName.trim()}".`);
    setEditingBatch(null);
    setIsAddMode(false);
    setTimeout(() => setSaveSuccessMsg(''), 4000);
  };

  const handleDeleteBatch = async (id: string) => {
    if (!isAdmin || !onDeleteBatchFolder) return;
    await onDeleteBatchFolder(id);
  };

  const batchGroups = useMemo(() => {
    const map = new Map<string, ClassSession[]>();
    const weekClasses = filterClassesByWeek(classes, selectedWeek);

    weekClasses.forEach(c => {
      const bName = c.batchName?.trim();
      if (!bName) return;
      if (activeDayFilter !== 'All Days' && c.day !== activeDayFilter) return;

      const list = map.get(bName) || [];
      list.push(c);
      map.set(bName, list);
    });

    map.forEach(list => {
      list.sort((a, b) => {
        if (a.dateISO && b.dateISO && a.dateISO !== b.dateISO) {
          return a.dateISO.localeCompare(b.dateISO);
        }
        return parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
      });
    });

    return map;
  }, [classes, selectedWeek, activeDayFilter]);

  const filteredBatches = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return batches.filter(b => {
      if (
        !q ||
        b.batchName.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        (b.meetingId || '').includes(q)
      ) {
        return true;
      }
      const classList = batchGroups.get(b.batchName) || [];
      return classList.some(
        c =>
          c.subject.toLowerCase().includes(q) ||
          c.facultyName.toLowerCase().includes(q) ||
          c.startTime.toLowerCase().includes(q)
      );
    });
  }, [batches, searchTerm, batchGroups]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-grotesk font-extrabold text-xl text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <KeyRound size={20} className="text-emerald-600 dark:text-emerald-400" />
            <span>Class IDs, Batch Details & Links</span>
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-xs mt-1">
            Batch-wise scheduled classes with exact timings, Google Drive links, and session QR codes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <MonthWeekSelector
            selectedMonth={selectedMonth}
            selectedWeekId={selectedWeek}
            availableMonths={availableMonths}
            includeAllOption
            onMonthChange={(ym, defWeek) => {
              setSelectedMonth(ym);
              setSelectedWeek(defWeek);
            }}
            onWeekChange={setSelectedWeek}
          />

          <select
            aria-label="Filter by day"
            value={activeDayFilter}
            onChange={e => setActiveDayFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'All Days'].map(d => (
              <option key={d} value={d}>
                {d}{d === todayDayName ? ' (Today)' : ''}
              </option>
            ))}
          </select>

          <div className="relative flex-1 sm:w-52">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search batch, subject..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white text-xs focus:outline-none focus:border-[#0072BC]"
            />
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="px-3.5 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-bold text-xs uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Batch</span>
            </button>
          )}
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <Check size={16} />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {filteredBatches.length === 0 ? (
        <GlassCard className="p-8 text-center" hover={false}>
          <KeyRound size={28} className="mx-auto text-slate-400 mb-2" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            No batches found for the current filter.
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredBatches.map(batch => {
            const scheduledClasses = batchGroups.get(batch.batchName) || [];
            const batchUrl = batch.directUrl || batch.driveUrl || '';

            return (
              <GlassCard key={batch.id} className="p-5 flex flex-col justify-between">
                <div className="space-y-4">
                  {/* Batch Name Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-[#0072BC] dark:text-sky-300 font-bold text-[10px] uppercase border border-sky-200 dark:border-sky-500/30">
                          {batch.category}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] tabular-nums">
                          {scheduledClasses.length} {scheduledClasses.length === 1 ? 'Class' : 'Classes'}
                        </span>
                      </div>

                      <h3 className="font-grotesk font-extrabold text-lg text-slate-900 dark:text-white mt-1.5">
                        {batch.batchName}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {batch.driveUrl && (
                        <a
                          href={batch.driveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/30 text-[#0072BC] dark:text-sky-300 font-bold text-[11px] flex items-center gap-1 transition"
                        >
                          <ExternalLink size={12} />
                          <span>Drive</span>
                        </a>
                      )}
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEditBatch(batch)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                          >
                            <Edit size={12} />
                            <span>Edit</span>
                          </button>
                          {!batch.id.startsWith('batch-') && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBatch(batch.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer"
                              title="Delete batch"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Scheduled Classes in Batch */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                      <span className="font-manrope font-bold text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                        <Layers size={13} className="text-[#0072BC] dark:text-sky-400" />
                        <span>Classes ({activeDayFilter})</span>
                      </span>
                    </div>

                    {scheduledClasses.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                        No classes scheduled on {activeDayFilter}.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {scheduledClasses.map((cls, idx) => {
                          const safeLink = getSafeMeetingUrl(cls) || batchUrl;
                          const startM = parseTimeToMinutes(cls.startTime);
                          const diffMins = startM - currentMinutes;
                          const isStartingSoon =
                            (!cls.dateISO || cls.dateISO === todayISO) &&
                            cls.day === todayDayName &&
                            diffMins >= 0 &&
                            diffMins <= 30;

                          return (
                            <div
                              key={cls.id || idx}
                              className={`p-3.5 rounded-xl border transition ${
                                isStartingSoon
                                  ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40'
                                  : 'bg-slate-50/70 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800'
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-grotesk font-bold text-xs text-slate-900 dark:text-white">
                                      {cls.subject}
                                    </span>

                                    <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 dark:bg-[#0072BC]/20 border border-sky-200 dark:border-sky-500/35 text-[#0072BC] dark:text-sky-300 font-mono font-bold text-[11px] tabular-nums">
                                      <Clock size={11} />
                                      <span>{cls.startTime} - {cls.endTime}</span>
                                    </div>

                                    {cls.dateISO && (
                                      <span className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px] tabular-nums">
                                        {cls.day.slice(0, 3)} · {cls.dateISO}
                                      </span>
                                    )}

                                    {isStartingSoon && (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-mono text-[9px] font-bold">
                                        Starts in {diffMins}m
                                      </span>
                                    )}
                                  </div>

                                  <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                                    <span>
                                      Faculty: <strong className="text-slate-900 dark:text-white">{cls.facultyName}</strong>
                                    </span>
                                    {cls.zoomMeetingId && (
                                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                        ID: {cls.zoomMeetingId}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                  {safeLink && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleCopy(safeLink, `${cls.id}-link`)}
                                        className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#0072BC] cursor-pointer"
                                        title="Copy link"
                                      >
                                        {copiedField === `${cls.id}-link` ? (
                                          <Check size={13} className="text-emerald-600" />
                                        ) : (
                                          <Copy size={13} />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setQrModalData({
                                            title: `${batch.batchName} · ${cls.subject}`,
                                            batchName: batch.batchName,
                                            timing: `${cls.startTime} - ${cls.endTime}`,
                                            subject: cls.subject,
                                            educator: cls.facultyName,
                                            url: safeLink,
                                          })
                                        }
                                        className="p-1.5 rounded-lg bg-sky-50 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 border border-sky-200 dark:border-sky-500/30 cursor-pointer"
                                        title="View QR Code"
                                      >
                                        <QrCode size={13} />
                                      </button>
                                      <a
                                        href={safeLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2.5 py-1 rounded-lg bg-[#0072BC] hover:bg-[#005fa3] text-white font-bold text-[11px] flex items-center gap-1"
                                      >
                                        <span>Open</span>
                                        <ExternalLink size={10} />
                                      </a>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Admin-only Direct Link Editor */}
                              {isAdmin && (
                                <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                    <LinkIcon size={12} className="text-[#0072BC] dark:text-sky-400 flex-shrink-0" />
                                    <input
                                      type="text"
                                      placeholder={`Paste link for ${cls.subject} (${cls.startTime})...`}
                                      value={inlineLinks[cls.id] !== undefined ? inlineLinks[cls.id] : cls.directLink || ''}
                                      onChange={e => setInlineLinks(prev => ({ ...prev, [cls.id]: e.target.value }))}
                                      onKeyDown={e => {
                                        if (e.key === 'Enter') handleSaveInlineLink(cls);
                                      }}
                                      className="flex-1 min-w-0 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-[#0072BC] rounded-lg px-2.5 py-1 text-xs font-mono text-slate-900 dark:text-white focus:outline-none"
                                    />
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => handleSaveInlineLink(cls)}
                                    className={`px-3 py-1 rounded-lg font-bold text-[11px] flex items-center gap-1 transition cursor-pointer ${
                                      savedInlineId === cls.id
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 border border-sky-200 dark:border-sky-500/35'
                                    }`}
                                  >
                                    {savedInlineId === cls.id ? (
                                      <>
                                        <CheckCircle2 size={12} />
                                        <span>Saved</span>
                                      </>
                                    ) : (
                                      <span>Save Link</span>
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* QR Code Pop-up Modal */}
      {qrModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <GlassCard className="max-w-sm w-full p-6 text-center space-y-4" hover={false}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="text-left">
                <span className="text-[10px] font-bold text-[#0072BC] dark:text-sky-400 uppercase tracking-wider block">
                  Session QR Code
                </span>
                <h4 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
                  {qrModalData.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setQrModalData(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="bg-white p-4 rounded-2xl inline-block border border-slate-200 shadow-sm">
              <QRCodeSVG value={qrModalData.url} size={180} level="M" includeMargin />
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left font-mono text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Batch:</span>
                <span className="font-bold text-[#0072BC] dark:text-sky-300">{qrModalData.batchName}</span>
              </div>
              {qrModalData.timing && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Timing:</span>
                  <span className="font-bold">{qrModalData.timing}</span>
                </div>
              )}
              <div className="truncate text-[10px] text-slate-500 pt-1 border-t border-slate-200 dark:border-slate-800">
                {qrModalData.url}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(qrModalData.url, 'modal-qr-url')}
                className="flex-1 py-2 rounded-xl bg-sky-50 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 border border-sky-200 dark:border-sky-500/30 font-bold text-xs uppercase cursor-pointer flex items-center justify-center gap-1.5"
              >
                {copiedField === 'modal-qr-url' ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedField === 'modal-qr-url' ? 'Copied' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setQrModalData(null)}
                className="flex-1 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-bold text-xs uppercase cursor-pointer"
              >
                Close
              </button>
            </div>
          </GlassCard>
        </div>
      )}

      {/* Admin-only Add/Edit Batch Modal */}
      {isAdmin && (editingBatch || isAddMode) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <GlassCard className="max-w-md w-full p-6 space-y-4" hover={false}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-grotesk font-bold text-base text-slate-900 dark:text-white">
                {isAddMode ? 'Add Batch Link' : `Edit Batch: ${editingBatch?.batchName}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingBatch(null);
                  setIsAddMode(false);
                }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveModal} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Batch Name *
                </label>
                <input
                  type="text"
                  required
                  value={formBatchName}
                  onChange={e => setFormBatchName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Track / Category
                </label>
                <input
                  type="text"
                  value={formCategory}
                  onChange={e => setFormCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold uppercase mb-1">
                  Batch Google Drive URL
                </label>
                <input
                  type="text"
                  placeholder="https://drive.google.com/..."
                  value={formDirectUrl}
                  onChange={e => setFormDirectUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingBatch(null);
                    setIsAddMode(false);
                  }}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-bold uppercase cursor-pointer"
                >
                  Save Batch
                </button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}
    </div>
  );
};
export default ClassIdAllocation;
