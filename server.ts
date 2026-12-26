import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface DebriefPayload {
  mode: 'lights' | 'reflex' | 'shift';
  tier: string;
  primaryMetric: string;
  percentile: number;
  metrics: Record<string, string | number | boolean | number[]>;
}

function isValidPayload(body: unknown): body is DebriefPayload {
  if (!body || typeof body !== 'object') return false;
  const b = body as Partial<DebriefPayload>;
  if (b.mode !== 'lights' && b.mode !== 'reflex' && b.mode !== 'shift') return false;
  if (typeof b.tier !== 'string' || b.tier.length === 0 || b.tier.length > 60) return false;
  if (typeof b.primaryMetric !== 'string' || b.primaryMetric.length === 0 || b.primaryMetric.length > 60) return false;
  if (typeof b.percentile !== 'number' || !Number.isFinite(b.percentile)) return false;
  if (!b.metrics || typeof b.metrics !== 'object') return false;
  return true;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/engineer-debrief', async (req, res) => {
    if (!isValidPayload(req.body)) {
      res.status(400).json({ error: 'Invalid telemetry payload.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Race engineer radio unavailable. GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const { mode, tier, primaryMetric, percentile, metrics } = req.body;
    const modeName =
      mode === 'lights'
        ? 'Lights Out (5-light F1 start reaction test)'
        : mode === 'reflex'
          ? 'Track Reflex (60s shrinking apex target grid)'
          : 'Shift Master (Gear 1 to 8 RPM sweet-spot timing)';

    const summaryLines = [
      `Mode: ${modeName}`,
      `Rank Tier: ${tier}`,
      `Headline Result: ${primaryMetric}`,
      `Estimated Percentile: Top ${Math.max(1, Math.round(100 - percentile))}% (${percentile.toFixed(1)}th percentile)`,
      `Raw Telemetry: ${JSON.stringify(metrics)}`,
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a sharp, calm Formula 1 race engineer on pit wall radio analyzing a driver\'s real reflex telemetry after a stint. Be specific to the exact numbers provided, concise, encouraging yet demanding, and never cheesy or bloated. Keep radioCall under 14 words, diagnosis under 28 words, and nextDrill under 24 words. FocusTag must be 2 to 3 words in plain title case (e.g. "Clutch Release", "Peripheral Scan", "Short Shifting").',
        input: `Deliver a post-run pit wall debrief for this telemetry:\n${summaryLines}`,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              radioCall: {
                type: 'string',
                description: 'Short, punchy pit-wall radio opener referencing the exact result.',
              },
              diagnosis: {
                type: 'string',
                description: 'Specific technical takeaway from the reaction splits, accuracy, or shift deltas.',
              },
              nextDrill: {
                type: 'string',
                description: 'One concrete adjustment to try on the next run.',
              },
              focusTag: {
                type: 'string',
                description: 'Short 2-3 word focus area label.',
              },
            },
            required: ['radioCall', 'diagnosis', 'nextDrill', 'focusTag'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response from race engineer service.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstream error';
      const status =
        message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
            ? 429
            : 502;
      res.status(status).json({
        error:
          status === 403
            ? 'Check GEMINI_API_KEY in Settings > Secrets.'
            : status === 429
              ? 'Rate limit reached. Try the radio debrief again shortly.'
              : 'Could not reach the race engineer service. Please retry.',
      });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname);
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`APEX REFLEX server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
