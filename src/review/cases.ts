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
  legacyRouter: {
    title: 'Legacy Router (CJS)',
    caption: 'CommonJS, session & manual check',
    filename: 'routes/portal.cjs',
    source: `const express = require('express');
const cors = require('cors');
const session = require('express-session');

const router = express.Router();

router.use('/portal', cors({ origin: true, credentials: true }));
router.use(session({ secret: process.env.SESSION_SECRET, cookie: { httpOnly: false, sameSite: 'lax' } }));
router.use(express.urlencoded({ extended: true, limit: '12mb' }));
router.use('/downloads', express.static('exports', { dotfiles: process.env.DOTFILE_POLICY }));

router.post('/portal/login', (req, res) => {
  res.json({ user: req.body.username });
});

module.exports = router;
`,
  },
  configured: {
    title: 'Configured API',
    caption: 'Clean baseline (try 64 KB budget)',
    filename: 'configured.ts',
    source: `import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors({ origin: 'https://dashboard.example.com' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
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
