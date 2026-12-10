import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  X,
  Home,
  Users,
  Lock,
  ShieldCheck,
  Clock,
  ChevronRight,
  RefreshCw,
  LogOut,
  PanelLeft,
} from 'lucide-react';
import { UserProfile } from '../types';
import { ThemeToggle } from './ThemeToggle';
import { formatISTClock } from '../../server/istCalendar';

interface TopbarProps {
  currentTabName: string;
  currentUser: UserProfile;
  sidebarCollapsed: boolean;
  onToggleMobileMenu?: () => void;
  onAdminUnlockClick: () => void;
  onAdminLogoutClick?: () => void;
  onHomeClick?: () => void;
  onSwitchFacultyClick?: () => void;
  cloudSyncStatus?: 'synced' | 'syncing' | 'error' | 'idle';
  onSyncNow?: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  currentTabName,
  currentUser,
  sidebarCollapsed,
  onToggleMobileMenu,
  onAdminUnlockClick,
  onAdminLogoutClick,
  onHomeClick,
  onSwitchFacultyClick,
  cloudSyncStatus = 'idle',
  onSyncNow,
}) => {
  const [currentTime, setCurrentTime] = useState<string>(() => formatISTClock());
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCurrentTime(formatISTClock());
    const interval = setInterval(() => setCurrentTime(formatISTClock()), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  return (
    <header
      className={`
        fixed top-0 right-0 z-30 h-16 left-0
        ${sidebarCollapsed ? 'md:left-20' : 'md:left-64'}
        bg-white dark:bg-[#0e1420]
        border-b border-slate-200 dark:border-slate-800
        flex items-center justify-between gap-2 px-2.5 sm:px-6
        transition-all duration-200
      `}
    >
      {/* Left side: Mobile sidebar drawer toggle + Official Logo + Page Title */}
      <div className="flex items-center gap-2 sm:gap-3.5 min-w-0 flex-1">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex-shrink-0"
            aria-label="Open navigation sidebar"
          >
            <PanelLeft size={19} />
          </button>
        )}

        <div className="inline-flex items-center flex-shrink-0 dark:bg-[#ffffff] dark:px-2 dark:py-1 dark:rounded-lg">
          <img
            src="/assets/logo.png"
            alt="Narayana Prodigy"
            className="h-[24px] sm:h-[34px] w-auto object-contain block"
          />
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
          <span className="hidden sm:inline">/</span>
          <h1 className="font-grotesk font-bold text-xs sm:text-sm text-slate-900 dark:text-white tracking-wide truncate">
            {currentTabName}
          </h1>
        </div>
      </div>

      {/* Right side: IST Clock, Theme Toggle, User Badge, Sync, Quick Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 flex-shrink-0" ref={menuRef}>
        <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
          <Clock size={12} className="text-[#0072BC] dark:text-sky-400" />
          <span>{currentTime}</span>
        </div>

        <ThemeToggle compact />

        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <span className="font-bold text-slate-900 dark:text-white truncate max-w-[140px]">
            {currentUser.name}
          </span>
          <span className="text-[#0072BC] dark:text-sky-400 text-[10px] uppercase">
            ({currentUser.role === 'admin' ? 'Admin' : 'Read-Only'})
          </span>
        </div>

        {onSyncNow && (
          <button
            type="button"
            onClick={onSyncNow}
            disabled={cloudSyncStatus === 'syncing'}
            title="Refresh schedule from database"
            aria-label="Refresh schedule from database"
            className="hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <RefreshCw
              size={15}
              className={cloudSyncStatus === 'syncing' ? 'animate-spin text-[#0072BC] dark:text-sky-400' : ''}
            />
          </button>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="min-h-[44px] min-w-[44px] sm:px-3 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 transition cursor-pointer"
            aria-label="Quick Menu"
          >
            {isMenuOpen ? <X size={17} /> : <Menu size={17} />}
            <span className="hidden sm:inline font-grotesk font-bold text-xs">Menu</span>
          </button>

          {isMenuOpen && (
            <div className="absolute right-0 top-12 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-xl p-3 space-y-2 z-50">
              <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#0072BC] dark:text-sky-400">
                  Portal Navigation
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                  {currentUser.name}
                </div>
              </div>

              {onSyncNow && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onSyncNow();
                  }}
                  className="sm:hidden w-full min-h-[44px] flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <RefreshCw size={16} className="text-[#0072BC] dark:text-sky-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Refresh Timetable
                    </span>
                  </div>
                  <ChevronRight size={14} className="text-slate-400" />
                </button>
              )}

              {onSwitchFacultyClick && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onSwitchFacultyClick();
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Users size={16} className="text-[#0072BC] dark:text-sky-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Switch Faculty Profile
                    </span>
                  </div>
                  <ChevronRight size={14} className="text-slate-400" />
                </button>
              )}

              {onHomeClick && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onHomeClick();
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Home size={16} className="text-[#F37021] dark:text-orange-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Landing Page
                    </span>
                  </div>
                  <ChevronRight size={14} className="text-slate-400" />
                </button>
              )}

              {currentUser.role === 'admin' ? (
                <div className="space-y-1.5">
                  <div className="px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck size={15} />
                    <span>Admin Session Active</span>
                  </div>
                  {onAdminLogoutClick && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onAdminLogoutClick();
                      }}
                      className="w-full min-h-[44px] flex items-center justify-between p-2.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-500/10 text-left transition cursor-pointer text-rose-600 dark:text-rose-400"
                    >
                      <div className="flex items-center gap-2.5">
                        <LogOut size={15} />
                        <span className="text-xs font-semibold">Sign Out Admin</span>
                      </div>
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onAdminUnlockClick();
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Lock size={16} className="text-[#0072BC] dark:text-sky-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Admin Login
                    </span>
                  </div>
                  <ChevronRight size={14} className="text-slate-400" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Topbar;
