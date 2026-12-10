import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  ShieldCheck,
  Info,
  Check,
  Lock,
  Trash2,
  RotateCcw,
  KeyRound,
  Cpu,
  AlertCircle,
  DatabaseBackup,
  Eye,
  EyeOff,
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { PortalSettings, UserProfile } from '../types';
import { ThemeToggle } from './ThemeToggle';

interface SettingsProps {
  currentUser?: UserProfile;
  settings?: PortalSettings;
  onUpdateSettings?: (updates: Partial<PortalSettings>) => void | Promise<void>;
  onUnlockAdmin?: () => void;
  onForceRollingBackup?: () => Promise<string | void>;
  onRestoreCancelledClasses?: () => Promise<number>;
  onPurgeCancelledClasses?: () => Promise<number>;
  onChangeAdminPassword?: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<string | void>;
}

const DEFAULT_SETTINGS: PortalSettings = {
  themeMode: 'system',
  showSciParticles: false,
  blurIntensity: 0,
  soundEffects: false,
  autoRollingBackup: true,
  dailyLinkAutoReset: false,
  highCapacityMode: false,
};

export const Settings: React.FC<SettingsProps> = ({
  currentUser,
  settings = DEFAULT_SETTINGS,
  onUpdateSettings,
  onUnlockAdmin,
  onForceRollingBackup,
  onRestoreCancelledClasses,
  onPurgeCancelledClasses,
  onChangeAdminPassword,
}) => {
  const [localSettings, setLocalSettings] = useState<PortalSettings>(settings);
  const [actionMessage, setActionMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string>('');
  const [confirmPurge, setConfirmPurge] = useState<boolean>(false);

  // Admin password change state
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showCurrentPw, setShowCurrentPw] = useState<boolean>(false);
  const [showNewPw, setShowNewPw] = useState<boolean>(false);
  const [pwSubmitting, setPwSubmitting] = useState<boolean>(false);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  const isAdmin = currentUser?.role === 'admin';

  const showToast = (msg: string) => {
    setErrorMessage('');
    setActionMessage(msg);
    setTimeout(() => setActionMessage(''), 5000);
  };

  const handleToggle = async (key: keyof PortalSettings, value: boolean) => {
    const updated = { ...localSettings, [key]: value };
    setLocalSettings(updated);
    if (onUpdateSettings) {
      try {
        await onUpdateSettings({ [key]: value });
        showToast('Preference updated and saved to server.');
      } catch (err: any) {
        setErrorMessage(err?.message || 'Failed to persist setting.');
      }
    }
  };

  const handleSaveSettings = async () => {
    if (!onUpdateSettings) return;
    setBusyAction('save');
    try {
      await onUpdateSettings(localSettings);
      showToast('Administrative settings saved to database.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save settings.');
    } finally {
      setBusyAction('');
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setActionMessage('');

    if (!currentPassword.trim()) {
      setErrorMessage('Enter your current administrator password.');
      return;
    }
    if (newPassword.trim().length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }
    if (!onChangeAdminPassword) return;

    setPwSubmitting(true);
    try {
      const msg = await onChangeAdminPassword(
        currentPassword,
        newPassword.trim(),
        confirmPassword.trim()
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(
        typeof msg === 'string' && msg
          ? msg
          : 'Admin password updated. Other sessions signed out.'
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to update administrator password.');
    } finally {
      setPwSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-grotesk font-extrabold text-xl text-slate-900 dark:text-white tracking-wide uppercase">
            Administration &amp; Portal Settings
          </h2>
          <p className="font-inter text-slate-600 dark:text-slate-400 text-sm sm:text-xs mt-1">
            Server-persisted operations, rolling backup schedule, password security, and theme mode
          </p>
        </div>

        {isAdmin ? (
          <span className="self-start sm:self-auto px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-manrope font-extrabold text-xs uppercase flex items-center gap-1.5">
            <ShieldCheck size={15} />
            <span>Administrator Session Active</span>
          </span>
        ) : (
          onUnlockAdmin && (
            <button
              type="button"
              onClick={onUnlockAdmin}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0072BC] text-white font-manrope font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Lock size={14} />
              <span>Sign In as Admin</span>
            </button>
          )
        )}
      </div>

      {actionMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-inter flex items-center gap-2">
          <Check size={16} className="flex-shrink-0" />
          <span>{actionMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-inter flex items-center gap-2">
          <AlertCircle size={16} className="flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Administrative Operations */}
      <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-[#0072BC] dark:text-sky-400" />
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
              Administrative Operations &amp; Maintenance
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {/* 1. Force Rolling Backup */}
          <button
            type="button"
            disabled={busyAction === 'backup'}
            onClick={async () => {
              if (!onForceRollingBackup) return;
              setBusyAction('backup');
              setErrorMessage('');
              try {
                const msg = await onForceRollingBackup();
                showToast(typeof msg === 'string' && msg ? msg : 'Manual snapshot saved to rolling backup slot.');
              } catch (err: any) {
                setErrorMessage(err?.message || 'Failed to trigger rolling backup.');
              } finally {
                setBusyAction('');
              }
            }}
            className="min-h-[72px] p-4 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-sky-500/15 border border-slate-200 dark:border-slate-800 hover:border-[#0072BC]/40 text-left transition cursor-pointer space-y-1 disabled:opacity-60"
          >
            <div className="flex items-center gap-2 font-grotesk font-bold text-slate-900 dark:text-white">
              <DatabaseBackup size={16} className="text-[#0072BC] dark:text-sky-400 flex-shrink-0" />
              <span>{busyAction === 'backup' ? 'Running Snapshot...' : 'Force Rolling Backup'}</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Capture an immediate Postgres snapshot into today&apos;s weekday rolling slot
            </p>
          </button>

          {/* 2. Restore Cancelled Sessions */}
          <button
            type="button"
            disabled={busyAction === 'restore-cancelled'}
            onClick={async () => {
              if (!onRestoreCancelledClasses) return;
              setBusyAction('restore-cancelled');
              setErrorMessage('');
              try {
                const count = await onRestoreCancelledClasses();
                showToast(`Restored cancelled status back to active on ${count} session(s).`);
              } catch (err: any) {
                setErrorMessage(err?.message || 'Failed to restore cancelled sessions.');
              } finally {
                setBusyAction('');
              }
            }}
            className="min-h-[72px] p-4 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-slate-200 dark:border-slate-800 hover:border-emerald-400/40 text-left transition cursor-pointer space-y-1 disabled:opacity-60"
          >
            <div className="flex items-center gap-2 font-grotesk font-bold text-slate-900 dark:text-white">
              <RotateCcw size={16} className="text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span>Restore Cancelled Sessions</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Unmark cancelled flags so classes reappear as scheduled
            </p>
          </button>

          {/* 3. Purge Cancelled Sessions */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            {!confirmPurge ? (
              <button
                type="button"
                onClick={() => setConfirmPurge(true)}
                className="w-full text-left cursor-pointer space-y-1"
              >
                <div className="flex items-center gap-2 font-grotesk font-bold text-slate-900 dark:text-white">
                  <Trash2 size={16} className="text-rose-600 dark:text-rose-400 flex-shrink-0" />
                  <span>Purge Cancelled Sessions</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Permanently delete cancelled class rows from Postgres
                </p>
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  Permanently delete all cancelled classes?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction === 'purge-cancelled'}
                    onClick={async () => {
                      if (!onPurgeCancelledClasses) return;
                      setBusyAction('purge-cancelled');
                      setErrorMessage('');
                      try {
                        const count = await onPurgeCancelledClasses();
                        setConfirmPurge(false);
                        showToast(`Permanently purged ${count} cancelled session(s) from Postgres.`);
                      } catch (err: any) {
                        setErrorMessage(err?.message || 'Failed to purge cancelled sessions.');
                      } finally {
                        setBusyAction('');
                      }
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'purge-cancelled' ? 'Purging...' : 'Confirm Purge'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(false)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Portal Behavior */}
      <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Cpu size={18} className="text-emerald-600 dark:text-emerald-400" />
          <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
            Automation &amp; Operational Preferences
          </h3>
        </div>

        <div className="space-y-4 font-inter text-xs">
          <label className="flex items-center justify-between gap-4 cursor-pointer min-h-[44px]">
            <div>
              <div className="font-bold text-slate-900 dark:text-white text-sm sm:text-xs">
                Automated Morning Rolling Backup (06:00 AM IST)
              </div>
              <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                Default ON · Saves a daily Monday–Sunday rolling snapshot via Vercel Cron + catch-up
              </div>
            </div>
            <input
              type="checkbox"
              checked={localSettings.autoRollingBackup}
              onChange={e => handleToggle('autoRollingBackup', e.target.checked)}
              className="accent-[#0072BC] w-5 h-5 cursor-pointer flex-shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 cursor-pointer min-h-[44px]">
            <div>
              <div className="font-bold text-slate-900 dark:text-white text-sm sm:text-xs">
                Dynamic Daily Meeting Link Auto-Reset
              </div>
              <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                Reset ephemeral daily links each academic day
              </div>
            </div>
            <input
              type="checkbox"
              checked={localSettings.dailyLinkAutoReset}
              onChange={e => handleToggle('dailyLinkAutoReset', e.target.checked)}
              className="accent-[#0072BC] w-5 h-5 cursor-pointer flex-shrink-0"
            />
          </label>
        </div>
      </GlassCard>

      {/* Change Admin Password */}
      <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <KeyRound size={18} className="text-[#0072BC] dark:text-sky-400" />
          <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
            Change Administrator Password
          </h3>
        </div>

        <form onSubmit={handlePasswordSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Current Password
            </label>
            <div className="relative">
              <input
                type={showCurrentPw ? 'text' : 'password'}
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                autoComplete="current-password"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono pr-10 focus:outline-none focus:border-[#0072BC]"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw(v => !v)}
                aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer"
              >
                {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              New Password (min 8 chars)
            </label>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono pr-10 focus:outline-none focus:border-[#0072BC]"
              />
              <button
                type="button"
                onClick={() => setShowNewPw(v => !v)}
                aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer"
              >
                {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Confirm New Password
            </label>
            <input
              type={showNewPw ? 'text' : 'password'}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              autoComplete="new-password"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:border-[#0072BC]"
            />
          </div>

          <div className="md:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Stored salted &amp; hashed in Postgres. Updating invalidates other active admin sessions immediately. Forgot password recovery: clear <code className="font-mono">admin_auth</code> row in Neon SQL and update Vercel <code className="font-mono">ADMIN_PASSWORD</code>.
            </p>
            <button
              type="submit"
              disabled={pwSubmitting}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-60 text-white font-manrope font-extrabold text-xs uppercase tracking-wider cursor-pointer flex-shrink-0"
            >
              {pwSubmitting ? 'Updating Password...' : 'Update Admin Password'}
            </button>
          </div>
        </form>
      </GlassCard>

      {/* Theme Mode (Light / Dark / System) */}
      <GlassCard className="p-5 sm:p-6 space-y-4" hover={false}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
              Appearance Theme (Light / Dark / System)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Saved locally in your browser preference (<code className="font-mono">np_theme_preference</code>)
            </p>
          </div>
          <ThemeToggle />
        </div>
      </GlassCard>

      {/* About Section */}
      <GlassCard className="p-5 sm:p-6 space-y-3" hover={false}>
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Info size={18} className="text-[#0072BC] dark:text-sky-400" />
          <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">About Portal</h3>
        </div>

        <div className="font-inter text-xs text-slate-600 dark:text-slate-300 space-y-1">
          <div>
            Application: <span className="font-mono font-bold text-slate-900 dark:text-white">Narayana Prodigy Portal v4.3.0</span>
          </div>
          <div>
            Timezone &amp; Week Standard: <span className="font-semibold text-[#0072BC] dark:text-sky-400">Asia/Kolkata (IST) · Monday-Sunday, majority-days month rule</span>
          </div>
        </div>
      </GlassCard>

      <button
        type="button"
        disabled={busyAction === 'save'}
        onClick={handleSaveSettings}
        className="min-h-[44px] px-6 py-3 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] disabled:opacity-60 text-white font-manrope font-extrabold text-xs uppercase tracking-wider transition flex items-center gap-2 cursor-pointer"
      >
        <SettingsIcon size={16} />
        <span>{busyAction === 'save' ? 'Saving Preferences...' : 'Save Preferences'}</span>
      </button>
    </div>
  );
};
