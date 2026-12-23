import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { join } from 'node:path';
import { createApp } from './app.ts';
import { Db } from './db.ts';
import { dropRoot } from './privileges.ts';
import { Notifier } from './reminder.ts';

const port = Number(process.env.PORT || 8080);
const dataDir = process.env.DATA_DIR || './data';
dropRoot(dataDir);
const db = new Db(join(dataDir, 'tracker.db'));
const notifier = new Notifier(db);
const app = createApp(db, notifier, process.env.APP_PASSWORD);

app.use(
  '*',
  serveStatic({
    root: './dist',
    onFound: (path, c) => {
      // Vite hängt an Dateien in /assets einen Hash, alles andere muss nach einem Update frisch sein.
      c.header('Cache-Control', path.includes('assets') ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }),
);

const timer = notifier.start();
const server = serve({ fetch: app.fetch, port }, () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  console.log(`Tracker läuft auf Port ${port}, Zeitzone ${zone}`);
});

function stop() {
  clearInterval(timer);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
