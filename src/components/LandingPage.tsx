import React, { useMemo } from 'react';
import { ArrowRight, CalendarDays, Sparkles, ShieldCheck, Quote } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { SciBackground } from './SciBackground';
import { formatShortDayMonth, getISTTodayISO } from '../utils/weekUtils';
import mascotImg from '../assets/images/prodigy_mascot_1796491130075.jpg';

interface LandingPageProps {
  onProceed: () => void;
}

const ACADEMIC_QUOTES: Array<{ text: string; author: string }> = [
  {
    text: 'Discipline, conceptual clarity, and daily consistency turn ambitious Olympiad goals into lifelong mastery.',
    author: 'Academic Excellence Desk',
  },
  {
    text: 'Every great scientific breakthrough begins with curiosity guided by structured mentorship and steady practice.',
    author: 'Narayana Prodigy Faculty Standard',
  },
  {
    text: 'Precision in fundamentals today builds effortless confidence for tomorrow’s toughest problem sets.',
    author: 'Olympiad & Foundation Mentors',
  },
  {
    text: 'Great teaching illuminates why something works, empowering students to solve problems they have never seen before.',
    author: 'Academic Inspiration',
  },
  {
    text: 'Time well structured creates space for deep thinking, focused doubt resolution, and joyful discovery.',
    author: 'Prodigy Timetable Roster',
  },
  {
    text: 'Excellence is not an occasional effort; it is a calm rhythm of preparation, clarity, and reflection.',
    author: 'Narayana Academic Council',
  },
  {
    text: 'When educators and learners stay aligned on one clear schedule, every minute in class counts.',
    author: 'Faculty Coordination Desk',
  },
];

function getISTGreeting(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const hour = ist.getUTCHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export const LandingPage: React.FC<LandingPageProps> = ({ onProceed }) => {
  const todayISO = getISTTodayISO();
  const formattedToday = formatShortDayMonth(todayISO);
  const greeting = getISTGreeting();

  const dailyQuote = useMemo(() => {
    const daySeed = Number(todayISO.replace(/-/g, '')) || 1;
    return ACADEMIC_QUOTES[daySeed % ACADEMIC_QUOTES.length];
  }, [todayISO]);

  return (
    <div className="relative min-h-screen flex flex-col justify-between bg-[#f1f6fc] dark:bg-[#0b0f17] text-slate-900 dark:text-slate-100 p-3 sm:p-6 md:p-8 transition-colors overflow-x-hidden">
      <SciBackground showParticles />

      {/* Soft readable scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-white/75 via-[#f1f6fc]/55 to-white/80 dark:from-[#0b0f17]/80 dark:via-[#0b0f17]/65 dark:to-[#0b0f17]/90"
      />

      {/* Top Header: Official Narayana Prodigy Logo + ThemeToggle */}
      <header className="relative z-10 w-full max-w-5xl mx-auto flex items-center justify-between gap-3 py-1">
        <div className="inline-flex items-center flex-shrink-0 dark:bg-[#ffffff] dark:px-3 dark:py-1.5 dark:rounded-xl">
          <img
            src="/assets/logo.png"
            alt="Narayana Prodigy"
            className="h-[36px] sm:h-[48px] w-auto object-contain block"
          />
        </div>

        <ThemeToggle />
      </header>

      {/* Main Bento Hero Section — Compact so Enter CTA fits above fold on 390x844 mobile */}
      <main className="relative z-10 flex-1 flex items-center justify-center py-3 sm:py-6">
        <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-5 items-stretch">
          {/* Primary Welcome Hero Bento Card */}
          <div className="md:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-7 shadow-sm flex flex-col justify-between gap-4 sm:gap-6">
            <div className="space-y-2.5 sm:space-y-4">
              {/* IST Greeting & Date Row */}
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0072BC]/10 dark:bg-sky-500/15 text-[#005792] dark:text-sky-300 border border-[#0072BC]/20 dark:border-sky-500/30">
                  <Sparkles size={13} />
                  <span>{greeting}, Educator</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 tabular-nums">
                  <CalendarDays size={13} className="text-[#F37021] dark:text-orange-400" />
                  <span>{formattedToday} · IST</span>
                </span>
              </div>

              {/* Hero Identity Title + Mobile Inline Mascot */}
              <div className="flex items-center gap-3.5 sm:gap-5">
                <div className="flex-1 min-w-0 space-y-1.5">
                  <h1 className="np-dark-hero-glow font-grotesk text-xl sm:text-3xl md:text-[34px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.15] uppercase">
                    WELCOME TO{' '}
                    <span className="text-[#0072BC] dark:text-sky-400">
                      NARAYANA PRODIGY
                    </span>{' '}
                    TIMETABLE ROSTER
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Check your daily &amp; weekly schedules, batch Google Drive links, and workload analytics in one fast read-only faculty portal.
                  </p>
                </div>

                {/* Compact Mobile Mascot beside title so CTA stays above fold on 390x844 */}
                <div className="md:hidden w-20 h-20 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-1.5 shadow-xs flex-shrink-0 flex items-center justify-center">
                  <img
                    src={mascotImg}
                    alt="Narayana Prodigy Academic Mascot"
                    className="w-full h-full object-contain rounded-xl"
                  />
                </div>
              </div>

              {/* Today's Academic Inspiration Quote Box — never truncates */}
              <div className="rounded-xl border border-sky-200/90 dark:border-sky-500/25 bg-[#e8f2fc]/80 dark:bg-slate-900/90 p-3 sm:p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-manrope font-extrabold uppercase tracking-wider text-[#005792] dark:text-sky-300">
                  <Quote size={13} className="text-[#F37021] dark:text-orange-400 flex-shrink-0" />
                  <span>Today&apos;s Academic Inspiration</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed break-words">
                  &ldquo;{dailyQuote.text}&rdquo;
                </p>
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  — {dailyQuote.author}
                </div>
              </div>
            </div>

            {/* Primary Glowing CTA */}
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onProceed}
                className="np-dark-cta-glow w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-grotesk font-bold text-sm uppercase tracking-wider shadow-sm transition cursor-pointer active:scale-[0.99]"
              >
                <span>ENTER TIMETABLE PORTAL</span>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>

          {/* Right Mascot & Quick Portal Highlights Bento Tile */}
          <div className="hidden md:flex md:col-span-4 flex-col gap-4">
            <div className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 shadow-sm flex flex-col items-center justify-center text-center gap-4">
              <div className="w-36 h-36 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-2 shadow-xs flex items-center justify-center">
                <img
                  src={mascotImg}
                  alt="Narayana Prodigy Academic Mascot"
                  className="w-full h-full object-contain rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-grotesk font-extrabold text-sm text-slate-900 dark:text-white uppercase tracking-wide">
                  Prodigy Faculty Desk
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Zero login needed for faculty views. Pick your profile inside to inspect schedules and batch resources.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F37021]/10 dark:bg-orange-500/15 text-[#F37021] dark:text-orange-400 flex items-center justify-center flex-shrink-0">
                <ShieldCheck size={19} />
              </div>
              <div className="min-w-0">
                <div className="font-grotesk font-bold text-xs text-slate-900 dark:text-white">
                  Protected Admin Writes
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Monday–Sunday IST schedule &amp; Neon backup sync.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="relative z-10 w-full max-w-5xl mx-auto pt-3 pb-safe flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-200/80 dark:border-slate-800/80">
        <span>Narayana Prodigy Academic Coordination Portal</span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck size={13} className="text-[#0072BC] dark:text-sky-400" />
          <span>IST Schedule Standard (Asia/Kolkata)</span>
        </span>
      </footer>
    </div>
  );
};

export default LandingPage;
