import React from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  BookOpenCheck,
  Users,
  KeyRound,
  FolderKanban,
  Image,
  CalendarPlus,
  CloudCog,
  Settings,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Home,
  Lock,
  X,
} from 'lucide-react';
import { UserProfile } from '../types';

interface SidebarProps {
  currentTab: string;
  onTabChange: (tabId: string) => void;
  currentUser: UserProfile;
  collapsed: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onToggleCollapse: () => void;
  onSwitchFacultyClick: () => void;
  onHomeClick?: () => void;
  onAdminClick?: () => void;
  onAdminLogout?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onTabChange,
  currentUser,
  collapsed,
  mobileOpen = false,
  onCloseMobile,
  onToggleCollapse,
  onSwitchFacultyClick,
  onHomeClick,
  onAdminClick,
  onAdminLogout,
}) => {
  const allMenuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'faculty'] },
    { id: 'daily', label: 'Daily View', icon: CalendarDays, roles: ['admin', 'faculty'] },
    { id: 'timetable', label: 'Master Timetable', icon: BookOpenCheck, roles: ['admin', 'faculty'] },
    { id: 'faculty-view', label: 'Faculty View', icon: Users, roles: ['admin', 'faculty'] },
    { id: 'class-id', label: 'Class ID Alloc.', icon: KeyRound, roles: ['admin', 'faculty'] },
    { id: 'drive', label: 'Drive & Hub', icon: FolderKanban, roles: ['admin', 'faculty'] },
    { id: 'poster', label: 'Poster Studio', icon: Image, roles: ['admin'] },
    { id: 'schedule', label: 'Schedule Editor', icon: CalendarPlus, roles: ['admin'] },
    { id: 'backup', label: 'Backup Center', icon: CloudCog, roles: ['admin'] },
    { id: 'settings', label: 'Settings', icon: Settings, roles: ['admin'] },
  ];

  const filteredMenuItems = allMenuItems.filter(item => item.roles.includes(currentUser.role));

  const handleSelectTab = (id: string) => {
    onTabChange(id);
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <>
      {mobileOpen && onCloseMobile && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`
          fixed left-0 top-0 bottom-0 z-40
          ${collapsed ? 'md:w-20 w-[272px] max-w-[85vw]' : 'w-[272px] max-w-[85vw] md:w-64'}
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
          bg-white dark:bg-[#0e1420]
          border-r border-slate-200 dark:border-slate-800
          flex flex-col justify-between
          transition-transform duration-200 ease-in-out
        `}
        aria-label="Sidebar navigation"
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Top Branding Section */}
          <div
            className={`h-16 flex-shrink-0 ${
              collapsed ? 'md:px-2 md:justify-center px-3 justify-between' : 'px-3 justify-between'
            } flex items-center border-b border-slate-200 dark:border-slate-800`}
          >
            <div className="flex items-center overflow-hidden min-w-0">
              {(!collapsed || mobileOpen) && (
                <div className="inline-flex items-center flex-shrink-0 dark:bg-[#ffffff] dark:px-2.5 dark:py-1 dark:rounded-lg">
                  <img
                    src="/assets/logo.png"
                    alt="Narayana Prodigy"
                    className="h-[34px] w-auto object-contain block"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-1">
              {onCloseMobile && (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  aria-label="Close sidebar"
                >
                  <X size={18} />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden md:inline-flex p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              >
                {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
              </button>
            </div>
          </div>

          {/* Active Profile Banner */}
          <div className="p-2.5 mx-2 my-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-2.5 flex-shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#0072BC]/15 text-[#005792] dark:text-sky-400 border border-[#0072BC]/30 flex items-center justify-center font-bold text-xs flex-shrink-0">
              {currentUser.initials || currentUser.name.slice(0, 2).toUpperCase()}
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="overflow-hidden min-w-0">
                <div className="font-grotesk font-bold text-xs text-slate-900 dark:text-white truncate">
                  {currentUser.name}
                </div>
                <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                  <ShieldCheck
                    size={11}
                    className={currentUser.role === 'admin' ? 'text-[#0072BC] dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}
                  />
                  <span className="uppercase font-semibold tracking-wider truncate">
                    {currentUser.role === 'admin' ? 'Administrator' : `${currentUser.subject || 'Faculty'} · Read-Only`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Items (Scrollable, all 10 nav tabs preserved) */}
          <nav className="px-2 space-y-1 mt-1 overflow-y-auto flex-1 pb-2">
            {filteredMenuItems.map(item => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`
                    w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-xl
                    font-grotesk text-xs tracking-wide transition cursor-pointer
                    ${
                      isActive
                        ? 'bg-[#0072BC]/10 dark:bg-[#0072BC]/25 text-[#005792] dark:text-white border-l-2 border-[#0072BC] font-bold'
                        : 'text-slate-700 dark:text-slate-300 hover:text-[#005792] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 font-medium'
                    }
                  `}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon
                    size={16}
                    className={isActive ? 'text-[#0072BC] dark:text-sky-400 flex-shrink-0' : 'text-slate-500 dark:text-slate-400 flex-shrink-0'}
                  />
                  {(!collapsed || mobileOpen) && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Actions (Switch Faculty + Admin Sign In/Out + Landing Page preserved) */}
        <div className="p-2 pb-safe border-t border-slate-200 dark:border-slate-800 space-y-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              if (onCloseMobile) onCloseMobile();
              onSwitchFacultyClick();
            }}
            className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/10 dark:hover:bg-sky-500/20 border border-sky-200 dark:border-sky-500/25 text-[#005792] dark:text-sky-300 transition font-grotesk text-xs font-bold cursor-pointer"
            title={collapsed ? 'Switch Faculty Profile' : undefined}
          >
            <Users size={15} className="flex-shrink-0" />
            {(!collapsed || mobileOpen) && <span>Switch Faculty</span>}
          </button>

          {currentUser.role === 'admin' ? (
            onAdminLogout && (
              <button
                type="button"
                onClick={onAdminLogout}
                className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300 transition font-grotesk text-xs font-bold cursor-pointer"
                title={collapsed ? 'Sign Out Admin' : undefined}
              >
                <LogOut size={15} className="flex-shrink-0" />
                {(!collapsed || mobileOpen) && <span>Sign Out Admin</span>}
              </button>
            )
          ) : (
            onAdminClick && (
              <button
                type="button"
                onClick={() => {
                  if (onCloseMobile) onCloseMobile();
                  onAdminClick();
                }}
                className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition font-grotesk text-xs font-bold cursor-pointer"
                title={collapsed ? 'Admin Login' : undefined}
              >
                <Lock size={15} className="flex-shrink-0 text-[#0072BC] dark:text-sky-400" />
                {(!collapsed || mobileOpen) && <span>Admin Login</span>}
              </button>
            )
          )}

          {onHomeClick && (
            <button
              type="button"
              onClick={() => {
                if (onCloseMobile) onCloseMobile();
                onHomeClick();
              }}
              className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition font-grotesk text-xs font-semibold cursor-pointer"
              title={collapsed ? 'Landing Page' : undefined}
            >
              <Home size={15} className="text-[#F37021] dark:text-orange-400 flex-shrink-0" />
              {(!collapsed || mobileOpen) && <span>Landing Page</span>}
            </button>
          )}
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
