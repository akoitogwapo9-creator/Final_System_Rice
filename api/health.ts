export default function handler(req: any, res: any) {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    geminiConfigured: !!process.env.GEMINI_API_KEY,
    textsConfigured: !!process.env.TEXTBEE_API_KEY?.trim(),
    environment: 'vercel-serverless'
  });
}
