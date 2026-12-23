import { chownSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Der Container startet als root, weil die Tailscale-Einbindung von Unraid das braucht.
 * Die App selbst läuft danach als PUID/PGID, bei Unraid also als nobody:users.
 */
export function dropRoot(dataDir: string) {
  const uid = Number(process.env.PUID);
  const gid = Number(process.env.PGID);
  if (process.getuid?.() !== 0 || !uid || !gid) return;
  mkdirSync(dataDir, { recursive: true });
  chownSync(dataDir, uid, gid);
  for (const f of readdirSync(dataDir)) if (f.startsWith('tracker.db')) chownSync(join(dataDir, f), uid, gid);
  process.setgroups!([gid]);
  process.setgid!(gid);
  process.setuid!(uid);
}
