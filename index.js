import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { registerSockets } from './game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'client', 'dist');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CORS_ORIGIN || false }, pingInterval: 10000, pingTimeout: 15000 });

app.get('/health', (_q, res) => res.json({ ok: true }));
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h' }));
  app.get('*', (_q, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('*', (_q, res) => res.status(503).send('Client not built yet. Run: npm install'));
}
registerSockets(io);
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log(`MIMICVERSE running on port ${PORT}`));
