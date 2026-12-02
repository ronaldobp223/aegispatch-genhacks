export const cases = {
  workshop: {
    title: 'Workshop API',
    caption: 'Review an Express app',
    filename: 'workshop.ts',
    source: `import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '8mb' }));
app.use(express.static('public', { dotfiles: 'allow' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/notes', (req, res) => {
  const { title } = req.body;
  res.status(201).json({ title });
});
`,
  },
  configured: {
    title: 'Configured API',
    caption: 'Compare explicit defaults',
    filename: 'configured.ts',
    source: `import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors({ origin: 'https://dashboard.example.com' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.static('public', { dotfiles: 'ignore' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});
`,
  },
  custom: {
    title: 'Paste source',
    caption: 'Review your JS or TS',
    filename: 'custom.ts',
    source: '',
  },
} as const;

export type CaseId = keyof typeof cases;
