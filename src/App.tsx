import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Lock, X, Eye, EyeOff, ShieldCheck, AlertCircle } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { LandingPage } from './components/LandingPage';
import { FacultySelection } from './components/FacultySelection';
import { Dashboard } from './components/Dashboard';
import { DailyView } from './components/DailyView';
import { MasterTimetable } from './components/MasterTimetable';
import { FacultyView } from './components/FacultyView';
import { ClassIdAllocation } from './components/ClassIdAllocation';
import { DriveHub } from './components/DriveHub';
import { PosterStudio } from './components/PosterStudio';
import { ScheduleEditor } from './components/ScheduleEditor';
import { BackupCenter } from './components/BackupCenter';
import { Settings } from './components/Settings';
import {
  applyThemePreference,
  getStoredThemePreference,
  setThemePreference,
} from './components/ThemeToggle';
import { apiClient, ApiError } from './api/client';
import {
  UserProfile,
  Faculty,
  ClassSession,
  BatchFolder,
  CircularNotice,
  PortalSettings,
  PreRestoreBackupSlot,
  RollingBackupSlot,
} from './types';
import {
  deduplicateFacultyList,
  deduplicateClassesList,
  getCurrentDayOfWeek,
  getISTTodayISO,
  MonthOption,
  parseWeekIdRange,
} from './utils/weekUtils';

const DEFAULT_SETTINGS: PortalSettings = {
  themeMode: 'system',
  showSciParticles: false,
  blurIntensity: 0,
  soundEffects: true,
  autoRollingBackup: true,
  dailyLinkAutoReset: true,
  highCapacityMode: true,
};

const ADMIN_ONLY_TABS = new Set(['poster', 'schedule', 'backup', 'settings']);

const ADMIN_PROFILE: UserProfile = {
  id: 'usr-admin',
  name: 'Narayana Admin',
  role: 'admin',
  subject: 'Academic Operations',
  initials: 'AD',
};

const VISITOR_PROFILE: UserProfile = {
  id: 'usr-guest',
  name: 'Select Faculty',
  role: 'visitor',
  initials: 'NP',
};

export default function App() {
  const [appStage, setAppStage] = useState<'landing' | 'select-faculty' | 'portal'>('landing');
  const [hasEnteredPortal, setHasEnteredPortal] = useState<boolean>(false);

  // Admin modal & session state
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [showGlobalAdminModal, setShowGlobalAdminModal] = useState<boolean>(false);
  const [adminModalInput, setAdminModalInput] = useState<string>('');
  const [adminModalError, setAdminModalError] = useState<string>('');
  const [adminModalSubmitting, setAdminModalSubmitting] = useState<boolean>(false);
  const [adminModalShowPassword, setAdminModalShowPassword] = useState<boolean>(false);

  // Navigation & layout
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // Theme & Settings (only np_theme_preference in localStorage; settings persisted on server for admin)
  const [portalSettings, setPortalSettings] = useState<PortalSettings>(() => ({
    ...DEFAULT_SETTINGS,
    themeMode: getStoredThemePreference(),
  }));

  // Active User & Portal Data (strictly server-backed, zero mockData/localStorage caches)
  const [currentUser, setCurrentUser] = useState<UserProfile>(VISITOR_PROFILE);
  const [facultyList, setFacultyList] = useState<Faculty[]>([]);
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [batchFolders, setBatchFolders] = useState<BatchFolder[]>([]);
  const [availableMonths, setAvailableMonths] = useState<MonthOption[]>([]);
  const [rollingBackups, setRollingBackups] = useState<RollingBackupSlot[]>([]);
  const [preRestoreBackups, setPreRestoreBackups] = useState<PreRestoreBackupSlot[]>([]);
  const [notices] = useState<CircularNotice[]>([]);

  const [cloudSyncStatus, setCloudSyncStatus] = useState<'synced' | 'syncing' | 'error' | 'idle'>('idle');
  const [globalError, setGlobalError] = useState<string>('');

  // Apply stored theme preference immediately on mount
  useEffect(() => {
    applyThemePreference(getStoredThemePreference());
  }, []);

  // Restrict admin tabs when non-admin is active
  useEffect(() => {
    if (currentUser.role !== 'admin' && ADMIN_ONLY_TABS.has(activeTab)) {
      setActiveTab('dashboard');
    }
  }, [currentUser.role, activeTab]);

  const loadAdminData = useCallback(async () => {
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.getAdminBootstrap();
      setClasses(deduplicateClassesList(res.classes || []));
      setFacultyList(deduplicateFacultyList(res.facultyList || []));
      setBatchFolders(res.batches || []);
      setAvailableMonths(res.availableMonths || []);
      if (res.rollingBackups) setRollingBackups(res.rollingBackups);
      if (res.preRestoreBackups) setPreRestoreBackups(res.preRestoreBackups);
      if (res.settings) {
        setPortalSettings(prev => ({
          ...DEFAULT_SETTINGS,
          ...res.settings,
          themeMode: prev.themeMode,
        }));
      }
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      const msg = err instanceof Error ? err.message : 'Unable to load admin data.';
      setGlobalError(msg);
      throw err;
    }
  }, []);

  const loadPublicBootstrap = useCallback(async () => {
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.getPublicBootstrap();
      setFacultyList(deduplicateFacultyList(res.facultyList || []));
      setBatchFolders(res.batches || []);
      setAvailableMonths(res.availableMonths || []);
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      const msg = err instanceof Error ? err.message : 'Unable to reach schedule server.';
      setGlobalError(msg);
    }
  }, []);

  // Initial boot: check admin session cookie & load public faculty roster
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await apiClient.getSession();
        if (!active) return;
        if (session.authenticated && session.role === 'admin') {
          setIsAdminAuthenticated(true);
          setCurrentUser(session.user || ADMIN_PROFILE);
          await loadAdminData();
        } else {
          setIsAdminAuthenticated(false);
          await loadPublicBootstrap();
        }
      } catch (err) {
        if (!active) return;
        setCloudSyncStatus('error');
        setGlobalError(err instanceof Error ? err.message : 'Failed to initialize portal.');
      }
    })();
    return () => {
      active = false;
    };
  }, [loadAdminData, loadPublicBootstrap]);

  const handleEnterPortalFromLanding = useCallback(async () => {
    setAppStage('select-faculty');
    if (facultyList.length === 0) {
      await loadPublicBootstrap();
    }
  }, [facultyList.length, loadPublicBootstrap]);

  const handleSelectUser = useCallback(async (user: UserProfile) => {
    if (!user.facultyId) return;
    setCloudSyncStatus('syncing');
    setGlobalError('');
    try {
      const res = await apiClient.getPublicTimetable(user.facultyId);
      setCurrentUser({
        id: `usr-${res.faculty.id}`,
        name: res.faculty.name,
        role: 'faculty',
        subject: res.faculty.subject,
        facultyId: res.faculty.id,
        initials: res.faculty.initials,
      });
      setClasses(deduplicateClassesList(res.classes || []));
      setBatchFolders(res.batches || []);
      setAvailableMonths(res.availableMonths || []);
      setActiveTab('dashboard');
      setHasEnteredPortal(true);
      setAppStage('portal');
      setCloudSyncStatus('synced');
    } catch (err) {
      setCloudSyncStatus('error');
      setGlobalError(err instanceof Error ? err.message : 'Could not load faculty timetable.');
    }
  }, []);

  const handleAdminLogin = useCallback(
    async (password: string) => {
      const loginRes = await apiClient.loginAdmin(password);
      setIsAdminAuthenticated(true);
      setCurrentUser(loginRes.user || ADMIN_PROFILE);
      try {
        await loadAdminData();
      } catch (err) {
        console.warn('loadAdminData non-fatal warning after login:', err);
      }
      setActiveTab('dashboard');
      setHasEnteredPortal(true);
      setAppStage('portal');
    },
    [loadAdminData]
  );

  const handleEnterAdminPortal = useCallback(async () => {
    if (!isAdminAuthenticated) {
      setShowGlobalAdminModal(true);
      return;
    }
    try {
      await loadAdminData();
      setCurrentUser(ADMIN_PROFILE);
      setHasEnteredPortal(true);
      setAppStage('portal');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setIsAdminAuthenticated(false);
        setCurrentUser(VISITOR_PROFILE);
        setShowGlobalAdminModal(true);
      } else {
        // Database offline or pending setup should not lock admin out of portal
        setCurrentUser(ADMIN_PROFILE);
        setHasEnteredPortal(true);
        setAppStage('portal');
      }
    }
  }, [isAdminAuthenticated, loadAdminData]);

  const handleAdminLogout = useCallback(async () => {
    try {
      await apiClient.logoutAdmin();
    } catch {
      // ignore network error on logout
    }
    setIsAdminAuthenticated(false);
    setCurrentUser(VISITOR_PROFILE);
    setClasses([]);
    setRollingBackups([]);
    setPreRestoreBackups([]);
    setActiveTab('dashboard');
    setHasEnteredPortal(false);
    setAppStage('select-faculty');
    await loadPublicBootstrap();
  }, [loadPublicBootstrap]);

  const handleSyncNow = useCallback(async () => {
    try {
      if (currentUser.role === 'admin' && isAdminAuthenticated) {
        await loadAdminData();
      } else if (currentUser.role === 'faculty' && currentUser.facultyId) {
        await handleSelectUser(currentUser);
      } else {
        await loadPublicBootstrap();
      }
    } catch {
      // Error surfaced via globalError banner in loadAdminData/loadPublicBootstrap
    }
  }, [currentUser, isAdminAuthenticated, loadAdminData, handleSelectUser, loadPublicBootstrap]);

  // Automatic real-time background sync (every 10s + on window focus/visibility)
  const silentSyncInFlightRef = useRef(false);
  const silentSyncNow = useCallback(async () => {
    if (silentSyncInFlightRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    silentSyncInFlightRef.current = true;
    try {
      if (currentUser.role === 'admin' && isAdminAuthenticated && appStage === 'portal') {
        const res = await apiClient.getAdminBootstrap();
        setClasses(deduplicateClassesList(res.classes || []));
        setFacultyList(deduplicateFacultyList(res.facultyList || []));
        setBatchFolders(res.batches || []);
        setAvailableMonths(res.availableMonths || []);
        if (res.rollingBackups) setRollingBackups(res.rollingBackups);
        if (res.preRestoreBackups) setPreRestoreBackups(res.preRestoreBackups);
        setCloudSyncStatus('synced');
      } else if (currentUser.role === 'faculty' && currentUser.facultyId && appStage === 'portal') {
        const res = await apiClient.getPublicTimetable(currentUser.facultyId);
        setClasses(deduplicateClassesList(res.classes || []));
        setBatchFolders(res.batches || []);
        setAvailableMonths(res.availableMonths || []);
        setCloudSyncStatus('synced');
      } else if (appStage === 'select-faculty') {
        const res = await apiClient.getPublicBootstrap();
        setFacultyList(deduplicateFacultyList(res.facultyList || []));
        setBatchFolders(res.batches || []);
        setAvailableMonths(res.availableMonths || []);
        setCloudSyncStatus('synced');
      }
    } catch {
      // Silent background sync: do not disrupt active view on transient network hiccups
    } finally {
      silentSyncInFlightRef.current = false;
    }
  }, [appStage, currentUser.facultyId, currentUser.role, isAdminAuthenticated]);

  useEffect(() => {
    if (appStage === 'landing') return;
    const intervalId = window.setInterval(() => {
      void silentSyncNow();
    }, 10000);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void silentSyncNow();
      }
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [appStage, silentSyncNow]);

  const availableBatches = useMemo(() => {
    return Array.from(
      new Set(
        [...batchFolders.map(b => b.batchName), ...classes.map(c => c.batchName)]
          .map(b => (b || '').trim())
          .filter(b => b && !/^all[-_\s]*batch/i.test(b) && b !== 'ALL')
      )
    ).sort();
  }, [batchFolders, classes]);

  const requireAdmin = () => {
    if (currentUser.role !== 'admin' || !isAdminAuthenticated) {
      throw new Error('Admin login is required to modify portal data.');
    }
  };

  // ── SERVER-ENFORCED ADMIN MUTATIONS ──

  const handleAddClassSession = async (
    session: Partial<ClassSession>,
    forceOverride: boolean = false
  ) => {
    requireAdmin();
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.saveClasses([session], forceOverride);
      setClasses(deduplicateClassesList(res.classes || []));
      if (res.facultyList) setFacultyList(deduplicateFacultyList(res.facultyList));
      if (res.batches) setBatchFolders(res.batches);
      if (res.availableMonths) setAvailableMonths(res.availableMonths);
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      const msg = err instanceof ApiError && err.status === 409
        ? 'Scheduling conflict detected.'
        : err instanceof Error
          ? err.message
          : 'Failed to save class session.';
      setGlobalError(msg);
      throw err;
    }
  };

  const handleBulkAddClasses = async (
    sessions: Partial<ClassSession>[],
    forceOverride: boolean = false
  ) => {
    requireAdmin();
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.saveClasses(sessions, forceOverride);
      setClasses(deduplicateClassesList(res.classes || []));
      if (res.facultyList) setFacultyList(deduplicateFacultyList(res.facultyList));
      if (res.batches) setBatchFolders(res.batches);
      if (res.availableMonths) setAvailableMonths(res.availableMonths);
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      setGlobalError(err instanceof Error ? err.message : 'Bulk timetable save failed.');
      throw err;
    }
  };

  const handleUpdateClassStatus = async (classId: string, updates: Partial<ClassSession>) => {
    requireAdmin();
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.updateClass(classId, updates);
      setClasses(prev =>
        deduplicateClassesList(prev.map(c => (c.id === classId ? res.classSession : c)))
      );
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      setGlobalError(err instanceof Error ? err.message : 'Failed to update class.');
      throw err;
    }
  };

  const handleDeleteClassSession = async (classId: string) => {
    requireAdmin();
    setCloudSyncStatus('syncing');
    try {
      await apiClient.deleteClassById(classId);
      setClasses(prev => prev.filter(c => c.id !== classId));
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      setGlobalError(err instanceof Error ? err.message : 'Failed to delete class.');
      throw err;
    }
  };

  const handleDeleteWeekClasses = async (weekId: string): Promise<number> => {
    requireAdmin();
    const range = parseWeekIdRange(weekId);
    if (!range) {
      throw new Error('Select a valid Monday-Sunday week to delete.');
    }
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.deleteClassesInRange(range.startDate, range.endDate);
      setClasses(prev =>
        prev.filter(c => !c.dateISO || c.dateISO < range.startDate || c.dateISO > range.endDate)
      );
      setCloudSyncStatus('synced');
      setGlobalError('');
      return res.deletedCount;
    } catch (err) {
      setCloudSyncStatus('error');
      setGlobalError(err instanceof Error ? err.message : 'Failed to delete week timetable.');
      throw err;
    }
  };

  const handleAddBatch = async (newBatchName: string) => {
    requireAdmin();
    const clean = newBatchName.trim().toUpperCase();
    if (!clean) return;
    const res = await apiClient.saveBatch({
      batchName: clean,
      category: 'ACADEMIC',
      description: `${clean} resource folder`,
      driveUrl: '',
      iconType: 'foundation',
      iconColor: '#0072BC',
      chipColor: 'sky',
      resourceTypes: ['Notes', 'DPPs'],
    });
    setBatchFolders(res.batches || []);
  };

  const handleRenameBatch = async (oldBatchName: string, newBatchName: string) => {
    requireAdmin();
    const res = await apiClient.renameBatch(oldBatchName, newBatchName);
    setBatchFolders(res.batches || []);
    setClasses(deduplicateClassesList(res.classes || []));
  };

  const handleDeclareDateHoliday = async (
    dateISO: string,
    batchTarget: string,
    holidayTitle: string,
    endDateISO?: string
  ): Promise<number> => {
    requireAdmin();
    const effectiveEnd = endDateISO && endDateISO >= dateISO ? endDateISO : dateISO;
    const res = await apiClient.declareHoliday(dateISO, batchTarget, holidayTitle, effectiveEnd);
    const updatedClasses = deduplicateClassesList(res.classes || []);
    setClasses(updatedClasses);
    const affected = updatedClasses.filter(
      c => c.isHoliday && c.dateISO && c.dateISO >= dateISO && c.dateISO <= effectiveEnd
    ).length;
    return affected;
  };

  const handleAddFaculty = async (newFac: Faculty) => {
    requireAdmin();
    const res = await apiClient.addFaculty(newFac);
    setFacultyList(deduplicateFacultyList(res.facultyList || []));
  };

  const handleUpdateFaculty = async (facultyId: string, updates: Partial<Faculty>) => {
    requireAdmin();
    const res = await apiClient.updateFaculty(facultyId, updates);
    setFacultyList(deduplicateFacultyList(res.facultyList || []));
  };

  const handleDeleteFaculty = async (facultyId: string) => {
    requireAdmin();
    const res = await apiClient.deleteFaculty(facultyId);
    setFacultyList(deduplicateFacultyList(res.facultyList || []));
  };

  const handleSaveBatchFolder = async (batch: Partial<BatchFolder>) => {
    requireAdmin();
    const res = await apiClient.saveBatch(batch);
    setBatchFolders(res.batches || []);
  };

  const handleUpdateFolderUrl = async (folderId: string, newUrl: string) => {
    requireAdmin();
    const target = batchFolders.find(b => b.id === folderId);
    if (!target) return;
    await handleSaveBatchFolder({ ...target, driveUrl: newUrl });
  };

  const handleUpdateFolderDetails = async (folderId: string, updates: Partial<BatchFolder>) => {
    requireAdmin();
    const target = batchFolders.find(b => b.id === folderId);
    if (!target) return;
    await handleSaveBatchFolder({ ...target, ...updates });
  };

  const handleDeleteFolder = async (folderId: string) => {
    requireAdmin();
    const res = await apiClient.deleteBatchById(folderId);
    setBatchFolders(res.batches || []);
  };

  const handleTriggerRollingBackup = async (): Promise<RollingBackupSlot> => {
    requireAdmin();
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.triggerBackup();
      setRollingBackups(res.rollingBackups || []);
      setPreRestoreBackups(res.preRestoreBackups || []);
      setCloudSyncStatus('synced');
      return res.slot;
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
    }
  };

  const handleRestoreBackup = async (importedClasses: ClassSession[], reason?: string) => {
    requireAdmin();
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.restoreBackup(importedClasses, reason);
      setClasses(deduplicateClassesList(res.classes || []));
      setFacultyList(deduplicateFacultyList(res.facultyList || []));
      setBatchFolders(res.batches || []);
      setRollingBackups(res.rollingBackups || []);
      setPreRestoreBackups(res.preRestoreBackups || []);
      setAvailableMonths(res.availableMonths || []);
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
    }
  };

  const handleRestorePreRestoreBackup = async (id: string) => {
    requireAdmin();
    setCloudSyncStatus('syncing');
    try {
      const res = await apiClient.restorePreRestoreBackup(id);
      setClasses(deduplicateClassesList(res.classes || []));
      setFacultyList(deduplicateFacultyList(res.facultyList || []));
      setBatchFolders(res.batches || []);
      setRollingBackups(res.rollingBackups || []);
      setPreRestoreBackups(res.preRestoreBackups || []);
      setAvailableMonths(res.availableMonths || []);
      setCloudSyncStatus('synced');
      setGlobalError('');
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
    }
  };

  const handleUpdateSettings = async (updates: Partial<PortalSettings>) => {
    if (updates.themeMode) {
      setThemePreference(updates.themeMode);
    }
    const next = { ...portalSettings, ...updates };
    setPortalSettings(next);
    if (isAdminAuthenticated && currentUser.role === 'admin') {
      const res = await apiClient.saveSettings(next);
      if (res.settings) {
        setPortalSettings({ ...res.settings, themeMode: next.themeMode });
      }
    }
  };

  const handleClearCancelledClasses = async (): Promise<number> => {
    requireAdmin();
    const res = await apiClient.clearCancelledFlags();
    setClasses(deduplicateClassesList(res.classes || []));
    return res.updatedCount || 0;
  };

  const handlePurgeCancelledClasses = async (): Promise<number> => {
    requireAdmin();
    const res = await apiClient.purgeCancelledClasses();
    setClasses(deduplicateClassesList(res.classes || []));
    return res.deletedCount || 0;
  };

  const handleChangeAdminPassword = async (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<string> => {
    requireAdmin();
    const res = await apiClient.changeAdminPassword(
      currentPassword,
      newPassword,
      confirmPassword
    );
    return res.message;
  };

  const handleGlobalAdminModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminModalInput.trim()) {
      setAdminModalError('Please enter the administrator password.');
      return;
    }
    setAdminModalSubmitting(true);
    setAdminModalError('');
    try {
      await handleAdminLogin(adminModalInput);
      setShowGlobalAdminModal(false);
      setAdminModalInput('');
    } catch (err: any) {
      setAdminModalError(err?.message || 'Incorrect administrator password.');
    } finally {
      setAdminModalSubmitting(false);
    }
  };

  const tabTitles: Record<string, string> = {
    dashboard: 'Dashboard Overview',
    daily: 'Daily Class Schedule',
    timetable: 'Master Timetable',
    'faculty-view': 'Faculty Workload & Roster',
    'class-id': 'Class IDs & Links',
    drive: 'Drive & Resource Hub',
    poster: 'Poster Studio',
    schedule: 'Schedule Editor',
    backup: 'Backup & Export Center',
    settings: 'Portal Settings',
  };

  const globalAdminModalJSX = showGlobalAdminModal ? (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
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
              setShowGlobalAdminModal(false);
              setAdminModalError('');
              setAdminModalInput('');
            }}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleGlobalAdminModalSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Administrator Password
            </label>
            <div className="relative">
              <input
                type={adminModalShowPassword ? 'text' : 'password'}
                value={adminModalInput}
                onChange={e => {
                  setAdminModalInput(e.target.value);
                  setAdminModalError('');
                }}
                placeholder="Enter server admin password"
                autoFocus
                disabled={adminModalSubmitting}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:border-[#0072BC] pr-10"
              />
              <button
                type="button"
                onClick={() => setAdminModalShowPassword(!adminModalShowPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                title={adminModalShowPassword ? 'Hide password' : 'Show password'}
              >
                {adminModalShowPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {adminModalError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">{adminModalError}</p>
            )}
          </div>

          <div className="pt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setShowGlobalAdminModal(false);
                setAdminModalError('');
                setAdminModalInput('');
              }}
              className="flex-1 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adminModalSubmitting}
              className="flex-1 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-60 text-white font-bold text-xs uppercase cursor-pointer"
            >
              {adminModalSubmitting ? 'Verifying...' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  ) : null;

  if (appStage === 'landing') {
    return (
      <>
        <LandingPage onProceed={handleEnterPortalFromLanding} />
        {globalAdminModalJSX}
      </>
    );
  }

  if (appStage === 'select-faculty') {
    return (
      <>
        <FacultySelection
          facultyList={facultyList}
          onSelectUser={handleSelectUser}
          onAdminLogin={handleAdminLogin}
          onBackToLanding={() => setAppStage('landing')}
          onBackToPortal={() => setAppStage('portal')}
          canReturnToPortal={hasEnteredPortal && currentUser.role !== 'visitor'}
          isAdminAuthenticated={isAdminAuthenticated}
          onEnterAdminPortal={handleEnterAdminPortal}
        />
        {globalAdminModalJSX}
      </>
    );
  }

  const isAdmin = currentUser.role === 'admin' && isAdminAuthenticated;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-slate-100 flex">
      <Sidebar
        currentTab={activeTab}
        onTabChange={tab => {
          if (!isAdmin && ADMIN_ONLY_TABS.has(tab)) return;
          setActiveTab(tab);
        }}
        currentUser={currentUser}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed(prev => !prev)}
        onSwitchFacultyClick={() => setAppStage('select-faculty')}
        onHomeClick={() => setAppStage('landing')}
        onAdminClick={() => setShowGlobalAdminModal(true)}
        onAdminLogout={isAdmin ? handleAdminLogout : undefined}
      />

      <div
        className={`flex-1 min-w-0 flex flex-col min-h-screen transition-all duration-200 ml-0 ${
          sidebarCollapsed ? 'md:ml-20' : 'md:ml-64'
        }`}
      >
        <Topbar
          currentTabName={tabTitles[activeTab] || 'Portal'}
          currentUser={currentUser}
          sidebarCollapsed={sidebarCollapsed}
          onToggleMobileMenu={() => setMobileMenuOpen(prev => !prev)}
          onAdminUnlockClick={() => setShowGlobalAdminModal(true)}
          onAdminLogoutClick={isAdmin ? handleAdminLogout : undefined}
          onHomeClick={() => setAppStage('landing')}
          onSwitchFacultyClick={() => setAppStage('select-faculty')}
          cloudSyncStatus={cloudSyncStatus}
          onSyncNow={handleSyncNow}
        />

        <main className="flex-1 min-w-0 pt-20 pb-safe px-4 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {globalError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle size={15} className="flex-shrink-0" />
                <span>{globalError}</span>
              </div>
              <button
                type="button"
                onClick={() => setGlobalError('')}
                className="text-xs font-bold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <Dashboard
              classes={classes}
              currentUser={currentUser}
              notices={notices}
              facultyList={facultyList}
              batchFolders={batchFolders}
              availableMonths={availableMonths}
              onNavigateTab={tab => {
                if (!isAdmin && ADMIN_ONLY_TABS.has(tab)) return;
                setActiveTab(tab);
              }}
              onUpdateClassStatus={isAdmin ? handleUpdateClassStatus : undefined}
              onDeleteClassSession={isAdmin ? handleDeleteClassSession : undefined}
            />
          )}

          {activeTab === 'daily' && (
            <DailyView
              classes={classes}
              currentUser={currentUser}
              facultyList={facultyList}
              availableBatches={availableBatches}
              availableMonths={availableMonths}
              onUpdateClassStatus={isAdmin ? handleUpdateClassStatus : undefined}
              onDeleteClassSession={isAdmin ? handleDeleteClassSession : undefined}
            />
          )}

          {activeTab === 'timetable' && (
            <MasterTimetable
              classes={classes}
              currentUser={currentUser}
              facultyList={facultyList}
              availableMonths={availableMonths}
              onUpdateClassStatus={isAdmin ? handleUpdateClassStatus : undefined}
              onDeleteClassSession={isAdmin ? handleDeleteClassSession : undefined}
            />
          )}

          {activeTab === 'faculty-view' && (
            <FacultyView
              facultyList={facultyList}
              classes={classes}
              currentUser={currentUser}
              availableBatches={availableBatches}
              batchFolders={batchFolders}
              availableMonths={availableMonths}
              onAddClassSession={isAdmin ? handleAddClassSession : undefined}
              onUpdateClassStatus={isAdmin ? handleUpdateClassStatus : undefined}
              onDeleteClassSession={isAdmin ? handleDeleteClassSession : undefined}
              onAddFaculty={isAdmin ? handleAddFaculty : undefined}
              onUpdateFaculty={isAdmin ? handleUpdateFaculty : undefined}
              onDeleteFaculty={isAdmin ? handleDeleteFaculty : undefined}
            />
          )}

          {activeTab === 'class-id' && (
            <ClassIdAllocation
              currentUser={currentUser}
              classes={classes}
              availableBatches={availableBatches}
              batchFolders={batchFolders}
              availableMonths={availableMonths}
              onUpdateClassSession={isAdmin ? handleUpdateClassStatus : undefined}
              onSaveBatchFolder={isAdmin ? handleSaveBatchFolder : undefined}
              onDeleteBatchFolder={isAdmin ? handleDeleteFolder : undefined}
            />
          )}

          {activeTab === 'drive' && (
            <DriveHub
              batchFolders={batchFolders}
              notices={notices}
              currentUser={currentUser}
              onUpdateFolderUrl={isAdmin ? handleUpdateFolderUrl : undefined}
              onUpdateFolderDetails={isAdmin ? handleUpdateFolderDetails : undefined}
              onAddFolder={isAdmin ? handleSaveBatchFolder : undefined}
              onDeleteFolder={isAdmin ? handleDeleteFolder : undefined}
            />
          )}

          {isAdmin && activeTab === 'poster' && (
            <PosterStudio classes={classes} availableBatches={availableBatches} />
          )}

          {isAdmin && activeTab === 'schedule' && (
            <ScheduleEditor
              classes={classes}
              facultyList={facultyList}
              availableBatches={availableBatches}
              availableMonths={availableMonths}
              onAddClassSession={handleAddClassSession}
              onBulkAddClasses={handleBulkAddClasses}
              onDeleteClassSession={handleDeleteClassSession}
              onDeleteWeekClasses={handleDeleteWeekClasses}
              onUpdateClassStatus={handleUpdateClassStatus}
              onAddBatch={handleAddBatch}
              onRenameBatch={handleRenameBatch}
              onDeclareDateHoliday={handleDeclareDateHoliday}
            />
          )}

          {isAdmin && activeTab === 'backup' && (
            <BackupCenter
              classes={classes}
              rollingBackups={rollingBackups}
              preRestoreBackups={preRestoreBackups}
              autoRollingBackupEnabled={portalSettings.autoRollingBackup}
              onTriggerRollingBackup={handleTriggerRollingBackup}
              onRestoreBackup={handleRestoreBackup}
              onRestorePreRestoreBackup={handleRestorePreRestoreBackup}
            />
          )}

          {isAdmin && activeTab === 'settings' && (
            <Settings
              currentUser={currentUser}
              settings={portalSettings}
              onUpdateSettings={handleUpdateSettings}
              onUnlockAdmin={() => setShowGlobalAdminModal(true)}
              onForceRollingBackup={async () => {
                const slot = await handleTriggerRollingBackup();
                return `Captured rolling backup for ${slot.dayName} (${slot.dateISO}, ${slot.recordCount} classes).`;
              }}
              onRestoreCancelledClasses={handleClearCancelledClasses}
              onPurgeCancelledClasses={handlePurgeCancelledClasses}
              onChangeAdminPassword={handleChangeAdminPassword}
            />
          )}
        </main>
      </div>

      {globalAdminModalJSX}
    </div>
  );
}
