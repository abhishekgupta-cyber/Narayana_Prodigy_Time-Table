import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  CheckCircle2,
  FolderKanban,
  Lightbulb,
  BellRing
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { ClassSession, UserProfile, CircularNotice } from '../types';

interface DailyBriefData {
  headline: string;
  summary: string;
  priorityActions: string[];
  urgentNotices: string[];
  resourceRequirements: string[];
  educatorTip: string;
}

interface AiDailyBriefProps {
  currentUser: UserProfile;
  activeDay: string;
  classes: ClassSession[];
  notices: CircularNotice[];
  pendingNotesCount: number;
}

const buildDeterministicBrief = (
  currentUser: UserProfile,
  activeDay: string,
  classes: ClassSession[],
  notices: CircularNotice[],
  pendingNotesCount: number
): DailyBriefData => {
  const activeClassCount = classes.filter(c => !c.isCancelled).length;
  const isFaculty = currentUser.role === 'faculty';

  return {
    headline: `Active Focus: ${activeDay} Academic Deliverables & Olympiad Prep`,
    summary: `${currentUser.name}, you have ${activeClassCount} active session(s) scheduled for ${activeDay}. All batch repositories, digital whiteboard credentials, and student attendance tracking are operational.`,
    priorityActions: [
      `Verify digital whiteboard, Zoom credentials, and lecture presentation 10 minutes prior to session.`,
      pendingNotesCount > 0
        ? `Attach lecture notes for ${pendingNotesCount} session(s) to respective Google Drive batch folders.`
        : `Review Olympiad DPP problem sets and solution keys with batch representative.`,
      `Monitor student attendance and verify Class ID records.`,
      isFaculty
        ? `Conduct 5-minute student doubt-clearing session at the end of lecture.`
        : `Oversee campus lecture hall transitions and studio readiness.`
    ],
    urgentNotices: notices.length > 0
      ? notices.slice(0, 2).map(n => `${n.title} (${n.category})`)
      : ['Ensure all session DPP solutions are uploaded to Google Drive within 2 hours of class completion.'],
    resourceRequirements: [
      'Olympiad Problem Sheets & DPPs for scheduled batches.',
      'Standard Formula Reference guides linked in Narayana Drive Hub.',
      'Class ID QR verification sheet.'
    ],
    educatorTip: 'Disciplined clarity in problem-solving inspires the highest tier of Olympiad achievement.'
  };
};

const briefMemoryCache = new Map<string, DailyBriefData>();

export const AiDailyBrief: React.FC<AiDailyBriefProps> = ({
  currentUser,
  activeDay,
  classes,
  notices,
  pendingNotesCount
}) => {
  const cacheKey = `np_brief_${currentUser.id}_${activeDay}`;

  const getInitialBrief = (): DailyBriefData => {
    const cached = briefMemoryCache.get(cacheKey);
    if (cached) return cached;
    return buildDeterministicBrief(currentUser, activeDay, classes, notices, pendingNotesCount);
  };

  const [brief, setBrief] = useState<DailyBriefData>(getInitialBrief);
  const [source, setSource] = useState<'gemini' | 'smart-fallback'>('smart-fallback');
  const [loading, setLoading] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'actions' | 'notices' | 'resources'>('actions');

  const hasFetchedForDayRef = useRef<string>('');
  const isFetchingRef = useRef<boolean>(false);

  // Background fetch that updates smoothly without tearing down the UI
  const fetchBrief = async (_forceManual = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    hasFetchedForDayRef.current = cacheKey;
    setLoading(true);

    try {
      const response = await fetch('/api/ai/daily-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          facultyName: currentUser.name,
          role: currentUser.role,
          day: activeDay,
          activeClasses: classes,
          notices: notices,
          pendingNotesCount: pendingNotesCount
        }),
      });

      if (response.ok) {
        const resData = await response.json();
        if (resData.success && resData.data) {
          setBrief(resData.data);
          setSource(resData.source === 'gemini' ? 'gemini' : 'smart-fallback');
          briefMemoryCache.set(cacheKey, resData.data);
        }
      }
    } catch {
      // Fallback is already actively displayed
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  };

  // Only trigger once when day or user changes
  useEffect(() => {
    const cached = briefMemoryCache.get(cacheKey);
    if (cached) {
      setBrief(cached);
      hasFetchedForDayRef.current = cacheKey;
      return;
    }

    setBrief(buildDeterministicBrief(currentUser, activeDay, classes, notices, pendingNotesCount));

    if (hasFetchedForDayRef.current !== cacheKey) {
      fetchBrief(false);
    }
  }, [cacheKey]);

  const handleCopy = () => {
    const textToCopy = `📌 *Narayana Prodigy • AI Daily Brief (${activeDay})*
👤 Educator: ${currentUser.name} (${currentUser.role === 'admin' ? 'Institute Administrator' : currentUser.subject || 'Faculty'})
💡 Headline: ${brief.headline}

📝 Executive Summary:
${brief.summary}

⚡ Priority Actions:
${brief.priorityActions.map(a => `• ${a}`).join('\n')}

📢 Urgent Notices:
${brief.urgentNotices.map(n => `• ${n}`).join('\n')}

📚 Resource Requirements:
${brief.resourceRequirements.map(r => `• ${r}`).join('\n')}

✨ Pedagogical Tip: "${brief.educatorTip}"`;

    try {
      navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <GlassCard className="p-5 md:p-6 border-sky-200 dark:border-sky-500/30 relative overflow-hidden" hover={false}>
      {/* Top Banner & Control Area */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative z-10 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#0072BC] via-sky-500 to-[#F37021] p-0.5 shadow-sm flex-shrink-0">
            <div className="w-full h-full bg-white dark:bg-[#080d16] rounded-[10px] flex items-center justify-center text-[#0072BC] dark:text-sky-400">
              <Sparkles size={18} className={loading ? 'animate-spin text-amber-500 dark:text-amber-400' : 'animate-pulse'} />
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-orbitron font-bold text-sm sm:text-base text-slate-900 dark:text-white tracking-wide">
                AI Daily Brief
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-500/20 border border-sky-200 dark:border-sky-400/30 font-manrope font-bold text-[10px] text-[#0072BC] dark:text-sky-300 uppercase tracking-wider flex items-center gap-1">
                <span className={`w-1.5 h-1.5 rounded-full ${loading ? 'bg-amber-500 animate-ping' : 'bg-[#0072BC] dark:bg-sky-400'}`} />
                {loading ? 'Updating AI Brief...' : 'Smart Intelligence'}
              </span>
              {source === 'gemini' && !loading && (
                <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono text-[9px] uppercase">
                  Live Model
                </span>
              )}
            </div>
            <p className="font-inter text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Executive summary of today&apos;s schedule, operational actions, and required batch materials
            </p>
          </div>
        </div>

        {/* Right action controls */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            onClick={handleCopy}
            className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-manrope font-bold text-xs transition cursor-pointer"
            title="Copy brief for WhatsApp / Senior updates"
          >
            {copied ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={13} />}
            <span>{copied ? 'Copied!' : 'Copy Brief'}</span>
          </button>

          <button
            onClick={() => fetchBrief(true)}
            disabled={loading}
            className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-[#0072BC]/20 hover:bg-sky-100 dark:hover:bg-[#0072BC]/40 border border-sky-200 dark:border-[#0072BC]/40 text-[#0072BC] dark:text-sky-300 font-manrope font-bold text-xs transition cursor-pointer disabled:opacity-60"
            title="Regenerate brief"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-[#0072BC] dark:text-sky-400' : ''} />
            <span>{loading ? 'Synthesizing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Brief Content */}
      <div className="space-y-4 pt-4 relative z-10">
        {/* Headline & Summary */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#F37021] flex-shrink-0" />
            <h4 className="font-grotesk font-bold text-sm sm:text-base text-slate-900 dark:text-white tracking-wide">
              {brief.headline}
            </h4>
          </div>
          <p className="font-inter text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed pl-4 border-l-2 border-[#0072BC]/50 dark:border-sky-500/40">
            {brief.summary}
          </p>
        </div>

        {/* Interactive Navigation Pills */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.06] overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setActiveTab('actions')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl font-manrope font-bold text-xs flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'actions'
                ? 'bg-sky-50 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 border border-sky-300 dark:border-sky-400/40 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.04]'
            }`}
          >
            <CheckCircle2 size={13} />
            <span>Priority Actions ({brief.priorityActions.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('notices')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl font-manrope font-bold text-xs flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'notices'
                ? 'bg-sky-50 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 border border-sky-300 dark:border-sky-400/40 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.04]'
            }`}
          >
            <BellRing size={13} />
            <span>Urgent Notices ({brief.urgentNotices.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('resources')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl font-manrope font-bold text-xs flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'resources'
                ? 'bg-sky-50 dark:bg-sky-500/20 text-[#0072BC] dark:text-sky-300 border border-sky-300 dark:border-sky-400/40 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.04]'
            }`}
          >
            <FolderKanban size={13} />
            <span>Required Materials ({brief.resourceRequirements.length})</span>
          </button>
        </div>

        {/* Tab Content Display */}
        <div className="pt-1">
          {activeTab === 'actions' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {brief.priorityActions.map((action, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/[0.06] hover:border-sky-300 dark:hover:border-sky-500/30 transition flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300"
                >
                  <span className="w-5 h-5 rounded-lg bg-sky-100 dark:bg-sky-500/15 text-[#0072BC] dark:text-sky-400 flex items-center justify-center font-mono font-bold text-[10px] flex-shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span className="font-inter leading-relaxed">{action}</span>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'notices' && (
            <div className="space-y-2">
              {brief.urgentNotices.map((notice, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200"
                >
                  <BellRing size={15} className="text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                  <span className="font-inter leading-relaxed">{notice}</span>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'resources' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {brief.resourceRequirements.map((resItem, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/[0.06] hover:border-purple-300 dark:hover:border-purple-500/30 transition flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300"
                >
                  <FolderKanban size={15} className="text-purple-600 dark:text-purple-400 flex-shrink-0 mt-0.5" />
                  <span className="font-inter leading-relaxed">{resItem}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Educator Pedagogical Tip Strip */}
        <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-gradient-to-r dark:from-sky-500/10 dark:via-purple-500/10 dark:to-transparent border border-slate-200 dark:border-white/[0.06] flex items-center gap-2.5">
          <Lightbulb size={16} className="text-amber-600 dark:text-amber-400 flex-shrink-0" />
          <p className="font-inter italic text-xs text-slate-700 dark:text-slate-300">
            <span className="font-manrope font-bold text-[#0072BC] dark:text-sky-300 not-italic uppercase text-[10px] tracking-wider mr-1.5">
              Pedagogical Tip:
            </span>
            &ldquo;{brief.educatorTip}&rdquo;
          </p>
        </div>
      </div>
    </GlassCard>
  );
};
