import type {
  BatchFolder,
  ClassSession,
  Faculty,
  PortalSettings,
  PreRestoreBackupSlot,
  RollingBackupSlot,
  UserProfile,
} from '../types';
import type { MonthOption, WeekOption } from '../utils/weekUtils';

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const method = (init.method || 'GET').toUpperCase();
  const attemptFetch = () =>
    fetch(url, {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });

  let res = await attemptFetch();
  let contentType = res.headers.get('content-type') || '';

  if (method === 'GET' && !contentType.includes('application/json')) {
    await new Promise(resolve => setTimeout(resolve, 400));
    res = await attemptFetch();
    contentType = res.headers.get('content-type') || '';
  }

  if (!contentType.includes('application/json')) {
    const snippet = (await res.text()).slice(0, 140);
    throw new ApiError(
      `Server returned unexpected non-JSON response (${res.status}): ${snippet}`,
      res.status
    );
  }

  const data = await res.json();
  if (!res.ok || data?.success === false) {
    throw new ApiError(
      data?.error || `Request failed with status ${res.status}`,
      res.status,
      data
    );
  }

  return data as T;
}

export interface SessionResponse {
  authenticated: boolean;
  role: 'admin' | null;
  user: UserProfile | null;
}

export interface PublicBootstrapResponse {
  success: true;
  facultyList: Faculty[];
  batches: BatchFolder[];
  availableMonths: MonthOption[];
  currentIST: {
    todayISO: string;
    owningMonth: string;
    week: WeekOption;
  };
}

export interface PublicTimetableResponse {
  success: true;
  faculty: Faculty;
  classes: ClassSession[];
  batches: BatchFolder[];
  allBatches: BatchFolder[];
  availableMonths: MonthOption[];
  currentIST: {
    todayISO: string;
    owningMonth: string;
    week: WeekOption;
  };
}

export interface AdminBootstrapResponse {
  success: true;
  classes: ClassSession[];
  facultyList: Faculty[];
  batches: BatchFolder[];
  settings: PortalSettings;
  rollingBackups?: RollingBackupSlot[];
  preRestoreBackups?: PreRestoreBackupSlot[];
  availableMonths: MonthOption[];
  currentIST: {
    todayISO: string;
    owningMonth: string;
    week: WeekOption;
  };
}

export const apiClient = {
  getSession(): Promise<SessionResponse> {
    return requestJson<SessionResponse>('/api/auth/session');
  },

  loginAdmin(password: string): Promise<{ success: true; user: UserProfile }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  logoutAdmin(): Promise<{ success: true }> {
    return requestJson('/api/auth/logout', { method: 'POST' });
  },

  changeAdminPassword(
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<{ success: true; message: string }> {
    return requestJson('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
    });
  },

  getPublicBootstrap(): Promise<PublicBootstrapResponse> {
    return requestJson('/api/public/bootstrap');
  },

  getPublicTimetable(facultyId: string): Promise<PublicTimetableResponse> {
    return requestJson(`/api/public/timetable?facultyId=${encodeURIComponent(facultyId)}`);
  },

  getAdminBootstrap(): Promise<AdminBootstrapResponse> {
    return requestJson('/api/admin/bootstrap');
  },

  saveClasses(
    classes: Partial<ClassSession>[],
    force: boolean = false
  ): Promise<{
    success: true;
    count: number;
    classes: ClassSession[];
    facultyList: Faculty[];
    batches: BatchFolder[];
    availableMonths: MonthOption[];
  }> {
    return requestJson('/api/admin/classes', {
      method: 'POST',
      body: JSON.stringify({ action: classes.length > 1 ? 'bulk' : 'add', classes, force }),
    });
  },

  updateClass(
    id: string,
    updates: Partial<ClassSession>
  ): Promise<{ success: true; classSession: ClassSession }> {
    return requestJson('/api/admin/classes', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'update', id, updates }),
    });
  },

  declareHoliday(
    dateISO: string,
    batchTarget: string,
    holidayTitle: string,
    endDateISO?: string
  ): Promise<{ success: true; classes: ClassSession[] }> {
    return requestJson('/api/admin/classes', {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'declare-holiday',
        dateISO,
        endDateISO: endDateISO || dateISO,
        batchTarget,
        holidayTitle,
      }),
    });
  },

  clearCancelledFlags(): Promise<{ success: true; updatedCount: number; classes: ClassSession[] }> {
    return requestJson('/api/admin/classes', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'clear-cancelled' }),
    });
  },

  purgeCancelledClasses(): Promise<{ success: true; deletedCount: number; classes: ClassSession[] }> {
    return requestJson('/api/admin/classes', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'purge-cancelled' }),
    });
  },

  deleteClassById(id: string): Promise<{ success: true; deletedId: string }> {
    return requestJson(`/api/admin/classes?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  deleteClassesInRange(
    weekStart: string,
    weekEnd: string
  ): Promise<{ success: true; deletedCount: number }> {
    return requestJson(
      `/api/admin/classes?weekStart=${encodeURIComponent(weekStart)}&weekEnd=${encodeURIComponent(weekEnd)}`,
      { method: 'DELETE' }
    );
  },

  saveBatch(batch: Partial<BatchFolder>): Promise<{ success: true; batch: BatchFolder; batches: BatchFolder[] }> {
    return requestJson('/api/admin/batches', {
      method: 'POST',
      body: JSON.stringify({ batch }),
    });
  },

  renameBatch(
    oldName: string,
    newName: string
  ): Promise<{ success: true; batches: BatchFolder[]; classes: ClassSession[] }> {
    return requestJson('/api/admin/batches', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'rename', oldName, newName }),
    });
  },

  deleteBatchById(id: string): Promise<{ success: true; batches: BatchFolder[] }> {
    return requestJson(`/api/admin/batches?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  addFaculty(faculty: Partial<Faculty>): Promise<{ success: true; faculty: Faculty; facultyList: Faculty[] }> {
    return requestJson('/api/admin/faculty', {
      method: 'POST',
      body: JSON.stringify({ faculty }),
    });
  },

  updateFaculty(
    id: string,
    updates: Partial<Faculty>
  ): Promise<{ success: true; faculty: Faculty; facultyList: Faculty[] }> {
    return requestJson('/api/admin/faculty', {
      method: 'PATCH',
      body: JSON.stringify({ id, updates }),
    });
  },

  deleteFaculty(id: string): Promise<{ success: true; facultyList: Faculty[] }> {
    return requestJson(`/api/admin/faculty?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  saveSettings(settings: PortalSettings): Promise<{ success: true; settings: PortalSettings }> {
    return requestJson('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    });
  },

  getBackups(): Promise<{
    success: true;
    rollingBackups: RollingBackupSlot[];
    preRestoreBackups: PreRestoreBackupSlot[];
  }> {
    return requestJson('/api/admin/backups');
  },

  triggerBackup(): Promise<{
    success: true;
    slot: RollingBackupSlot;
    rollingBackups: RollingBackupSlot[];
    preRestoreBackups: PreRestoreBackupSlot[];
  }> {
    return requestJson('/api/admin/backups', {
      method: 'POST',
      body: JSON.stringify({ action: 'trigger' }),
    });
  },

  restoreBackup(
    classes: Partial<ClassSession>[],
    reason: string = 'Backup Snapshot Restore'
  ): Promise<{
    success: true;
    restoredCount: number;
    preRestoreBackup: PreRestoreBackupSlot;
    classes: ClassSession[];
    facultyList: Faculty[];
    batches: BatchFolder[];
    rollingBackups: RollingBackupSlot[];
    preRestoreBackups: PreRestoreBackupSlot[];
    availableMonths: MonthOption[];
  }> {
    return requestJson('/api/admin/backups', {
      method: 'POST',
      body: JSON.stringify({ action: 'restore', confirm: true, classes, reason }),
    });
  },

  restorePreRestoreBackup(id: string): Promise<{
    success: true;
    restoredCount: number;
    preRestoreBackup: PreRestoreBackupSlot;
    classes: ClassSession[];
    facultyList: Faculty[];
    batches: BatchFolder[];
    rollingBackups: RollingBackupSlot[];
    preRestoreBackups: PreRestoreBackupSlot[];
    availableMonths: MonthOption[];
  }> {
    return requestJson('/api/admin/backups', {
      method: 'POST',
      body: JSON.stringify({ action: 'restore-pre', confirm: true, id }),
    });
  },
};
