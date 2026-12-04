import express from 'express';
import cors from 'cors';
import assetApp from './assets.mjs';

const app = express();
const notes = [{ id: 1, title: 'Review release checklist' }];

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));
app.use('/assets', assetApp);

app.get('/health', (_request, response) => {
  response.json({ status: 'ready' });
});

app.get('/notes', (_request, response) => {
  response.json({ notes });
});

app.post('/notes', (request, response) => {
  const title = request.body?.title;
  if (typeof title !== 'string' || title.trim().length === 0 || title.length > 120) {
    response.status(400).json({ error: 'Provide a title from 1 to 120 characters.' });
    return;
  }
  const note = { id: notes.length + 1, title: title.trim() };
  notes.push(note);
  response.status(201).json(note);
});

export default app;
