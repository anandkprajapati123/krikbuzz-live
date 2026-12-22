import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {User} from './models/index.js';

export function auth(secret) {
  const router = Router();
  router.use(rateLimit({windowMs: 60000, limit: 20, standardHeaders: true,
    legacyHeaders: false, message: {error: 'Too many attempts. Try again in a minute.'}}));
  function credentials(req, res, next) {
    const {email, password} = req.body ?? {};
    if (typeof email !== 'string' || email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({error: 'Use a valid email and password of 8+ characters (max 72 bytes).'});
    }
    req.email = email.trim().toLowerCase();
    next();
  }
  function session(user) {
    const token = jwt.sign({sub: user.id}, secret, {algorithm: 'HS256', expiresIn: '1d'});
    return {token, user: {id: user.id, name: user.name, email: user.email, role: user.role}};
  }
  router.post('/signup', credentials, async (req, res) => {
    const {name, password} = req.body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 60) {
      return res.status(400).json({error: 'Name must be 1 to 60 characters.'});
    }
    // Never accept a role from the signup form.
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      const user = await User.create({email: req.email, name: name.trim(), passwordHash});
      res.status(201).json(session(user));
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({error: 'Email already registered.'});
      throw error;
    }
  });
  router.post('/login', credentials, async (req, res) => {
    const user = await User.findOne({email: req.email}).select('+passwordHash');
    if (!user || !await bcrypt.compare(req.body.password, user.passwordHash)) {
      return res.status(401).json({error: 'Invalid credentials.'});
    }
    res.json(session(user));
  });
  async function requireUser(req, res, next) {
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    let claims;
    try {
      claims = jwt.verify(token, secret, {algorithms: ['HS256']});
    } catch {
      return res.status(401).json({error: 'Valid Bearer token required.'});
    }
    req.user = await User.findById(claims.sub);
    if (!req.user) return res.status(401).json({error: 'Unknown account.'});
    next();
  }
  function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') return res.status(403).json({error: 'Admin only.'});
    next();
  }
  return {router, requireUser, requireAdmin};
}
