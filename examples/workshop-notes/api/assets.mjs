import express from 'express';
import { fileURLToPath } from 'node:url';

const app = express();
const directory = fileURLToPath(new URL('../public/', import.meta.url));

app.use(express.static(directory, { dotfiles: 'allow' }));

app.get('/status', (_request, response) => {
  response.json({ staticFiles: 'ready' });
});

export default app;
