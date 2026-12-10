import { createApiHandlers, type ApiRequest, type ApiResponse } from '../server/apiHandlers.ts';

const handlers = createApiHandlers();

const ROUTE_MAP: Record<string, (req: ApiRequest, res: ApiResponse) => Promise<any>> = {
  'health': handlers.health,
  'auth/login': handlers.authLogin,
  'auth/logout': handlers.authLogout,
  'auth/session': handlers.authSession,
  'auth/change-password': handlers.authChangePassword,
  'public/bootstrap': handlers.publicBootstrap,
  'public/timetable': handlers.publicTimetable,
  'admin/bootstrap': handlers.adminBootstrap,
  'admin/classes': handlers.adminClasses,
  'admin/batches': handlers.adminBatches,
  'admin/faculty': handlers.adminFaculty,
  'admin/settings': handlers.adminSettings,
  'admin/backups': handlers.adminBackups,
  'cron/daily-backup': handlers.cronDailyBackup,
  'ai/daily-brief': handlers.aiDailyBrief,
};

export function resolveApiRouteKey(req: ApiRequest): string {
  const qRoute = req.query?.__route;
  if (typeof qRoute === 'string' && qRoute.trim()) {
    return qRoute.replace(/^\/+|\/+$/g, '');
  }
  if (Array.isArray(qRoute) && qRoute.length > 0) {
    return qRoute.join('/').replace(/^\/+|\/+$/g, '');
  }
  const rawUrl = req.url || '';
  const pathname = rawUrl.split('?')[0] || '';
  if (pathname.startsWith('/api/')) {
    return pathname.slice('/api/'.length).replace(/^\/+|\/+$/g, '');
  }
  return pathname.replace(/^\/+|\/+$/g, '');
}

export function createConsolidatedApiHandler(
  customHandlers: ReturnType<typeof createApiHandlers> = handlers
) {
  const map: Record<string, (req: ApiRequest, res: ApiResponse) => Promise<any>> = {
    'health': customHandlers.health,
    'auth/login': customHandlers.authLogin,
    'auth/logout': customHandlers.authLogout,
    'auth/session': customHandlers.authSession,
    'auth/change-password': customHandlers.authChangePassword,
    'public/bootstrap': customHandlers.publicBootstrap,
    'public/timetable': customHandlers.publicTimetable,
    'admin/bootstrap': customHandlers.adminBootstrap,
    'admin/classes': customHandlers.adminClasses,
    'admin/batches': customHandlers.adminBatches,
    'admin/faculty': customHandlers.adminFaculty,
    'admin/settings': customHandlers.adminSettings,
    'admin/backups': customHandlers.adminBackups,
    'cron/daily-backup': customHandlers.cronDailyBackup,
    'ai/daily-brief': customHandlers.aiDailyBrief,
  };

  return async function apiRouterHandler(req: ApiRequest, res: ApiResponse) {
    const routeKey = resolveApiRouteKey(req);
    const fn = map[routeKey];
    if (!fn) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      const payload = JSON.stringify({
        success: false,
        error: `API endpoint not found: /api/${routeKey}`,
      });
      if (typeof res.status === 'function' && typeof res.json === 'function') {
        return res.status(404).json(JSON.parse(payload));
      }
      res.statusCode = 404;
      return res.end(payload);
    }
    return fn(req, res);
  };
}

export default createConsolidatedApiHandler(handlers);
