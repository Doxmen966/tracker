import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Db } from './db.ts';

const derive = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const sha = (s: string) => createHash('sha256').update(s).digest();

export const SESSION_SECONDS = 400 * 24 * 3600; // Obergrenze für Cookies in Chrome

/**
 * Ein Nutzer, ein Passwort. Es kommt entweder aus APP_PASSWORD oder wird beim ersten Öffnen gesetzt.
 * APP_PASSWORD hat Vorrang und ist damit auch der Weg zurück, wenn man das Passwort vergessen hat.
 */
export class Auth {
  private failures: number[] = [];
  private db: Db;
  readonly envPassword: string | undefined;

  constructor(db: Db, envPassword?: string) {
    this.db = db;
    this.envPassword = envPassword || undefined;
    // Ein geändertes APP_PASSWORD meldet alle Geräte ab.
    const mark = this.envPassword ? sha(this.envPassword).toString('hex') : null;
    const old = db.get<string | null>('envPasswordMark') ?? null;
    if (mark !== old) {
      if (mark) db.removeAllSessions();
      db.set('envPasswordMark', mark);
    }
  }

  get configured() {
    return !!this.envPassword || !!this.db.get('password');
  }

  async setPassword(pw: string) {
    const salt = randomBytes(16);
    const hash = await derive(pw, salt, 32);
    this.db.set('password', { salt: salt.toString('hex'), hash: hash.toString('hex') });
  }

  async verify(pw: string): Promise<boolean> {
    if (this.envPassword) return timingSafeEqual(sha(pw), sha(this.envPassword));
    const saved = this.db.get<{ salt: string; hash: string }>('password');
    if (!saved) return false;
    return timingSafeEqual(await derive(pw, Buffer.from(saved.salt, 'hex'), 32), Buffer.from(saved.hash, 'hex'));
  }

  /** Höchstens 10 Fehlversuche in 5 Minuten. */
  get blocked() {
    this.failures = this.failures.filter((t) => t > Date.now() - 5 * 60_000);
    return this.failures.length >= 10;
  }
  fail() {
    this.failures.push(Date.now());
  }

  createSession(): string {
    const token = randomBytes(32).toString('base64url');
    this.db.addSession(sha(token).toString('hex'), Date.now() + SESSION_SECONDS * 1000);
    return token;
  }
  valid(token: string | undefined) {
    return !!token && this.db.hasSession(sha(token).toString('hex'));
  }
  destroy(token: string | undefined) {
    if (token) this.db.removeSession(sha(token).toString('hex'));
  }
}
