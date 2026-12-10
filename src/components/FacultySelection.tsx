import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  ArrowLeft,
  Home,
  X,
  Eye,
  EyeOff,
  Users,
  Search,
  Check,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { Faculty, UserProfile } from '../types';
import { deduplicateFacultyList } from '../utils/weekUtils';
import { ThemeToggle } from './ThemeToggle';

interface FacultySelectionProps {
  facultyList: Faculty[];
  onSelectUser: (user: UserProfile) => void;
  onAdminLogin: (password: string) => Promise<void>;
  onBackToLanding: () => void;
  onBackToPortal?: () => void;
  canReturnToPortal?: boolean;
  isAdminAuthenticated?: boolean;
  onEnterAdminPortal?: () => void;
}

export const FacultySelection: React.FC<FacultySelectionProps> = ({
  facultyList,
  onSelectUser,
  onAdminLogin,
  onBackToLanding,
  onBackToPortal,
  canReturnToPortal = false,
  isAdminAuthenticated = false,
  onEnterAdminPortal,
}) => {
  const uniqueFaculty = React.useMemo(() => deduplicateFacultyList(facultyList), [facultyList]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>(() => uniqueFaculty[0]?.id || '');
  const [showPinModal, setShowPinModal] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedFacultyId && uniqueFaculty.length > 0) {
      setSelectedFacultyId(uniqueFaculty[0].id);
    }
  }, [uniqueFaculty, selectedFacultyId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'admin' || params.get('admin') === 'true' || params.get('role') === 'admin') {
      if (isAdminAuthenticated && onEnterAdminPortal) {
        onEnterAdminPortal();
      } else {
        setShowPinModal(true);
      }
    }
  }, [isAdminAuthenticated, onEnterAdminPortal]);

  const filteredFaculty = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return uniqueFaculty;
    return uniqueFaculty.filter(
      f => f.name.toLowerCase().includes(q) || (f.subject || '').toLowerCase().includes(q)
    );
  }, [uniqueFaculty, searchQuery]);

  const selectedFaculty = React.useMemo(
    () => uniqueFaculty.find(f => f.id === selectedFacultyId) || filteredFaculty[0] || null,
    [uniqueFaculty, filteredFaculty, selectedFacultyId]
  );

  const openFacultyProfile = (fac: Faculty) => {
    const user: UserProfile = {
      id: `usr-${fac.id}`,
      name: fac.name,
      role: 'faculty',
      subject: fac.subject,
      facultyId: fac.id,
      initials: fac.initials,
    };
    onSelectUser(user);
  };

  const handleConfirmSelected = () => {
    if (!selectedFaculty) return;
    openFacultyProfile(selectedFaculty);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('Please enter the administrator password.');
      return;
    }
    setIsSubmitting(true);
    setPinError('');
    try {
      await onAdminLogin(pinInput);
      setShowPinModal(false);
      setPinInput('');
      setPinError('');
    } catch (err: any) {
      setPinError(err?.message || 'Incorrect administrator password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f1f6fc] dark:bg-[#0b0f17] text-slate-900 dark:text-slate-100 p-3 sm:p-6 md:p-8 flex flex-col overflow-x-hidden">
      <div className="max-w-5xl w-full mx-auto space-y-4 sm:space-y-6 flex-1 pb-24 md:pb-6">
        {/* Top Row: Back to Home + Theme Toggle + Admin Login */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-3 sm:px-4 py-2.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            {canReturnToPortal && onBackToPortal && (
              <button
                type="button"
                onClick={onBackToPortal}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-xs font-semibold text-[#0072BC] dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/25 transition cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Return to Workspace</span>
              </button>
            )}

            <button
              type="button"
              onClick={onBackToLanding}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              <Home size={14} />
              <span>Back to Home</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => {
                if (isAdminAuthenticated && onEnterAdminPortal) {
                  onEnterAdminPortal();
                } else {
                  setShowPinModal(true);
                }
              }}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-grotesk font-bold text-xs uppercase tracking-wider shadow-xs transition cursor-pointer"
            >
              <ShieldCheck size={15} />
              <span>{isAdminAuthenticated ? 'Open Admin Portal' : 'Admin Login'}</span>
            </button>
          </div>
        </div>

        {/* Main Bento Split: Scrollable Faculty Profile List + Separated Admin Card */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Faculty Selector Card */}
          <div className="md:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-grotesk text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users size={18} className="text-[#0072BC] dark:text-sky-400" />
                  <span>Select Your Faculty Profile</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                  Select your name and tap Open Timetable (read-only access, no password required).
                </p>
              </div>
              <div className="relative w-full sm:w-56">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search faculty or subject..."
                  className="w-full min-h-[44px] pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0072BC]"
                />
              </div>
            </div>

            {filteredFaculty.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
                <AlertCircle size={24} className="mx-auto text-slate-400" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {uniqueFaculty.length === 0
                    ? 'No faculty profiles available yet'
                    : 'No faculty match your search'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {uniqueFaculty.length === 0
                    ? 'Admin can sign in and upload the Excel timetable to populate all faculty schedules.'
                    : 'Try clearing the search box.'}
                </p>
              </div>
            ) : (
              <>
                <div className="max-h-[420px] md:max-h-[460px] overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                  {filteredFaculty.map(fac => {
                    const isSelected = selectedFaculty?.id === fac.id;
                    return (
                      <button
                        key={fac.id}
                        type="button"
                        onClick={() => setSelectedFacultyId(fac.id)}
                        onDoubleClick={() => openFacultyProfile(fac)}
                        aria-pressed={isSelected}
                        className={`group text-left min-h-[60px] p-3 rounded-xl border transition flex items-center justify-between gap-2.5 cursor-pointer ${
                          isSelected
                            ? 'border-[#0072BC] dark:border-sky-400 bg-sky-50 dark:bg-sky-500/15 ring-2 ring-[#0072BC]/25 dark:ring-sky-400/25'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 hover:border-[#0072BC]/60 dark:hover:border-sky-500/60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-10 h-10 rounded-xl bg-[#0f172a] dark:bg-slate-800 border-2 flex items-center justify-center font-manrope font-bold text-xs text-white flex-shrink-0"
                            style={{ borderColor: fac.color || '#0072BC' }}
                          >
                            {fac.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="font-grotesk font-bold text-sm text-slate-900 dark:text-white truncate">
                              {fac.name}
                            </div>
                            <div className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate">
                              {fac.subject}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 border ${
                            isSelected
                              ? 'bg-[#0072BC] border-[#0072BC] text-white'
                              : 'border-slate-300 dark:border-slate-700 text-transparent'
                          }`}
                        >
                          <Check size={13} />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop Confirm Row */}
                <div className="hidden md:flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Selected:{' '}
                    <span className="font-bold text-slate-900 dark:text-white">
                      {selectedFaculty?.name || 'None'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!selectedFaculty}
                    onClick={handleConfirmSelected}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-50 text-white font-grotesk font-bold text-xs uppercase tracking-wider shadow-xs transition cursor-pointer"
                  >
                    <span>Open Selected Timetable</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Separated Admin Access Tile */}
          <div className="md:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#F37021]/10 dark:bg-orange-500/15 text-[#F37021] dark:text-orange-400 flex items-center justify-center">
                <Lock size={19} />
              </div>
              <div>
                <h2 className="font-grotesk font-bold text-base text-slate-900 dark:text-white">
                  Administrator Access
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  For the academic coordinator only. Sign in to upload Excel/CSV timetables, edit or delete sessions, manage backups, and configure settings.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (isAdminAuthenticated && onEnterAdminPortal) {
                  onEnterAdminPortal();
                } else {
                  setShowPinModal(true);
                }
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-[#0072BC] hover:bg-slate-800 dark:hover:bg-[#005fa3] text-white font-grotesk font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <ShieldCheck size={15} />
              <span>{isAdminAuthenticated ? 'Enter Admin Workspace' : 'Sign In as Admin'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Mobile Bottom Confirm CTA (never covers scrolled faculty cards thanks to pb-24 above) */}
      {filteredFaculty.length > 0 && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-20 bg-white dark:bg-[#0e1420] border-t border-slate-200 dark:border-slate-800 px-3 pt-2.5 pb-safe shadow-lg">
          <button
            type="button"
            disabled={!selectedFaculty}
            onClick={handleConfirmSelected}
            className="w-full min-h-[48px] rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-50 text-white font-grotesk font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            <span className="truncate">
              {selectedFaculty ? `Open ${selectedFaculty.name}` : 'Select a Faculty'}
            </span>
            <ArrowRight size={16} className="flex-shrink-0" />
          </button>
        </div>
      )}

      {/* Server-Verified Admin Password Modal */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-sm w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-[#0072BC] dark:text-sky-400">
                <ShieldCheck size={18} />
                <h4 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
                  Administrator Login
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPinModal(false);
                  setPinError('');
                }}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Close login modal"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handlePinSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Administrator Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={pinInput}
                    onChange={e => {
                      setPinInput(e.target.value);
                      setPinError('');
                    }}
                    placeholder="Enter server admin password"
                    autoFocus
                    disabled={isSubmitting}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:border-[#0072BC] pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {pinError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">
                    {pinError}
                  </p>
                )}
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPinModal(false);
                    setPinError('');
                  }}
                  className="flex-1 min-h-[44px] py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 min-h-[44px] py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-60 text-white font-bold text-xs uppercase cursor-pointer"
                >
                  {isSubmitting ? 'Verifying...' : 'Sign In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default FacultySelection;
