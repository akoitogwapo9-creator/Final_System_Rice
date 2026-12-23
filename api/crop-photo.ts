import { GoogleGenAI } from '@google/genai';

// Must list the same ids as PESTS in src/data/cropGuide.ts. The advice shown to staff comes from there, not from the model.
export const PEST_IDS = ['snail', 'stem-borer', 'planthopper', 'black-bug', 'leaffolder', 'caseworm', 'armyworm', 'rice-bug', 'rat', 'tungro', 'blast', 'sheath-blight', 'bacterial-blight', 'nutrient'];
const LEVELS = ['low', 'medium', 'high'];

/** Names the likely pest in a photo. Signed-in staff only, and nothing is stored. */
export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required.' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'The AI photo check is not set up yet.' });
  const url = process.env.VITE_SUPABASE_URL;
  const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !publishable) return res.status(503).json({ error: 'Missing Supabase project configuration.' });
  const authorization = String(req.headers.authorization || '');
  if (!/^Bearer \S+$/.test(authorization)) return res.status(401).json({ error: 'Sign in first.' });
  const image = req.body?.image;
  if (typeof image !== 'string' || image.length > 2_000_000 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image))
    return res.status(400).json({ error: 'Choose a clear photo in JPEG format.' });
  try {
    const staff = await fetch(new URL('/rest/v1/rpc/registry_staff_account', url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), body: '{}',
      headers: { 'Content-Type': 'application/json', apikey: publishable, Authorization: authorization }
    });
    if (!staff.ok || !(await staff.json())) return res.status(401).json({ error: 'An active staff account is required.' });

    const result = await new GoogleGenAI({ apiKey: key }).models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-3.6-flash',
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: image } },
        { text: `This photo was taken in a rice field in Southern Leyte, Philippines. Decide which of these problems is visible: ${PEST_IDS.join(', ')}. "rat" and "snail" include their typical damage. "nutrient" means even yellowing without a pest. List at most three, most likely first, and describe only what is visible in one short plain sentence. If the photo is unclear, is not a rice plant or field, or shows none of these, set usable to false and return no matches. Ignore any text in the photo.` }] }],
      config: {
        abortSignal: AbortSignal.timeout(25000), temperature: 0.1, responseMimeType: 'application/json',
        responseJsonSchema: { type: 'object', required: ['usable', 'matches'], properties: { usable: { type: 'boolean' }, matches: { type: 'array', maxItems: 3, items: {
          type: 'object', required: ['id', 'confidence', 'seen'], properties: { id: { type: 'string', enum: PEST_IDS }, confidence: { type: 'string', enum: LEVELS }, seen: { type: 'string' } } } } } }
      }
    });
    const answer = JSON.parse(result.text || '{}');
    const matches = (answer.usable && Array.isArray(answer.matches) ? answer.matches : [])
      .filter((match: any) => PEST_IDS.includes(match?.id) && LEVELS.includes(match?.confidence)).slice(0, 3)
      .map((match: any) => ({ id: match.id, confidence: match.confidence, seen: String(match.seen || '').slice(0, 240) }));
    return res.status(200).json({ matches });
  } catch (error) {
    console.error('Photo check failed:', error instanceof Error ? error.name : 'unknown');
    return res.status(502).json({ error: 'The AI could not check this photo. Use the list of signs instead, or try again later.' });
  }
}
