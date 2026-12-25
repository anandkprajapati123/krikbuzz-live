import { createHash, randomBytes } from 'node:crypto';
import { parse } from 'cookie';
import { BrowserSession, User } from './models/index.js';

const lifetime = 24 * 60 * 60 * 1000;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const profile = (user) => ({ id: user.id, name: user.name, email: user.email, role: user.role });

export function browserSessions(secure = process.env.NODE_ENV === 'production') {
  const name = secure ? '__Host-krikbuzz' : 'krikbuzz_dev';
  const options = { httpOnly: true, secure, sameSite: 'strict', path: '/' };

  // The app and API share an origin. Cross-site forms cannot set this header.
  function sameOrigin(req, res, next) {
    const site = req.get('Sec-Fetch-Site');
    if (req.get('X-Krikbuzz-Client') !== 'web' || (site && site !== 'same-origin'))
      return res.status(403).json({ error: 'Use the match centre to manage your session.' });
    next();
  }
  function key(req) {
    const raw = parse(req.headers.cookie || '')[name];
    return raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? digest(raw) : null;
  }
  async function current(req) {
    const id = key(req);
    if (!id) return null;
    // Mongo's TTL monitor deletes asynchronously. Enforce the expiry on every read.
    const row = await BrowserSession.findOne({ _id: id, expiresAt: { $gt: new Date() } }).lean();
    if (!row) return null;
    const user = await User.findById(row.userId);
    if (!user || row.expiresAt.getTime() <= Date.now()) return null;
    return { user, expiresAt: row.expiresAt };
  }
  function view(user, expiresAt) {
    return { user: profile(user), remainingMs: Math.max(0, expiresAt.getTime() - Date.now()) };
  }
  async function begin(req, res, user) {
    const previous = key(req);
    const raw = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + lifetime);
    if (previous) await BrowserSession.deleteOne({ _id: previous });
    await BrowserSession.create({ _id: digest(raw), userId: user._id, expiresAt });
    res.cookie(name, raw, { ...options, maxAge: lifetime });
    return res.json(view(user, expiresAt));
  }
  async function restore(req, res) {
    const row = await current(req);
    return res.json(row ? view(row.user, row.expiresAt) : { user: null });
  }
  async function logout(req, res) {
    const id = key(req);
    if (id) await BrowserSession.deleteOne({ _id: id });
    res.clearCookie(name, options);
    return res.json({ user: null });
  }
  async function requireBrowser(req, res, next) {
    const row = await current(req);
    // A stale tab must never submit a prediction or chat as a different account.
    if (!row || row.user.id !== req.get('X-Krikbuzz-User'))
      return res.status(401).json({ error: 'Session changed. Please check your account.' });
    req.user = row.user;
    next();
  }
  return { sameOrigin, begin, restore, logout, requireBrowser };
}
