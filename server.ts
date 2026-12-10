import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createApiHandlers, type HandlerDeps } from './server/apiHandlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, '.env.local'),
  override: !process.env.VERCEL,
  quiet: true,
});
dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

export function createApp(deps?: HandlerDeps) {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const handlers = createApiHandlers(deps);

  app.get('/healthz', (_req, res) => {
    res.status(200).send('OK');
  });

  const bindRoute =
    (handler: (req: any, res: any) => Promise<any>) =>
    (req: express.Request, res: express.Response) => {
      Promise.resolve(handler(req, res)).catch(err => {
        console.error('Unhandled API route error:', err);
        if (!res.headersSent) {
          res
            .status(500)
            .setHeader('Cache-Control', 'no-store')
            .json({ success: false, error: 'Internal server error.' });
        }
      });
    };

  app.all('/api/health', bindRoute(handlers.health));
  app.all('/api/auth/login', bindRoute(handlers.authLogin));
  app.all('/api/auth/logout', bindRoute(handlers.authLogout));
  app.all('/api/auth/session', bindRoute(handlers.authSession));
  app.all('/api/auth/change-password', bindRoute(handlers.authChangePassword));
  app.all('/api/public/bootstrap', bindRoute(handlers.publicBootstrap));
  app.all('/api/public/timetable', bindRoute(handlers.publicTimetable));
  app.all('/api/admin/bootstrap', bindRoute(handlers.adminBootstrap));
  app.all('/api/admin/classes', bindRoute(handlers.adminClasses));
  app.all('/api/admin/batches', bindRoute(handlers.adminBatches));
  app.all('/api/admin/faculty', bindRoute(handlers.adminFaculty));
  app.all('/api/admin/settings', bindRoute(handlers.adminSettings));
  app.all('/api/admin/backups', bindRoute(handlers.adminBackups));
  app.all('/api/cron/daily-backup', bindRoute(handlers.cronDailyBackup));
  app.all('/api/ai/daily-brief', bindRoute(handlers.aiDailyBrief));

  // Ensure unmatched /api/* requests never fall through to Vite SPA HTML fallback
  app.use('/api', (_req, res) => {
    res
      .status(404)
      .setHeader('Cache-Control', 'no-store')
      .json({ success: false, error: 'API endpoint not found.' });
  });

  return app;
}

export function attachStaticMiddleware(app: express.Express, distDir: string) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '365d',
      immutable: true,
    })
  );
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        } else if (filePath.endsWith('version.txt')) {
          res.setHeader('Cache-Control', 'no-store');
        }
      },
    })
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function startServer() {
  const app = createApp();
  const PORT = Number(process.env.PORT || 3000);
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    attachStaticMiddleware(app, path.join(__dirname, 'dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on port ${PORT} (production=${isProduction})`);
  });
}

// Only start HTTP server when executed directly (allows unit tests to import createApp)
const isDirectRun =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === path.resolve(__filename) ||
    process.argv[1].endsWith('server.ts'));

if (isDirectRun) {
  startServer().catch(err => {
    console.error('Failed to start server:', err);
  });
}
