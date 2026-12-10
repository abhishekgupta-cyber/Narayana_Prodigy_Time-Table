import { GoogleGenAI, Type } from '@google/genai';

const briefCache = new Map<string, { timestamp: number; data: any; source: string }>();
const CACHE_TTL_MS = 60 * 60 * 1000;

export async function generateDailyBriefData(
  body: Record<string, any>,
  env: Record<string, string | undefined> = process.env
): Promise<{ success: true; source: string; data: any }> {
  const { facultyName, role, day, activeClasses, notices, pendingNotesCount } = body || {};
  const cacheKey = `${facultyName || 'educator'}-${day || 'today'}-${Array.isArray(activeClasses) ? activeClasses.length : 0}`;

  const cached = briefCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return { success: true, source: cached.source, data: cached.data };
  }

  const fallbackBrief = {
    headline: `Active Focus: ${day || 'Today'} Academic Deliverables & Olympiad Prep`,
    summary: `${facultyName || 'Educator'}, you have ${Array.isArray(activeClasses) ? activeClasses.length : 0} scheduled session(s) active for ${day || 'today'}. Classroom logistics and batch resources are ready.`,
    priorityActions: [
      `Verify lecture presentation materials and problem sheets before session start.`,
      Number(pendingNotesCount) > 0
        ? `Upload pending lecture notes (${pendingNotesCount} pending) to respective Google Drive batch folders.`
        : `Confirm solved class handouts are synced with batch folders.`,
      `Cross-check meeting link 10 minutes prior to lecture.`,
      `Review student doubt submissions for upcoming sessions.`,
    ],
    urgentNotices:
      Array.isArray(notices) && notices.length > 0
        ? notices.slice(0, 2).map((n: any) => `${n.title} [${n.category}]`)
        : ['Ensure timely uploading of DPPs and solved handouts in Google Drive batch folders.'],
    resourceRequirements: [
      `Olympiad Handouts & Chapterwise DPP sheets for active batches.`,
      `Standard Formula Reference sheets linked in Narayana Drive Hub.`,
    ],
    educatorTip: 'Excellence is achieved through disciplined problem-solving and proactive student engagement.',
  };

  try {
    const apiKey = (env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      briefCache.set(cacheKey, { timestamp: Date.now(), data: fallbackBrief, source: 'fallback' });
      return { success: true, source: 'fallback', data: fallbackBrief };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const classSummary =
      Array.isArray(activeClasses) && activeClasses.length > 0
        ? activeClasses
            .map(
              (c: any) =>
                `- [${c.day || day}] ${c.batchName} (${c.subject}) with ${c.facultyName || 'Faculty'} at ${c.startTime} - ${c.endTime} in Room ${c.roomNo} | Status: ${c.isCancelled ? 'CANCELLED' : c.notesStatus}`
            )
            .join('\n')
        : 'No classes scheduled for this day';

    const noticeSummary =
      Array.isArray(notices) && notices.length > 0
        ? notices.map((n: any) => `- [${n.category}] ${n.title} (${n.date})`).join('\n')
        : 'No urgent notices today';

    const prompt = `You are the Academic Director for "Narayana Prodigy", a coaching institute for Olympiads and competitive exams.
Generate a concise "Daily Brief" for ${facultyName || 'Faculty'} (${role === 'admin' ? 'Administrator' : 'Faculty Member'}) for ${day || 'today'}.
Scheduled Sessions:
${classSummary}
Circulars & Notices:
${noticeSummary}
Pending Notes: ${pendingNotesCount || 0}
Return structured JSON matching the schema.`;

    const generatePromise = ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            summary: { type: Type.STRING },
            priorityActions: { type: Type.ARRAY, items: { type: Type.STRING } },
            urgentNotices: { type: Type.ARRAY, items: { type: Type.STRING } },
            resourceRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
            educatorTip: { type: Type.STRING },
          },
          required: ['headline', 'summary', 'priorityActions', 'urgentNotices', 'resourceRequirements', 'educatorTip'],
        },
      },
    });

    const timeoutPromise = new Promise<null>(resolve => setTimeout(() => resolve(null), 5000));
    const response: any = await Promise.race([generatePromise, timeoutPromise]);

    if (response && response.text) {
      const briefData = JSON.parse(response.text.trim());
      briefCache.set(cacheKey, { timestamp: Date.now(), data: briefData, source: 'gemini' });
      return { success: true, source: 'gemini', data: briefData };
    }

    briefCache.set(cacheKey, { timestamp: Date.now(), data: fallbackBrief, source: 'fallback' });
    return { success: true, source: 'fallback', data: fallbackBrief };
  } catch {
    briefCache.set(cacheKey, { timestamp: Date.now(), data: fallbackBrief, source: 'smart-fallback' });
    return { success: true, source: 'smart-fallback', data: fallbackBrief };
  }
}
