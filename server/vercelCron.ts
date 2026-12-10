import { createApiHandlers } from './apiHandlers.ts';

const handlers = createApiHandlers();

export default async function handler(req: any, res: any) {
  return handlers.cronDailyBackup(req, res);
}
