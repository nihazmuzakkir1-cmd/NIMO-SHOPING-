import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  getSessionSecret,
  hashPassword,
  initDatabase,
  makeDefaultQrSvgDataUri,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  verifyPassword,
  type OrderStatus,
  type PaymentStatus,
} from './server/db.ts';

initDatabase();
const SESSION_SECRET = getSessionSecret();

export interface AuthedUser {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin' | 'delivery';
  membershipTier: string;
  membershipPlanId: number | null;
  membershipCardName: string | null;
  membershipIssuedAt: string | null;
  membershipExpiresAt: string | null;
  walletBalance: number;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
  sessionTokenHash?: string;
}

interface MembershipPlanRow {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  price: number;
  discount_pct: number;
  min_order: number;
  max_discount: number;
  validity_days: number;
  card_bg_color: string;
  card_accent_color: string;
  card_text_color: string;
  badge_label: string;
  benefits_json: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function signSessionId(sessionId: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

function verifySignedToken(token: string): string | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function createSession(res: Response, userId: number): string {
  const rawId = crypto.randomBytes(32).toString('hex');
  const signed = signSessionId(rawId);
  const tokenHash = hashToken(rawId);
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    userId,
    expires.toISOString(),
    now.toISOString()
  );

  res.setHeader(
    'Set-Cookie',
    `nimo_session=${encodeURIComponent(signed)}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=None; Partitioned`
  );
  return signed;
}

function sendAuthResponse(
  req: Request,
  res: Response,
  statusCode: number,
  userRow: Parameters<typeof sanitizeUser>[0],
  sessionToken: string
) {
  const isCapacitorClient = req.headers['x-nimo-client'] === 'capacitor';
  if (isCapacitorClient) {
    return res.status(statusCode).json({ user: sanitizeUser(userRow), sessionToken });
  }
  return res.status(statusCode).json({ user: sanitizeUser(userRow) });
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    'nimo_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
  );
}

function sanitizeUser(row: {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin' | 'delivery';
  membership_tier: string;
  membership_plan_id?: number | null;
  membership_card_name?: string | null;
  membership_issued_at?: string | null;
  membership_expires_at?: string | null;
  wallet_balance: number;
}): AuthedUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    membershipTier: row.membership_tier,
    membershipPlanId: row.membership_plan_id ?? null,
    membershipCardName: row.membership_card_name ?? null,
    membershipIssuedAt: row.membership_issued_at ?? null,
    membershipExpiresAt: row.membership_expires_at ?? null,
    walletBalance: row.wallet_balance,
  };
}

function getUserRowById(userId: number) {
  return db
    .prepare(
      'SELECT id, name, email, phone, role, membership_tier, membership_plan_id, membership_card_name, membership_issued_at, membership_expires_at, wallet_balance FROM users WHERE id = ?'
    )
    .get(userId) as
    | {
        id: number;
        name: string;
        email: string;
        phone: string;
        role: 'customer' | 'admin' | 'delivery';
        membership_tier: string;
        membership_plan_id: number | null;
        membership_card_name: string | null;
        membership_issued_at: string | null;
        membership_expires_at: string | null;
        wallet_balance: number;
      }
    | undefined;
}

function getAuthenticatedUser(req: AuthedRequest): AuthedUser | null {
  const authHeader = req.headers.authorization;
  let token: string | undefined;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies['nimo_session'];
  }
  if (!token) return null;
  const sessionId = verifySignedToken(token);
  if (!sessionId) return null;
  const tokenHash = hashToken(sessionId);
  const row = db
    .prepare(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.membership_tier, u.membership_plan_id, u.membership_card_name, u.membership_issued_at, u.membership_expires_at, u.wallet_balance, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as
    | {
        id: number;
        name: string;
        email: string;
        phone: string;
        role: 'customer' | 'admin' | 'delivery';
        membership_tier: string;
        membership_plan_id: number | null;
        membership_card_name: string | null;
        membership_issued_at: string | null;
        membership_expires_at: string | null;
        wallet_balance: number;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  req.sessionTokenHash = tokenHash;
  return sanitizeUser(row);
}

function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'NIMO-App') {
    return next();
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        return next();
      }
    } catch {
      // fall through
    }
  }
  return res.status(403).json({ error: 'Invalid request origin' });
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

function requireDelivery(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'delivery') {
    return res.status(403).json({ error: 'Delivery partner access required' });
  }
  next();
}

function parseProductRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    title: String(row.title),
    subtitle: String(row.subtitle),
    description: String(row.description),
    category: String(row.category),
    price: Number(row.price),
    mrp: Number(row.mrp),
    discountPct: Number(row.discount_pct),
    rating: Number(row.rating),
    ratingsCount: String(row.ratings_count),
    assured: Boolean(row.assured),
    images: JSON.parse(String(row.images_json)) as string[],
    colors: JSON.parse(String(row.colors_json)) as string[],
    sizes: JSON.parse(String(row.sizes_json)) as string[],
    stock: Number(row.stock),
    isDeal: Boolean(row.is_deal),
    createdAt: String(row.created_at),
  };
}

function parseMembershipPlan(row: MembershipPlanRow) {
  let benefits: string[] = [];
  try {
    benefits = JSON.parse(row.benefits_json) as string[];
  } catch {
    benefits = [];
  }
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    tagline: String(row.tagline),
    price: Number(row.price),
    discountPct: Number(row.discount_pct),
    minOrder: Number(row.min_order),
    maxDiscount: Number(row.max_discount),
    validityDays: Number(row.validity_days),
    cardBgColor: String(row.card_bg_color),
    cardAccentColor: String(row.card_accent_color),
    cardTextColor: String(row.card_text_color),
    badgeLabel: String(row.badge_label),
    benefits,
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function getUserActivePlan(userId: number): MembershipPlanRow | null {
  const u = db
    .prepare('SELECT membership_tier, membership_plan_id, membership_expires_at FROM users WHERE id = ?')
    .get(userId) as
    | { membership_tier: string; membership_plan_id: number | null; membership_expires_at: string | null }
    | undefined;
  if (!u || u.membership_tier === 'free') return null;
  if (u.membership_expires_at && new Date(u.membership_expires_at).getTime() <= Date.now()) {
    return null;
  }
  let plan: MembershipPlanRow | undefined;
  if (u.membership_plan_id) {
    plan = db
      .prepare('SELECT * FROM membership_plans WHERE id = ? AND is_active = 1')
      .get(u.membership_plan_id) as MembershipPlanRow | undefined;
  }
  if (!plan) {
    plan = db
      .prepare('SELECT * FROM membership_plans WHERE slug = ? AND is_active = 1')
      .get(u.membership_tier) as MembershipPlanRow | undefined;
  }
  return plan || null;
}

function computeMembershipDiscount(subtotal: number, plan: MembershipPlanRow | null): number {
  if (!plan || subtotal <= 0) return 0;
  if (subtotal < Number(plan.min_order)) return 0;
  const raw = Math.round((subtotal * Number(plan.discount_pct)) / 100);
  return Math.min(Number(plan.max_discount), raw);
}

function getPaymentSettingsRow() {
  return db.prepare('SELECT * FROM payment_settings WHERE id = 1').get() as Record<string, unknown>;
}

function formatPaymentSettings(row: Record<string, unknown>) {
  const safeJson = (raw: unknown, fallback: { upiId: string; label: string; note: string }) => {
    try {
      return { ...fallback, ...(JSON.parse(String(raw)) as Record<string, string>) };
    } catch {
      return fallback;
    }
  };
  return {
    merchantName: String(row.merchant_name),
    upiId: String(row.upi_id),
    qrCodeImage: String(row.qr_code_image),
    upiEnabled: Boolean(row.upi_enabled),
    qrEnabled: Boolean(row.qr_enabled),
    gpayEnabled: Boolean(row.gpay_enabled),
    gpayDetails: safeJson(row.gpay_details_json, { upiId: 'nimo.gpay@okicici', label: 'Google Pay', note: '' }),
    phonepeEnabled: Boolean(row.phonepe_enabled),
    phonepeDetails: safeJson(row.phonepe_details_json, { upiId: 'nimo.phonepe@ybl', label: 'PhonePe', note: '' }),
    paytmEnabled: Boolean(row.paytm_enabled),
    paytmDetails: safeJson(row.paytm_details_json, { upiId: 'nimo.paytm@paytm', label: 'Paytm', note: '' }),
    walletEnabled: Boolean(row.wallet_enabled),
    codEnabled: Boolean(row.cod_enabled),
    instructions: String(row.instructions),
    requireUtr: Boolean(row.require_utr),
    minUtrLength: Number(row.min_utr_length),
    verificationMode: String(row.verification_mode) === 'gateway_or_manual' ? 'gateway_or_manual' : 'manual',
    updatedAt: String(row.updated_at),
  };
}

function safeImageUrl(url: string): string {
  const trimmed = url.trim();
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('data:image/svg+xml;') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed;
  }
  return '/src/assets/images/product_black_shirt_1797169636483.jpg';
}

function safeQrImageUrl(url: string, upiId: string, merchantName: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return makeDefaultQrSvgDataUri(upiId, merchantName);
  if (trimmed.length > 850000) return null;
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('data:image/svg+xml')) {
    const decoded = (() => {
      try {
        return decodeURIComponent(trimmed).toLowerCase();
      } catch {
        return trimmed.toLowerCase();
      }
    })();
    if (decoded.includes('<script') || decoded.includes('onerror') || decoded.includes('onload') || decoded.includes('javascript:')) {
      return null;
    }
    return trimmed;
  }
  return null;
}

function logAdminActivity(admin: AuthedUser, action: string, targetType: string, targetId: string | number | null, details: string) {
  db.prepare(`
    INSERT INTO admin_activity_logs (admin_id, admin_email, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(admin.id, admin.email, action, targetType, targetId === null ? null : String(targetId), details, new Date().toISOString());
}

function isValidUtr(utr: string, minLen = 8): boolean {
  const clean = utr.trim();
  return clean.length >= minLen && clean.length <= 32 && /^[A-Za-z0-9_-]+$/.test(clean);
}

function timingSafeMatchString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAllowedOrigin(origin: string, req: Request): boolean {
  const exactAllowed = new Set<string>([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
  ]);
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      exactAllowed.add(new URL(appUrl).origin);
    } catch {
      // ignore malformed APP_URL
    }
  }
  const extraOrigins = process.env.ALLOWED_ORIGINS?.trim();
  if (extraOrigins) {
    for (const entry of extraOrigins.split(',')) {
      const cleaned = entry.trim();
      if (!cleaned) continue;
      try {
        exactAllowed.add(new URL(cleaned).origin);
      } catch {
        // ignore invalid origin entry
      }
    }
  }
  if (exactAllowed.has(origin)) {
    return true;
  }

  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    const reqHost = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    if (reqHost && parsed.host === reqHost) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function capacitorAndAppCors(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin, req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Nimo-Client');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1.5mb' }));

  app.use('/api', capacitorAndAppCors);
  app.use('/api', csrfProtection);

  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true, service: 'nimo-api', timestamp: new Date().toISOString() });
  });

  // --- AUTH & SETUP ROUTES ---
  app.get('/api/auth/setup-status', (_req, res) => {
    const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
    const deliveryCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'delivery'").get() as { c: number }).c;
    res.json({
      adminEnvConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
      adminClaimed: adminCount > 0,
      deliveryEnvConfigured: Boolean(process.env.DELIVERY_PASSCODE && process.env.DELIVERY_PASSCODE.trim().length > 0),
      deliveryClaimed: deliveryCount > 0,
    });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.json({ user: null, cartCount: 0, wishlistCount: 0, unreadNotifications: 0 });
    }
    const cartRow = db
      .prepare('SELECT COALESCE(SUM(quantity), 0) as c FROM cart_items WHERE user_id = ?')
      .get(user.id) as { c: number };
    const wishRow = db
      .prepare('SELECT COUNT(*) as c FROM wishlist WHERE user_id = ?')
      .get(user.id) as { c: number };
    const notifRow = db
      .prepare('SELECT COUNT(*) as c FROM notifications WHERE (user_id = ? OR user_id IS NULL) AND is_read = 0')
      .get(user.id) as { c: number };

    res.json({
      user,
      cartCount: cartRow.c,
      wishlistCount: wishRow.c,
      unreadNotifications: notifRow.c,
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, phone, password } = req.body ?? {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPhone = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (cleanName.length < 2 || cleanName.length > 80) {
      return res.status(400).json({ error: 'Please enter a valid full name (2-80 chars).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    if (cleanPass.length < 6 || cleanPass.length > 128) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const exists = db
      .prepare('SELECT id FROM users WHERE email = ? OR phone = ?')
      .get(cleanEmail, cleanPhone) as { id: number } | undefined;
    if (exists) {
      return res.status(409).json({ error: 'An account with this email or mobile number already exists.' });
    }

    const now = new Date().toISOString();
    const passHash = hashPassword(cleanPass);
    const result = db
      .prepare(`
        INSERT INTO users (name, email, phone, password_hash, role, membership_tier, wallet_balance, created_at)
        VALUES (?, ?, ?, ?, 'customer', 'free', 0, ?)
      `)
      .run(cleanName, cleanEmail, cleanPhone, passHash, now);

    const userId = Number(result.lastInsertRowid);
    db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      userId,
      'Welcome to NIMO!',
      'Use code WELCOME20 on your first order for 20% instant savings.',
      'welcome',
      now
    );

    const userRow = getUserRowById(userId)!;
    const token = createSession(res, userId);
    sendAuthResponse(req, res, 201, userRow, token);
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body ?? {};
    const cleanId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
    const digitsId = typeof identifier === 'string' ? identifier.replace(/\D/g, '') : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (!cleanId || !cleanPass) {
      return res.status(400).json({ error: 'Please enter your Gmail/mobile and password.' });
    }

    const row = db
      .prepare('SELECT id, name, email, phone, password_hash, role, membership_tier, membership_plan_id, membership_card_name, membership_issued_at, membership_expires_at, wallet_balance FROM users WHERE email = ? OR phone = ?')
      .get(cleanId, digitsId || cleanId) as
      | {
          id: number;
          name: string;
          email: string;
          phone: string;
          password_hash: string;
          role: 'customer' | 'admin' | 'delivery';
          membership_tier: string;
          membership_plan_id: number | null;
          membership_card_name: string | null;
          membership_issued_at: string | null;
          membership_expires_at: string | null;
          wallet_balance: number;
        }
      | undefined;

    if (!row || !verifyPassword(cleanPass, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials. Please check your Gmail/mobile and password.' });
    }

    if (row.role !== 'customer') {
      return res.status(403).json({ error: 'Please use the dedicated Admin or Delivery login portal.' });
    }

    const token = createSession(res, row.id);
    sendAuthResponse(req, res, 200, row, token);
  });

  app.post('/api/auth/admin-setup', (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      return res.status(403).json({ error: 'Admin passcode is managed via server environment.' });
    }
    const { name, email, phone, password } = req.body ?? {};
    const cleanName = typeof name === 'string' && name.trim().length >= 2 ? name.trim() : 'NIMO Admin';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPhone = typeof phone === 'string' ? phone.replace(/\D/g, '') : '9999999999';
    const cleanPass = typeof password === 'string' ? password : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Enter a valid admin email.' });
    }
    if (cleanPass.length < 8) {
      return res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    }

    const now = new Date().toISOString();
    const passHash = hashPassword(cleanPass);

    try {
      db.exec('BEGIN IMMEDIATE');
      const count = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
      if (count > 0) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'Admin account has already been claimed.' });
      }
      const conflict = db.prepare('SELECT id FROM users WHERE email = ? OR phone = ?').get(cleanEmail, cleanPhone);
      if (conflict) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'Email or phone already in use by another account.' });
      }
      const resInsert = db
        .prepare(`
          INSERT INTO users (name, email, phone, password_hash, role, membership_tier, wallet_balance, created_at)
          VALUES (?, ?, ?, ?, 'admin', 'gold', 0, ?)
        `)
        .run(cleanName, cleanEmail, cleanPhone, passHash, now);
      const adminId = Number(resInsert.lastInsertRowid);
      db.exec('COMMIT');

      const adminRow = db
        .prepare('SELECT id, name, email, phone, role, membership_tier, wallet_balance FROM users WHERE id = ?')
        .get(adminId) as {
        id: number;
        name: string;
        email: string;
        phone: string;
        role: 'customer' | 'admin' | 'delivery';
        membership_tier: 'free' | 'silver' | 'gold';
        wallet_balance: number;
      };
      const token = createSession(res, adminId);
      sendAuthResponse(req, res, 201, adminRow, token);
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: 'Failed to initialize admin account.' });
    }
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const { identifier, password } = req.body ?? {};
    const cleanId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
    const cleanPass = typeof password === 'string' ? password : '';
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    if (!cleanPass) {
      return res.status(400).json({ error: 'Admin password/passcode is required.' });
    }

    if (envPasscode && timingSafeMatchString(cleanPass, envPasscode)) {
      let adminRow = db
        .prepare("SELECT id, name, email, phone, role, membership_tier, wallet_balance FROM users WHERE role = 'admin' LIMIT 1")
        .get() as
        | {
            id: number;
            name: string;
            email: string;
            phone: string;
            role: 'customer' | 'admin' | 'delivery';
            membership_tier: 'free' | 'silver' | 'gold';
            wallet_balance: number;
          }
        | undefined;
      if (!adminRow) {
        const now = new Date().toISOString();
        const emailToUse = cleanId && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanId) ? cleanId : 'admin@nimo.store';
        const resInsert = db
          .prepare(`
            INSERT INTO users (name, email, phone, password_hash, role, membership_tier, wallet_balance, created_at)
            VALUES ('NIMO Admin', ?, '9000000001', ?, 'admin', 'gold', 0, ?)
          `)
          .run(emailToUse, hashPassword(envPasscode), now);
        adminRow = db
          .prepare('SELECT id, name, email, phone, role, membership_tier, wallet_balance FROM users WHERE id = ?')
          .get(Number(resInsert.lastInsertRowid)) as typeof adminRow;
      }
      if (adminRow) {
        const token = createSession(res, adminRow.id);
        return sendAuthResponse(req, res, 200, adminRow, token);
      }
    }

    if (!cleanId) {
      return res.status(400).json({ error: 'Admin email and password are required.' });
    }

    const row = db
      .prepare("SELECT id, name, email, phone, password_hash, role, membership_tier, wallet_balance FROM users WHERE role = 'admin' AND (email = ? OR phone = ?)")
      .get(cleanId, cleanId.replace(/\D/g, '') || cleanId) as
      | {
          id: number;
          name: string;
          email: string;
          phone: string;
          password_hash: string;
          role: 'customer' | 'admin' | 'delivery';
          membership_tier: 'free' | 'silver' | 'gold';
          wallet_balance: number;
        }
      | undefined;

    if (!row || !verifyPassword(cleanPass, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid admin credentials.' });
    }

    const token = createSession(res, row.id);
    sendAuthResponse(req, res, 200, row, token);
  });

  app.post('/api/auth/delivery-setup', (req, res) => {
    const envPasscode = process.env.DELIVERY_PASSCODE?.trim();
    const { name, email, phone, password, passcode } = req.body ?? {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPhone = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (envPasscode && (!passcode || !timingSafeMatchString(String(passcode), envPasscode))) {
      return res.status(403).json({ error: 'Valid delivery onboarding passcode required.' });
    }
    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Enter delivery partner full name.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (cleanPhone.length < 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    }
    if (cleanPass.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const now = new Date().toISOString();
    try {
      db.exec('BEGIN IMMEDIATE');
      const count = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'delivery'").get() as { c: number }).c;
      if (count > 0 && !envPasscode) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'Delivery accounts are managed by Admin. Contact NIMO Admin for your login.' });
      }
      const conflict = db.prepare('SELECT id FROM users WHERE email = ? OR phone = ?').get(cleanEmail, cleanPhone);
      if (conflict) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'Email or phone already registered.' });
      }
      const resInsert = db
        .prepare(`
          INSERT INTO users (name, email, phone, password_hash, role, membership_tier, wallet_balance, created_at)
          VALUES (?, ?, ?, ?, 'delivery', 'free', 0, ?)
        `)
        .run(cleanName, cleanEmail, cleanPhone, hashPassword(cleanPass), now);
      const partnerId = Number(resInsert.lastInsertRowid);
      db.exec('COMMIT');

      const row = db
        .prepare('SELECT id, name, email, phone, role, membership_tier, wallet_balance FROM users WHERE id = ?')
        .get(partnerId) as {
        id: number;
        name: string;
        email: string;
        phone: string;
        role: 'customer' | 'admin' | 'delivery';
        membership_tier: 'free' | 'silver' | 'gold';
        wallet_balance: number;
      };
      const token = createSession(res, partnerId);
      sendAuthResponse(req, res, 201, row, token);
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: 'Failed to create delivery partner account.' });
    }
  });

  app.post('/api/auth/delivery-login', (req, res) => {
    const { identifier, password } = req.body ?? {};
    const cleanId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
    const digitsId = typeof identifier === 'string' ? identifier.replace(/\D/g, '') : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (!cleanId || !cleanPass) {
      return res.status(400).json({ error: 'Partner email/mobile and password are required.' });
    }

    const row = db
      .prepare("SELECT id, name, email, phone, password_hash, role, membership_tier, wallet_balance FROM users WHERE role = 'delivery' AND (email = ? OR phone = ?)")
      .get(cleanId, digitsId || cleanId) as
      | {
          id: number;
          name: string;
          email: string;
          phone: string;
          password_hash: string;
          role: 'customer' | 'admin' | 'delivery';
          membership_tier: 'free' | 'silver' | 'gold';
          wallet_balance: number;
        }
      | undefined;

    if (!row || !verifyPassword(cleanPass, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid delivery partner credentials.' });
    }

    const token = createSession(res, row.id);
    sendAuthResponse(req, res, 200, row, token);
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    getAuthenticatedUser(req);
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // --- PROFILE, WALLET & MEMBERSHIP ---
  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const { name, phone, currentPassword, newPassword } = req.body ?? {};
    const updates: string[] = [];
    const params: (string | number)[] = [];

    if (typeof name === 'string' && name.trim().length >= 2) {
      updates.push('name = ?');
      params.push(name.trim().slice(0, 80));
    }
    if (typeof phone === 'string') {
      const cleanPhone = phone.replace(/\D/g, '');
      if (cleanPhone.length < 10) {
        return res.status(400).json({ error: 'Valid 10-digit mobile number required.' });
      }
      const taken = db.prepare('SELECT id FROM users WHERE phone = ? AND id != ?').get(cleanPhone, userId);
      if (taken) {
        return res.status(409).json({ error: 'Mobile number already used by another account.' });
      }
      updates.push('phone = ?');
      params.push(cleanPhone);
    }
    if (typeof newPassword === 'string' && newPassword.length > 0) {
      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters.' });
      }
      const userPassRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string };
      if (!currentPassword || !verifyPassword(String(currentPassword), userPassRow.password_hash)) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
      updates.push('password_hash = ?');
      params.push(hashPassword(newPassword));
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid updates provided.' });
    }

    params.push(userId);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    const updated = getUserRowById(userId)!;
    res.json({ user: sanitizeUser(updated) });
  });

  // Customer can edit ONLY their Membership Card Holder Name; Issue & Validity dates remain automatic
  app.patch('/api/membership/card-name', requireAuth, (req: AuthedRequest, res) => {
    const rawName = typeof req.body?.cardName === 'string' ? req.body.cardName.trim() : '';
    const cleanCardName = rawName.replace(/\s+/g, ' ');
    if (cleanCardName.length < 2 || cleanCardName.length > 40) {
      return res.status(400).json({ error: 'Card holder name must be between 2 and 40 characters.' });
    }
    db.prepare('UPDATE users SET membership_card_name = ? WHERE id = ?').run(cleanCardName, req.user!.id);
    const updated = getUserRowById(req.user!.id)!;
    res.json({ user: sanitizeUser(updated) });
  });

  app.post('/api/wallet/topup', requireAuth, (req: AuthedRequest, res) => {
    const amount = Number(req.body?.amount ?? 0);
    if (!Number.isInteger(amount) || amount < 50 || amount > 25000) {
      return res.status(400).json({ error: 'Top-up amount must be between ₹50 and ₹25,000.' });
    }
    db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(amount, req.user!.id);
    const row = getUserRowById(req.user!.id)!;
    res.json({ user: sanitizeUser(row) });
  });

  // --- PAYMENT SETTINGS (PUBLIC READ FOR CHECKOUT) ---
  app.get('/api/payment-settings', (_req, res) => {
    res.json({ settings: formatPaymentSettings(getPaymentSettingsRow()) });
  });

  // --- DYNAMIC MEMBERSHIP PLANS & PURCHASES ---
  app.get('/api/membership/plans', (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM membership_plans WHERE is_active = 1 ORDER BY price ASC, id ASC')
      .all() as unknown as MembershipPlanRow[];
    const user = getAuthenticatedUser(req);
    let myPlan = null;
    let pendingPurchase = null;
    if (user) {
      const activePlanRow = getUserActivePlan(user.id);
      if (activePlanRow) {
        myPlan = parseMembershipPlan(activePlanRow);
      }
      const pendingRow = db
        .prepare(
          "SELECT * FROM membership_purchases WHERE user_id = ? AND payment_status IN ('Payment Pending', 'Payment Verification', 'Payment Not Received') ORDER BY id DESC LIMIT 1"
        )
        .get(user.id) as Record<string, unknown> | undefined;
      if (pendingRow) {
        pendingPurchase = {
          id: Number(pendingRow.id),
          planId: Number(pendingRow.plan_id),
          planName: String(pendingRow.plan_name),
          amount: Number(pendingRow.amount),
          paymentMethod: String(pendingRow.payment_method),
          upiApp: pendingRow.upi_app ? String(pendingRow.upi_app) : null,
          utrNumber: pendingRow.utr_number ? String(pendingRow.utr_number) : null,
          paymentStatus: String(pendingRow.payment_status),
          paymentNote: pendingRow.payment_note ? String(pendingRow.payment_note) : null,
          createdAt: String(pendingRow.created_at),
        };
      }
    }
    res.json({
      plans: rows.map(parseMembershipPlan),
      myPlan,
      pendingPurchase,
    });
  });

  app.post('/api/membership/upgrade', requireAuth, (req: AuthedRequest, res) => {
    const { planId, tier, paymentMethod, upiApp, utrNumber } = req.body ?? {};
    let plan: MembershipPlanRow | undefined;
    if (planId) {
      plan = db
        .prepare('SELECT * FROM membership_plans WHERE id = ? AND is_active = 1')
        .get(Number(planId)) as MembershipPlanRow | undefined;
    } else if (typeof tier === 'string' && tier.trim()) {
      plan = db
        .prepare('SELECT * FROM membership_plans WHERE slug = ? AND is_active = 1')
        .get(tier.trim().toLowerCase()) as MembershipPlanRow | undefined;
    }
    if (!plan) {
      return res.status(404).json({ error: 'Selected membership plan is unavailable or inactive.' });
    }

    const settings = formatPaymentSettings(getPaymentSettingsRow());
    const fee = Number(plan.price);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + Number(plan.validity_days) * 24 * 60 * 60 * 1000).toISOString();

    if (paymentMethod === 'WALLET') {
      if (!settings.walletEnabled) {
        return res.status(400).json({ error: 'Wallet payments are currently disabled by Admin.' });
      }
      db.exec('BEGIN IMMEDIATE');
      const u = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(req.user!.id) as { wallet_balance: number };
      if (u.wallet_balance < fee) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: `Insufficient wallet balance (₹${fee} required). Please use UPI/QR.` });
      }
      db.prepare(
        'UPDATE users SET wallet_balance = wallet_balance - ?, membership_tier = ?, membership_plan_id = ?, membership_issued_at = ?, membership_expires_at = ?, membership_card_name = COALESCE(membership_card_name, name) WHERE id = ?'
      ).run(fee, plan.slug, plan.id, now, expiresAt, req.user!.id);
      db.prepare(`
        INSERT INTO membership_purchases (user_id, plan_id, plan_name, amount, payment_method, upi_app, utr_number, payment_status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'WALLET', NULL, ?, 'Payment Received', ?, ?)
      `).run(req.user!.id, plan.id, plan.name, fee, `WAL${Date.now().toString().slice(-8)}`, now, now);
      db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
        req.user!.id,
        `${plan.name} Activated!`,
        `You now enjoy ${plan.discount_pct}% extra member discount (up to ₹${plan.max_discount}/order) across NIMO!`,
        'membership',
        now
      );
      db.exec('COMMIT');

      const row = getUserRowById(req.user!.id)!;
      return res.json({ user: sanitizeUser(row), verified: true, paymentStatus: 'Payment Received' });
    }

    // Online payment requires UTR verification
    const methodLabel = typeof paymentMethod === 'string' && paymentMethod.trim() ? paymentMethod.trim() : 'UPI';
    const cleanUtr = typeof utrNumber === 'string' ? utrNumber.trim().toUpperCase() : '';
    if (!isValidUtr(cleanUtr, settings.minUtrLength)) {
      return res.status(400).json({
        error: `Please enter a valid ${settings.minUtrLength}+ character UPI Transaction ID / UTR number to submit payment for verification.`,
      });
    }

    db.prepare(`
      INSERT INTO membership_purchases (user_id, plan_id, plan_name, amount, payment_method, upi_app, utr_number, payment_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Payment Verification', ?, ?)
    `).run(req.user!.id, plan.id, plan.name, fee, methodLabel, upiApp ? String(upiApp) : methodLabel, cleanUtr, now, now);

    db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      req.user!.id,
      `${plan.name} Payment Under Verification`,
      `UTR ${cleanUtr} received for ₹${fee}. Your membership card will activate once Admin verifies payment.`,
      'membership',
      now
    );

    const row = getUserRowById(req.user!.id)!;
    return res.status(202).json({
      user: sanitizeUser(row),
      verified: false,
      paymentStatus: 'Payment Verification',
      message: 'Payment submitted for verification. Membership will activate once verified.',
    });
  });

  // --- PUBLIC CATALOG & OFFERS ---
  app.get('/api/products', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const dealOnly = req.query.deal === '1';

    let sql = 'SELECT * FROM products WHERE 1=1';
    const params: (string | number)[] = [];

    if (category && category !== 'All') {
      sql += ' AND category = ?';
      params.push(category);
    }
    if (dealOnly) {
      sql += ' AND is_deal = 1';
    }
    if (search) {
      sql += ' AND (LOWER(title) LIKE ? OR LOWER(subtitle) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    sql += ' ORDER BY is_deal DESC, id ASC';

    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json({ products: rows.map(parseProductRow) });
  });

  app.get('/api/products/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    res.json({ product: parseProductRow(row) });
  });

  app.get('/api/offers', (_req, res) => {
    const rows = db.prepare('SELECT * FROM offers WHERE is_active = 1 ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    res.json({
      offers: rows.map((r) => ({
        id: Number(r.id),
        code: String(r.code),
        title: String(r.title),
        description: String(r.description),
        discountType: String(r.discount_type),
        discountValue: Number(r.discount_value),
        minOrder: Number(r.min_order),
        maxDiscount: Number(r.max_discount),
        bannerTitle: r.banner_title ? String(r.banner_title) : null,
        bannerSubtitle: r.banner_subtitle ? String(r.banner_subtitle) : null,
        bannerCta: r.banner_cta ? String(r.banner_cta) : null,
        memberOnly: Boolean(r.member_only),
        requiredPlanId: r.required_plan_id ? Number(r.required_plan_id) : null,
        isActive: Boolean(r.is_active),
      })),
    });
  });

  // --- WISHLIST ---
  app.get('/api/wishlist', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT p.*
        FROM wishlist w
        JOIN products p ON p.id = w.product_id
        WHERE w.user_id = ?
        ORDER BY w.created_at DESC
      `)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json({ products: rows.map(parseProductRow) });
  });

  app.post('/api/wishlist/toggle', requireAuth, (req: AuthedRequest, res) => {
    const productId = Number(req.body?.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Valid productId required.' });
    }
    const product = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    const existing = db
      .prepare('SELECT 1 FROM wishlist WHERE user_id = ? AND product_id = ?')
      .get(req.user!.id, productId);
    if (existing) {
      db.prepare('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?').run(req.user!.id, productId);
      return res.json({ liked: false });
    } else {
      db.prepare('INSERT INTO wishlist (user_id, product_id, created_at) VALUES (?, ?, ?)').run(
        req.user!.id,
        productId,
        new Date().toISOString()
      );
      return res.json({ liked: true });
    }
  });

  // --- SHOPPING CART ---
  app.get('/api/cart', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT c.id, c.product_id, c.quantity, c.selected_color, c.selected_size, c.selected,
               p.title, p.subtitle, p.price, p.mrp, p.discount_pct, p.images_json, p.stock
        FROM cart_items c
        JOIN products p ON p.id = c.product_id
        WHERE c.user_id = ?
        ORDER BY c.id DESC
      `)
      .all(req.user!.id) as Array<Record<string, unknown>>;

    const items = rows.map((r) => {
      const imgs = JSON.parse(String(r.images_json)) as string[];
      return {
        id: Number(r.id),
        productId: Number(r.product_id),
        title: String(r.title),
        subtitle: String(r.subtitle),
        price: Number(r.price),
        mrp: Number(r.mrp),
        discountPct: Number(r.discount_pct),
        image: imgs[0] || '',
        quantity: Number(r.quantity),
        selectedColor: String(r.selected_color),
        selectedSize: String(r.selected_size),
        selected: Boolean(r.selected),
        stock: Number(r.stock),
      };
    });

    const selectedItems = items.filter((i) => i.selected);
    const subtotal = selectedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    const mrpTotal = selectedItems.reduce((s, i) => s + i.mrp * i.quantity, 0);
    const mrpSavings = Math.max(0, mrpTotal - subtotal);

    const activePlan = getUserActivePlan(req.user!.id);
    const membershipDiscount = computeMembershipDiscount(subtotal, activePlan);

    const totalSavings = mrpSavings + membershipDiscount;
    const totalAmount = Math.max(0, subtotal - membershipDiscount);

    res.json({
      items,
      summary: {
        subtotal,
        mrpSavings,
        membershipDiscount,
        totalSavings,
        deliveryFee: 0,
        totalAmount,
      },
    });
  });

  app.post('/api/cart', requireAuth, (req: AuthedRequest, res) => {
    const productId = Number(req.body?.productId);
    const quantity = Math.max(1, Math.min(10, Number(req.body?.quantity ?? 1)));
    const selectedColor = typeof req.body?.selectedColor === 'string' && req.body.selectedColor.trim()
      ? req.body.selectedColor.trim().slice(0, 40)
      : 'Default';
    const selectedSize = typeof req.body?.selectedSize === 'string' && req.body.selectedSize.trim()
      ? req.body.selectedSize.trim().slice(0, 20)
      : 'M';

    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Valid productId required.' });
    }
    const product = db.prepare('SELECT id, stock FROM products WHERE id = ?').get(productId) as { id: number; stock: number } | undefined;
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    if (product.stock < 1) {
      return res.status(400).json({ error: 'Product is out of stock.' });
    }

    const existing = db
      .prepare('SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND selected_color = ? AND selected_size = ?')
      .get(req.user!.id, productId, selectedColor, selectedSize) as { id: number; quantity: number } | undefined;

    if (existing) {
      const nextQty = Math.min(10, existing.quantity + quantity);
      db.prepare('UPDATE cart_items SET quantity = ?, selected = 1 WHERE id = ?').run(nextQty, existing.id);
    } else {
      db.prepare(`
        INSERT INTO cart_items (user_id, product_id, quantity, selected_color, selected_size, selected, created_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `).run(req.user!.id, productId, quantity, selectedColor, selectedSize, new Date().toISOString());
    }

    const cartRow = db
      .prepare('SELECT COALESCE(SUM(quantity), 0) as c FROM cart_items WHERE user_id = ?')
      .get(req.user!.id) as { c: number };
    res.json({ ok: true, cartCount: cartRow.c });
  });

  app.patch('/api/cart/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM cart_items WHERE id = ? AND user_id = ?').get(id, req.user!.id);
    if (!existing) {
      return res.status(404).json({ error: 'Cart item not found.' });
    }
    if (typeof req.body?.quantity === 'number') {
      const q = Math.trunc(req.body.quantity);
      if (q <= 0) {
        db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(id, req.user!.id);
        return res.json({ ok: true });
      }
      db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ? AND user_id = ?').run(Math.min(10, q), id, req.user!.id);
    }
    if (typeof req.body?.selected === 'boolean') {
      db.prepare('UPDATE cart_items SET selected = ? WHERE id = ? AND user_id = ?').run(
        req.body.selected ? 1 : 0,
        id,
        req.user!.id
      );
    }
    res.json({ ok: true });
  });

  app.delete('/api/cart/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    res.json({ ok: true });
  });

  app.delete('/api/cart', requireAuth, (req: AuthedRequest, res) => {
    const onlySelected = req.query.selected === '1';
    if (onlySelected) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ? AND selected = 1').run(req.user!.id);
    } else {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user!.id);
    }
    res.json({ ok: true });
  });

  // --- ADDRESSES ---
  app.get('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC')
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json({
      addresses: rows.map((r) => ({
        id: Number(r.id),
        fullName: String(r.full_name),
        phone: String(r.phone),
        line1: String(r.line1),
        line2: String(r.line2),
        city: String(r.city),
        state: String(r.state),
        pincode: String(r.pincode),
        label: String(r.label),
        isDefault: Boolean(r.is_default),
      })),
    });
  });

  app.post('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
    const { fullName, phone, line1, line2, city, state, pincode, label, isDefault } = req.body ?? {};
    const cName = typeof fullName === 'string' ? fullName.trim() : '';
    const cPhone = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
    const cLine1 = typeof line1 === 'string' ? line1.trim() : '';
    const cLine2 = typeof line2 === 'string' ? line2.trim() : '';
    const cCity = typeof city === 'string' ? city.trim() : '';
    const cState = typeof state === 'string' ? state.trim() : '';
    const cPin = typeof pincode === 'string' ? pincode.replace(/\D/g, '') : '';
    const cLabel = typeof label === 'string' && label.trim() ? label.trim().slice(0, 20) : 'Home';

    if (!cName || cPhone.length < 10 || !cLine1 || !cCity || !cState || cPin.length !== 6) {
      return res.status(400).json({ error: 'Please fill all address fields including a 6-digit pincode and 10-digit phone.' });
    }

    const existingCount = (db.prepare('SELECT COUNT(*) as c FROM addresses WHERE user_id = ?').get(req.user!.id) as { c: number }).c;
    const makeDefault = existingCount === 0 || Boolean(isDefault);

    if (makeDefault) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user!.id);
    }

    const result = db
      .prepare(`
        INSERT INTO addresses (user_id, full_name, phone, line1, line2, city, state, pincode, label, is_default, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        req.user!.id,
        cName,
        cPhone,
        cLine1,
        cLine2,
        cCity,
        cState,
        cPin,
        cLabel,
        makeDefault ? 1 : 0,
        new Date().toISOString()
      );

    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  app.patch('/api/addresses/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const owned = db.prepare('SELECT id FROM addresses WHERE id = ? AND user_id = ?').get(id, req.user!.id);
    if (!owned) return res.status(404).json({ error: 'Address not found.' });

    if (req.body?.isDefault) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user!.id);
      db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    }
    res.json({ ok: true });
  });

  app.delete('/api/addresses/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    res.json({ ok: true });
  });

  // --- ORDERS & VERIFIED PAYMENT CHECKOUT ---
  function hydrateOrders(rows: Array<Record<string, unknown>>) {
    const itemStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
    return rows.map((r) => {
      const items = itemStmt.all(Number(r.id)) as Array<Record<string, unknown>>;
      return {
        id: Number(r.id),
        orderCode: String(r.order_code),
        userId: Number(r.user_id),
        customerName: r.customer_name ? String(r.customer_name) : undefined,
        customerPhone: r.customer_phone ? String(r.customer_phone) : undefined,
        customerEmail: r.customer_email ? String(r.customer_email) : undefined,
        status: String(r.status),
        subtotal: Number(r.subtotal),
        discountAmount: Number(r.discount_amount),
        membershipDiscount: Number(r.membership_discount),
        couponCode: r.coupon_code ? String(r.coupon_code) : null,
        deliveryFee: Number(r.delivery_fee),
        totalAmount: Number(r.total_amount),
        paymentMethod: String(r.payment_method),
        upiApp: r.upi_app ? String(r.upi_app) : null,
        upiId: r.upi_id ? String(r.upi_id) : null,
        upiTxnRef: r.upi_txn_ref ? String(r.upi_txn_ref) : null,
        utrNumber: r.utr_number ? String(r.utr_number) : null,
        paymentStatus: String(r.payment_status),
        paymentNote: r.payment_note ? String(r.payment_note) : null,
        verifiedAt: r.verified_at ? String(r.verified_at) : null,
        address: JSON.parse(String(r.address_json)),
        deliveryPartnerId: r.delivery_partner_id ? Number(r.delivery_partner_id) : null,
        deliveryPartnerName: r.delivery_partner_name ? String(r.delivery_partner_name) : null,
        archived: Boolean(r.archived),
        archivedAt: r.archived_at ? String(r.archived_at) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        items: items.map((it) => ({
          id: Number(it.id),
          productId: Number(it.product_id),
          title: String(it.title),
          image: String(it.image),
          selectedColor: String(it.selected_color),
          selectedSize: String(it.selected_size),
          price: Number(it.price),
          mrp: Number(it.mrp),
          quantity: Number(it.quantity),
        })),
      };
    });
  }

  app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let sql = 'SELECT * FROM orders WHERE user_id = ?';
    const params: (string | number)[] = [req.user!.id];

    if (status && status !== 'All') {
      sql += ' AND status = ?';
      params.push(status);
    }
    if (search) {
      sql += ' AND LOWER(order_code) LIKE ?';
      params.push(`%${search}%`);
    }
    sql += ' ORDER BY id DESC';

    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json({ orders: hydrateOrders(rows) });
  });

  app.post('/api/orders/checkout', requireAuth, (req: AuthedRequest, res) => {
    const { addressId, couponCode, paymentMethod, upiApp, upiId, utrNumber, deferPayment, buyNowItem } = req.body ?? {};
    const userId = req.user!.id;

    const addrRow = db
      .prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?')
      .get(Number(addressId), userId) as Record<string, unknown> | undefined;

    if (!addrRow) {
      return res.status(400).json({ error: 'Please select or add a valid delivery address.' });
    }

    const settings = formatPaymentSettings(getPaymentSettingsRow());
    const allowedMethods = ['UPI', 'QR', 'Google Pay', 'PhonePe', 'Paytm', 'WALLET', 'COD'] as const;
    const payMethod = allowedMethods.includes(paymentMethod) ? String(paymentMethod) : 'UPI';

    // Validate admin enabled flags
    if (payMethod === 'UPI' && !settings.upiEnabled) return res.status(400).json({ error: 'UPI payment is currently disabled by Admin.' });
    if (payMethod === 'QR' && !settings.qrEnabled) return res.status(400).json({ error: 'QR Code payment is currently disabled by Admin.' });
    if (payMethod === 'Google Pay' && !settings.gpayEnabled) return res.status(400).json({ error: 'Google Pay is currently disabled by Admin.' });
    if (payMethod === 'PhonePe' && !settings.phonepeEnabled) return res.status(400).json({ error: 'PhonePe is currently disabled by Admin.' });
    if (payMethod === 'Paytm' && !settings.paytmEnabled) return res.status(400).json({ error: 'Paytm is currently disabled by Admin.' });
    if (payMethod === 'WALLET' && !settings.walletEnabled) return res.status(400).json({ error: 'NIMO Wallet is currently disabled by Admin.' });
    if (payMethod === 'COD' && !settings.codEnabled) return res.status(400).json({ error: 'Cash on Delivery is currently disabled by Admin.' });

    const isOnlinePayment = ['UPI', 'QR', 'Google Pay', 'PhonePe', 'Paytm'].includes(payMethod);
    let cleanUpiId: string | null = null;
    if (isOnlinePayment && typeof upiId === 'string' && upiId.trim().length > 0) {
      if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId.trim())) {
        return res.status(400).json({ error: 'Please enter a valid UPI ID (e.g. name@oksbi).' });
      }
      cleanUpiId = upiId.trim();
    }

    const cleanUtr = typeof utrNumber === 'string' ? utrNumber.trim().toUpperCase() : '';
    if (isOnlinePayment && !deferPayment) {
      if (settings.requireUtr && !isValidUtr(cleanUtr, settings.minUtrLength)) {
        return res.status(400).json({
          error: `Please enter a valid ${settings.minUtrLength}+ character UPI Transaction ID / UTR number.`,
        });
      }
    }
    if (cleanUtr && !isValidUtr(cleanUtr, settings.minUtrLength)) {
      return res.status(400).json({
        error: `UTR / Transaction ID must be at least ${settings.minUtrLength} alphanumeric characters.`,
      });
    }

    const addressSnapshot = {
      fullName: String(addrRow.full_name),
      phone: String(addrRow.phone),
      line1: String(addrRow.line1),
      line2: String(addrRow.line2),
      city: String(addrRow.city),
      state: String(addrRow.state),
      pincode: String(addrRow.pincode),
      label: String(addrRow.label),
    };

    try {
      db.exec('BEGIN IMMEDIATE');

      let lineItems: Array<{
        productId: number;
        title: string;
        image: string;
        selectedColor: string;
        selectedSize: string;
        price: number;
        mrp: number;
        quantity: number;
      }> = [];

      let clearCartIds: number[] = [];

      if (buyNowItem && Number(buyNowItem.productId) > 0) {
        const p = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(buyNowItem.productId)) as Record<string, unknown> | undefined;
        const qty = Math.max(1, Math.min(10, Number(buyNowItem.quantity ?? 1)));
        if (!p || Number(p.stock) < qty) {
          db.exec('ROLLBACK');
          return res.status(400).json({ error: 'Product is out of stock.' });
        }
        const imgs = JSON.parse(String(p.images_json)) as string[];
        lineItems.push({
          productId: Number(p.id),
          title: String(p.title),
          image: imgs[0] || '',
          selectedColor: String(buyNowItem.selectedColor || 'Default'),
          selectedSize: String(buyNowItem.selectedSize || 'M'),
          price: Number(p.price),
          mrp: Number(p.mrp),
          quantity: qty,
        });
      } else {
        const cartRows = db
          .prepare(`
            SELECT c.id as cart_id, c.product_id, c.quantity, c.selected_color, c.selected_size,
                   p.title, p.price, p.mrp, p.images_json, p.stock
            FROM cart_items c
            JOIN products p ON p.id = c.product_id
            WHERE c.user_id = ? AND c.selected = 1
          `)
          .all(userId) as Array<Record<string, unknown>>;

        if (cartRows.length === 0) {
          db.exec('ROLLBACK');
          return res.status(400).json({ error: 'No items selected in your cart.' });
        }

        for (const r of cartRows) {
          if (Number(r.stock) < Number(r.quantity)) {
            db.exec('ROLLBACK');
            return res.status(400).json({ error: `Insufficient stock for ${String(r.title)}.` });
          }
          const imgs = JSON.parse(String(r.images_json)) as string[];
          lineItems.push({
            productId: Number(r.product_id),
            title: String(r.title),
            image: imgs[0] || '',
            selectedColor: String(r.selected_color),
            selectedSize: String(r.selected_size),
            price: Number(r.price),
            mrp: Number(r.mrp),
            quantity: Number(r.quantity),
          });
          clearCartIds.push(Number(r.cart_id));
        }
      }

      const subtotal = lineItems.reduce((s, it) => s + it.price * it.quantity, 0);
      const userRow = db.prepare('SELECT membership_tier, membership_plan_id, membership_expires_at, wallet_balance FROM users WHERE id = ?').get(userId) as {
        membership_tier: string;
        membership_plan_id: number | null;
        membership_expires_at: string | null;
        wallet_balance: number;
      };

      const activePlan = getUserActivePlan(userId);
      const membershipDiscount = computeMembershipDiscount(subtotal, activePlan);

      let couponDiscount = 0;
      let appliedCoupon: string | null = null;
      if (typeof couponCode === 'string' && couponCode.trim().length > 0) {
        const cleanCode = couponCode.trim().toUpperCase();
        const offer = db.prepare('SELECT * FROM offers WHERE code = ? AND is_active = 1').get(cleanCode) as Record<string, unknown> | undefined;
        if (!offer) {
          db.exec('ROLLBACK');
          return res.status(400).json({ error: 'Invalid or expired coupon code.' });
        }
        if (Boolean(offer.member_only)) {
          if (!activePlan) {
            db.exec('ROLLBACK');
            return res.status(403).json({ error: `Coupon ${cleanCode} is exclusively for active NIMO Membership Card holders.` });
          }
          if (offer.required_plan_id && Number(offer.required_plan_id) !== Number(activePlan.id)) {
            db.exec('ROLLBACK');
            return res.status(403).json({ error: `Coupon ${cleanCode} requires a specific membership tier.` });
          }
        }
        if (subtotal < Number(offer.min_order)) {
          db.exec('ROLLBACK');
          return res.status(400).json({ error: `Coupon ${cleanCode} requires minimum order of ₹${Number(offer.min_order)}.` });
        }
        if (offer.discount_type === 'flat') {
          couponDiscount = Number(offer.discount_value);
        } else {
          couponDiscount = Math.min(
            Number(offer.max_discount),
            Math.round((subtotal * Number(offer.discount_value)) / 100)
          );
        }
        appliedCoupon = cleanCode;
      }

      const totalDiscount = Math.min(subtotal, membershipDiscount + couponDiscount);
      const totalAmount = Math.max(0, subtotal - totalDiscount);

      if (payMethod === 'WALLET') {
        if (userRow.wallet_balance < totalAmount) {
          db.exec('ROLLBACK');
          return res.status(400).json({ error: 'Insufficient NIMO Wallet balance.' });
        }
        db.prepare('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?').run(totalAmount, userId);
      }

      const now = new Date().toISOString();
      const orderCode = `NIMO${Math.floor(100000 + Math.random() * 899999)}`;

      // RULE: Online orders must NEVER be Confirmed before payment verification!
      let orderStatus: OrderStatus = 'Order Pending';
      let paymentStatus: PaymentStatus = 'Payment Pending';
      let txnRef: string | null = null;
      let storedUtr: string | null = null;

      if (payMethod === 'WALLET') {
        orderStatus = 'Order Confirm';
        paymentStatus = 'Payment Received';
        txnRef = `WAL${Date.now().toString().slice(-8)}`;
      } else if (payMethod === 'COD') {
        orderStatus = 'Order Confirm';
        paymentStatus = 'Payment Pending';
      } else if (cleanUtr) {
        orderStatus = 'Order Pending';
        paymentStatus = 'Payment Verification';
        storedUtr = cleanUtr;
        txnRef = cleanUtr;
      } else {
        orderStatus = 'Order Pending';
        paymentStatus = 'Payment Pending';
      }

      const orderRes = db
        .prepare(`
          INSERT INTO orders (
            order_code, user_id, status, subtotal, discount_amount, membership_discount,
            coupon_code, delivery_fee, total_amount, payment_method, upi_app, upi_id,
            upi_txn_ref, utr_number, payment_status, address_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          orderCode,
          userId,
          orderStatus,
          subtotal,
          couponDiscount,
          membershipDiscount,
          appliedCoupon,
          totalAmount,
          payMethod,
          isOnlinePayment ? String(upiApp || payMethod) : null,
          cleanUpiId,
          txnRef,
          storedUtr,
          paymentStatus,
          JSON.stringify(addressSnapshot),
          now,
          now
        );

      const orderId = Number(orderRes.lastInsertRowid);
      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, product_id, title, image, selected_color, selected_size, price, mrp, quantity)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const decStock = db.prepare('UPDATE products SET stock = MAX(0, stock - ?) WHERE id = ?');

      for (const it of lineItems) {
        insertItem.run(
          orderId,
          it.productId,
          it.title,
          it.image,
          it.selectedColor,
          it.selectedSize,
          it.price,
          it.mrp,
          it.quantity
        );
        decStock.run(it.quantity, it.productId);
      }

      for (const cid of clearCartIds) {
        db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(cid, userId);
      }

      const notifTitle =
        orderStatus === 'Order Confirm'
          ? `Order #${orderCode} Confirmed`
          : `Order #${orderCode} · ${paymentStatus}`;
      const notifBody =
        orderStatus === 'Order Confirm'
          ? `Your order of ₹${totalAmount} is confirmed via ${payMethod}. Track live updates in My Orders.`
          : storedUtr
            ? `Payment UTR ${storedUtr} for ₹${totalAmount} is under verification. Your order will be Confirmed once verified.`
            : `Order #${orderCode} placed with status Payment Pending. Submit your UTR in My Orders to verify payment.`;

      db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
        userId,
        notifTitle,
        notifBody,
        'order',
        now
      );

      db.exec('COMMIT');

      const createdRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
      res.status(201).json({ order: hydrateOrders([createdRow])[0] });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: 'Checkout failed. Please try again.' });
    }
  });

  // Customer submits or updates UTR for an unverified order (NEVER allowed to set Payment Received directly)
  app.post('/api/orders/:id/submit-utr', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { utrNumber } = req.body ?? {};
    const settings = formatPaymentSettings(getPaymentSettingsRow());
    const cleanUtr = typeof utrNumber === 'string' ? utrNumber.trim().toUpperCase() : '';

    if (!isValidUtr(cleanUtr, settings.minUtrLength)) {
      return res.status(400).json({
        error: `Please enter a valid ${settings.minUtrLength}+ character UPI Transaction ID / UTR number.`,
      });
    }

    const order = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(id, req.user!.id) as Record<string, unknown> | undefined;
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const currentPayStatus = String(order.payment_status);
    if (!['Payment Pending', 'Payment Not Received', 'Payment Verification'].includes(currentPayStatus)) {
      return res.status(400).json({ error: `Cannot update UTR while payment status is ${currentPayStatus}.` });
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE orders
      SET utr_number = ?, upi_txn_ref = ?, payment_status = 'Payment Verification', status = 'Order Pending', updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(cleanUtr, cleanUtr, now, id, req.user!.id);

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ order: hydrateOrders([updated])[0] });
  });

  // --- REELS ---
  app.get('/api/reels', (req: AuthedRequest, res) => {
    const user = getAuthenticatedUser(req);
    const rows = db
      .prepare(`
        SELECT r.*, p.title as product_title, p.price as product_price, p.mrp as product_mrp,
               p.discount_pct as product_discount_pct, p.images_json as product_images_json,
               p.colors_json as product_colors_json, p.sizes_json as product_sizes_json
        FROM reels r
        JOIN products p ON p.id = r.product_id
        ORDER BY r.id ASC
      `)
      .all() as Array<Record<string, unknown>>;

    const likedSet = new Set<number>();
    if (user) {
      const likedRows = db.prepare('SELECT reel_id FROM reel_likes WHERE user_id = ?').all(user.id) as Array<{ reel_id: number }>;
      for (const lr of likedRows) likedSet.add(lr.reel_id);
    }

    res.json({
      reels: rows.map((r) => ({
        id: Number(r.id),
        title: String(r.title),
        caption: String(r.caption),
        creatorName: String(r.creator_name),
        productId: Number(r.product_id),
        thumbnailUrl: String(r.thumbnail_url),
        badgeText: String(r.badge_text),
        likesCount: Number(r.likes_count),
        sharesCount: Number(r.shares_count),
        likedByMe: likedSet.has(Number(r.id)),
        product: {
          id: Number(r.product_id),
          title: String(r.product_title),
          price: Number(r.product_price),
          mrp: Number(r.product_mrp),
          discountPct: Number(r.product_discount_pct),
          images: JSON.parse(String(r.product_images_json)) as string[],
          colors: JSON.parse(String(r.product_colors_json)) as string[],
          sizes: JSON.parse(String(r.product_sizes_json)) as string[],
        },
      })),
    });
  });

  app.post('/api/reels/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const reelId = Number(req.params.id);
    const reel = db.prepare('SELECT id, likes_count FROM reels WHERE id = ?').get(reelId) as { id: number; likes_count: number } | undefined;
    if (!reel) return res.status(404).json({ error: 'Reel not found.' });

    const existing = db.prepare('SELECT 1 FROM reel_likes WHERE user_id = ? AND reel_id = ?').get(req.user!.id, reelId);
    if (existing) {
      db.prepare('DELETE FROM reel_likes WHERE user_id = ? AND reel_id = ?').run(req.user!.id, reelId);
      db.prepare('UPDATE reels SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(reelId);
      const updated = db.prepare('SELECT likes_count FROM reels WHERE id = ?').get(reelId) as { likes_count: number };
      return res.json({ liked: false, likesCount: updated.likes_count });
    } else {
      db.prepare('INSERT INTO reel_likes (user_id, reel_id, created_at) VALUES (?, ?, ?)').run(
        req.user!.id,
        reelId,
        new Date().toISOString()
      );
      db.prepare('UPDATE reels SET likes_count = likes_count + 1 WHERE id = ?').run(reelId);
      const updated = db.prepare('SELECT likes_count FROM reels WHERE id = ?').get(reelId) as { likes_count: number };
      return res.json({ liked: true, likesCount: updated.likes_count });
    }
  });

  app.post('/api/reels/:id/share', (req, res) => {
    const reelId = Number(req.params.id);
    const reel = db.prepare('SELECT id FROM reels WHERE id = ?').get(reelId);
    if (!reel) return res.status(404).json({ error: 'Reel not found.' });
    db.prepare('UPDATE reels SET shares_count = shares_count + 1 WHERE id = ?').run(reelId);
    const updated = db.prepare('SELECT shares_count FROM reels WHERE id = ?').get(reelId) as { shares_count: number };
    res.json({ sharesCount: updated.shares_count });
  });

  // --- NOTIFICATIONS ---
  app.get('/api/notifications', (req: AuthedRequest, res) => {
    const user = getAuthenticatedUser(req);
    const rows = user
      ? (db
          .prepare('SELECT * FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY id DESC LIMIT 20')
          .all(user.id) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM notifications WHERE user_id IS NULL ORDER BY id DESC LIMIT 10')
          .all() as Array<Record<string, unknown>>);

    res.json({
      notifications: rows.map((n) => ({
        id: Number(n.id),
        title: String(n.title),
        body: String(n.body),
        type: String(n.type),
        isRead: Boolean(n.is_read),
        createdAt: String(n.created_at),
      })),
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // --- ADMIN DASHBOARD ROUTES (STRICTLY ADMIN ONLY) ---
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    const totalRevenue = (
      db
        .prepare("SELECT COALESCE(SUM(total_amount), 0) as s FROM orders WHERE status != 'Order Cancelled' AND payment_status = 'Payment Received'")
        .get() as { s: number }
    ).s;
    const totalOrders = (db.prepare('SELECT COUNT(*) as c FROM orders WHERE archived = 0').get() as { c: number }).c;
    const pendingOrders = (
      db.prepare("SELECT COUNT(*) as c FROM orders WHERE archived = 0 AND status IN ('Order Pending','Order Confirm','Out for Delivery')").get() as { c: number }
    ).c;
    const pendingPayments = (
      db
        .prepare("SELECT COUNT(*) as c FROM orders WHERE payment_status IN ('Payment Pending','Payment Verification','Payment Not Received')")
        .get() as { c: number }
    ).c +
      (
        db
          .prepare("SELECT COUNT(*) as c FROM membership_purchases WHERE payment_status IN ('Payment Pending','Payment Verification','Payment Not Received')")
          .get() as { c: number }
      ).c;
    const totalCustomers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'customer'").get() as { c: number }).c;
    const totalProducts = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
    const activeOffers = (db.prepare('SELECT COUNT(*) as c FROM offers WHERE is_active = 1').get() as { c: number }).c;
    const activeMembers = (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'customer' AND membership_tier != 'free'").get() as { c: number }
    ).c;

    res.json({
      stats: { totalRevenue, totalOrders, pendingOrders, pendingPayments, totalCustomers, totalProducts, activeOffers, activeMembers },
    });
  });

  // Payment Settings & QR Management
  app.get('/api/admin/payment-settings', requireAuth, requireAdmin, (_req, res) => {
    res.json({ settings: formatPaymentSettings(getPaymentSettingsRow()) });
  });

  app.put('/api/admin/payment-settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const existing = formatPaymentSettings(getPaymentSettingsRow());
    const body = req.body ?? {};

    const merchantName =
      typeof body.merchantName === 'string' && body.merchantName.trim() ? body.merchantName.trim().slice(0, 80) : existing.merchantName;
    const upiId = typeof body.upiId === 'string' && body.upiId.trim() ? body.upiId.trim().slice(0, 80) : existing.upiId;
    if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) {
      return res.status(400).json({ error: 'Please enter a valid merchant UPI ID (e.g. nimo.store@icici).' });
    }

    let qrCodeImage = existing.qrCodeImage;
    if (typeof body.qrCodeImage === 'string') {
      const checkedQr = safeQrImageUrl(body.qrCodeImage, upiId, merchantName);
      if (!checkedQr) {
        return res.status(400).json({ error: 'Invalid QR code image format or file too large (max 600KB PNG/JPG/WEBP/SVG).' });
      }
      qrCodeImage = checkedQr;
    }

    const cleanAppDetail = (raw: unknown, fallback: { upiId: string; label: string; note: string }) => {
      const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      return JSON.stringify({
        upiId: typeof obj.upiId === 'string' && obj.upiId.trim() ? obj.upiId.trim().slice(0, 80) : fallback.upiId,
        label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 40) : fallback.label,
        note: typeof obj.note === 'string' ? obj.note.trim().slice(0, 140) : fallback.note,
      });
    };

    const upiEnabled = body.upiEnabled !== undefined ? (body.upiEnabled ? 1 : 0) : existing.upiEnabled ? 1 : 0;
    const qrEnabled = body.qrEnabled !== undefined ? (body.qrEnabled ? 1 : 0) : existing.qrEnabled ? 1 : 0;
    const gpayEnabled = body.gpayEnabled !== undefined ? (body.gpayEnabled ? 1 : 0) : existing.gpayEnabled ? 1 : 0;
    const phonepeEnabled = body.phonepeEnabled !== undefined ? (body.phonepeEnabled ? 1 : 0) : existing.phonepeEnabled ? 1 : 0;
    const paytmEnabled = body.paytmEnabled !== undefined ? (body.paytmEnabled ? 1 : 0) : existing.paytmEnabled ? 1 : 0;
    const walletEnabled = body.walletEnabled !== undefined ? (body.walletEnabled ? 1 : 0) : existing.walletEnabled ? 1 : 0;
    const codEnabled = body.codEnabled !== undefined ? (body.codEnabled ? 1 : 0) : existing.codEnabled ? 1 : 0;
    const instructions =
      typeof body.instructions === 'string' && body.instructions.trim() ? body.instructions.trim().slice(0, 600) : existing.instructions;
    const requireUtr = body.requireUtr !== undefined ? (body.requireUtr ? 1 : 0) : existing.requireUtr ? 1 : 0;
    const minUtrLength =
      body.minUtrLength !== undefined ? Math.max(6, Math.min(20, Math.round(Number(body.minUtrLength)))) : existing.minUtrLength;
    const verificationMode = body.verificationMode === 'gateway_or_manual' ? 'gateway_or_manual' : 'manual';
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE payment_settings
      SET merchant_name = ?, upi_id = ?, qr_code_image = ?,
          upi_enabled = ?, qr_enabled = ?, gpay_enabled = ?, gpay_details_json = ?,
          phonepe_enabled = ?, phonepe_details_json = ?, paytm_enabled = ?, paytm_details_json = ?,
          wallet_enabled = ?, cod_enabled = ?, instructions = ?, require_utr = ?, min_utr_length = ?,
          verification_mode = ?, updated_at = ?
      WHERE id = 1
    `).run(
      merchantName,
      upiId,
      qrCodeImage,
      upiEnabled,
      qrEnabled,
      gpayEnabled,
      cleanAppDetail(body.gpayDetails, existing.gpayDetails),
      phonepeEnabled,
      cleanAppDetail(body.phonepeDetails, existing.phonepeDetails),
      paytmEnabled,
      cleanAppDetail(body.paytmDetails, existing.paytmDetails),
      walletEnabled,
      codEnabled,
      instructions,
      requireUtr,
      minUtrLength,
      verificationMode,
      now
    );

    logAdminActivity(req.user!, 'UPDATE_PAYMENT_SETTINGS', 'payment_settings', 1, `Updated UPI ID (${upiId}), QR/method toggles & verification mode (${verificationMode})`);
    res.json({ settings: formatPaymentSettings(getPaymentSettingsRow()) });
  });

  // Admin Payments Queue (Orders + Membership Purchases)
  app.get('/api/admin/payments', requireAuth, requireAdmin, (req, res) => {
    const statusFilter = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus.trim() : '';
    let ordSql = `
      SELECT o.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email
      FROM orders o
      JOIN users u ON u.id = o.user_id
    `;
    const ordParams: string[] = [];
    if (statusFilter && statusFilter !== 'All') {
      ordSql += ' WHERE o.payment_status = ?';
      ordParams.push(statusFilter);
    }
    ordSql += ' ORDER BY o.id DESC';
    const orderRows = db.prepare(ordSql).all(...ordParams) as Array<Record<string, unknown>>;

    let memSql = `
      SELECT mp.*, u.name as customer_name, u.email as customer_email, u.phone as customer_phone
      FROM membership_purchases mp
      JOIN users u ON u.id = mp.user_id
    `;
    const memParams: string[] = [];
    if (statusFilter && statusFilter !== 'All') {
      memSql += ' WHERE mp.payment_status = ?';
      memParams.push(statusFilter);
    }
    memSql += ' ORDER BY mp.id DESC';
    const memRows = db.prepare(memSql).all(...memParams) as Array<Record<string, unknown>>;

    res.json({
      orders: hydrateOrders(orderRows),
      membershipPurchases: memRows.map((m) => ({
        id: Number(m.id),
        userId: Number(m.user_id),
        customerName: String(m.customer_name),
        customerEmail: String(m.customer_email),
        customerPhone: String(m.customer_phone),
        planId: Number(m.plan_id),
        planName: String(m.plan_name),
        amount: Number(m.amount),
        paymentMethod: String(m.payment_method),
        upiApp: m.upi_app ? String(m.upi_app) : null,
        utrNumber: m.utr_number ? String(m.utr_number) : null,
        paymentStatus: String(m.payment_status),
        paymentNote: m.payment_note ? String(m.payment_note) : null,
        createdAt: String(m.created_at),
        updatedAt: String(m.updated_at),
      })),
    });
  });

  // Admin verifies / rejects / updates Order Payment Status
  app.patch('/api/admin/orders/:id/payment', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { paymentStatus, paymentNote } = req.body ?? {};
    if (!PAYMENT_STATUSES.includes(paymentStatus as PaymentStatus)) {
      return res.status(400).json({ error: 'Invalid payment status.' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const cleanNote = typeof paymentNote === 'string' ? paymentNote.trim().slice(0, 200) : null;
    const isOnline = ['UPI', 'QR', 'Google Pay', 'PhonePe', 'Paytm'].includes(String(order.payment_method));
    if (paymentStatus === 'Payment Received' && isOnline && !order.utr_number) {
      return res.status(400).json({ error: 'Cannot verify online payment without a valid UTR / Transaction ID.' });
    }

    const now = new Date().toISOString();
    let nextOrderStatus = String(order.status);
    let verifiedBy: number | null = order.verified_by_admin_id ? Number(order.verified_by_admin_id) : null;
    let verifiedAt: string | null = order.verified_at ? String(order.verified_at) : null;

    if (paymentStatus === 'Payment Received') {
      verifiedBy = req.user!.id;
      verifiedAt = now;
      if (nextOrderStatus === 'Order Pending') {
        nextOrderStatus = 'Order Confirm';
      }
    } else if (paymentStatus === 'Payment Not Received') {
      if (nextOrderStatus === 'Order Confirm') {
        nextOrderStatus = 'Order Pending';
      }
    } else if (paymentStatus === 'Payment Rejected') {
      if (nextOrderStatus !== 'Order Cancelled') {
        // Restore stock once when rejecting
        const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(id) as Array<{
          product_id: number;
          quantity: number;
        }>;
        const incStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
        for (const it of items) {
          incStock.run(it.quantity, it.product_id);
        }
      }
      nextOrderStatus = 'Order Cancelled';
    } else if (paymentStatus === 'Payment Verification' || paymentStatus === 'Payment Pending') {
      if (nextOrderStatus === 'Order Confirm' && isOnline) {
        nextOrderStatus = 'Order Pending';
      }
    }

    db.prepare(`
      UPDATE orders
      SET payment_status = ?, status = ?, payment_note = COALESCE(?, payment_note),
          verified_by_admin_id = ?, verified_at = ?, updated_at = ?
      WHERE id = ?
    `).run(paymentStatus, nextOrderStatus, cleanNote, verifiedBy, verifiedAt, now, id);

    // Notify customer accurately
    let notifTitle = `Order #${String(order.order_code)} · ${paymentStatus}`;
    let notifBody = `Payment status updated to ${paymentStatus}.`;
    if (paymentStatus === 'Payment Received') {
      notifTitle = `Order #${String(order.order_code)} Confirmed!`;
      notifBody = `Your payment of ₹${Number(order.total_amount)} has been verified. Your order is now Confirmed!`;
    } else if (paymentStatus === 'Payment Not Received') {
      notifTitle = `Payment Not Received · #${String(order.order_code)}`;
      notifBody = `We have not received payment for Order #${String(order.order_code)}. Please verify or resubmit your UTR in My Orders.`;
    } else if (paymentStatus === 'Payment Rejected') {
      notifTitle = `Payment Rejected · #${String(order.order_code)}`;
      notifBody = cleanNote || `Payment for Order #${String(order.order_code)} could not be verified and the order was cancelled.`;
    } else if (paymentStatus === 'Refunded') {
      notifTitle = `Refund Completed · #${String(order.order_code)}`;
      notifBody = `₹${Number(order.total_amount)} has been refunded.`;
    }

    db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      Number(order.user_id),
      notifTitle,
      notifBody,
      'order',
      now
    );

    logAdminActivity(
      req.user!,
      'UPDATE_ORDER_PAYMENT',
      'order',
      String(order.order_code),
      `Payment set to ${paymentStatus}, Order status -> ${nextOrderStatus}${cleanNote ? ` (${cleanNote})` : ''}`
    );

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ order: hydrateOrders([updated])[0] });
  });

  // Admin Membership Plans CRUD
  app.get('/api/admin/membership-plans', requireAuth, requireAdmin, (_req, res) => {
    const rows = db.prepare('SELECT * FROM membership_plans ORDER BY price ASC, id ASC').all() as unknown as MembershipPlanRow[];
    res.json({ plans: rows.map(parseMembershipPlan) });
  });

  app.post('/api/admin/membership-plans', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const {
      name,
      tagline,
      price,
      discountPct,
      minOrder,
      maxDiscount,
      validityDays,
      cardBgColor,
      cardAccentColor,
      cardTextColor,
      badgeLabel,
      benefits,
    } = req.body ?? {};

    const cName = typeof name === 'string' ? name.trim().slice(0, 60) : '';
    const cSlug = cName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!cName || !cSlug) return res.status(400).json({ error: 'Valid membership card name is required.' });
    const exists = db.prepare('SELECT id FROM membership_plans WHERE slug = ?').get(cSlug);
    if (exists) return res.status(409).json({ error: 'A plan with a similar name already exists.' });

    const nPrice = Math.max(1, Math.round(Number(price || 199)));
    const nDisc = Math.max(1, Math.min(90, Math.round(Number(discountPct || 10))));
    const nMin = Math.max(0, Math.round(Number(minOrder || 0)));
    const nMax = Math.max(10, Math.round(Number(maxDiscount || 500)));
    const nDays = Math.max(7, Math.round(Number(validityDays || 365)));
    const cleanHex = (val: unknown, fb: string) =>
      typeof val === 'string' && /^#[0-9A-Fa-f]{6}$/.test(val.trim()) ? val.trim() : fb;
    const cleanBenefits = Array.isArray(benefits)
      ? benefits.map((b) => String(b).trim()).filter(Boolean).slice(0, 8)
      : [`${nDisc}% discount on eligible orders`];
    const now = new Date().toISOString();

    const r = db
      .prepare(`
        INSERT INTO membership_plans (
          slug, name, tagline, price, discount_pct, min_order, max_discount, validity_days,
          card_bg_color, card_accent_color, card_text_color, badge_label, benefits_json, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `)
      .run(
        cSlug,
        cName,
        typeof tagline === 'string' && tagline.trim() ? tagline.trim().slice(0, 80) : `Get ${nDisc}% Discount`,
        nPrice,
        nDisc,
        nMin,
        nMax,
        nDays,
        cleanHex(cardBgColor, '#18181B'),
        cleanHex(cardAccentColor, '#FFD600'),
        cleanHex(cardTextColor, '#FFFFFF'),
        typeof badgeLabel === 'string' && badgeLabel.trim() ? badgeLabel.trim().slice(0, 30) : `${cName} Member`,
        JSON.stringify(cleanBenefits),
        now,
        now
      );

    logAdminActivity(req.user!, 'CREATE_MEMBERSHIP_PLAN', 'membership_plan', Number(r.lastInsertRowid), `Created plan ${cName} (₹${nPrice}, ${nDisc}% off)`);
    const created = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(Number(r.lastInsertRowid)) as unknown as MembershipPlanRow;
    res.status(201).json({ plan: parseMembershipPlan(created) });
  });

  app.patch('/api/admin/membership-plans/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(id) as MembershipPlanRow | undefined;
    if (!existing) return res.status(404).json({ error: 'Membership plan not found.' });

    const body = req.body ?? {};
    const cleanHex = (val: unknown, fb: string) =>
      typeof val === 'string' && /^#[0-9A-Fa-f]{6}$/.test(val.trim()) ? val.trim() : fb;

    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : existing.name;
    const tagline = typeof body.tagline === 'string' && body.tagline.trim() ? body.tagline.trim().slice(0, 80) : existing.tagline;
    const price = body.price !== undefined ? Math.max(1, Math.round(Number(body.price))) : existing.price;
    const discountPct = body.discountPct !== undefined ? Math.max(1, Math.min(90, Math.round(Number(body.discountPct)))) : existing.discount_pct;
    const minOrder = body.minOrder !== undefined ? Math.max(0, Math.round(Number(body.minOrder))) : existing.min_order;
    const maxDiscount = body.maxDiscount !== undefined ? Math.max(10, Math.round(Number(body.maxDiscount))) : existing.max_discount;
    const validityDays = body.validityDays !== undefined ? Math.max(7, Math.round(Number(body.validityDays))) : existing.validity_days;
    const cardBgColor = cleanHex(body.cardBgColor, existing.card_bg_color);
    const cardAccentColor = cleanHex(body.cardAccentColor, existing.card_accent_color);
    const cardTextColor = cleanHex(body.cardTextColor, existing.card_text_color);
    const badgeLabel =
      typeof body.badgeLabel === 'string' && body.badgeLabel.trim() ? body.badgeLabel.trim().slice(0, 30) : existing.badge_label;
    const benefitsJson = Array.isArray(body.benefits)
      ? JSON.stringify(body.benefits.map((b: unknown) => String(b).trim()).filter(Boolean).slice(0, 8))
      : existing.benefits_json;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE membership_plans
      SET name = ?, tagline = ?, price = ?, discount_pct = ?, min_order = ?, max_discount = ?, validity_days = ?,
          card_bg_color = ?, card_accent_color = ?, card_text_color = ?, badge_label = ?, benefits_json = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      name,
      tagline,
      price,
      discountPct,
      minOrder,
      maxDiscount,
      validityDays,
      cardBgColor,
      cardAccentColor,
      cardTextColor,
      badgeLabel,
      benefitsJson,
      isActive,
      now,
      id
    );

    logAdminActivity(req.user!, 'UPDATE_MEMBERSHIP_PLAN', 'membership_plan', id, `Updated ${name}: ₹${price}, ${discountPct}% off, active=${Boolean(isActive)}`);
    const updated = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(id) as unknown as MembershipPlanRow;
    res.json({ plan: parseMembershipPlan(updated) });
  });

  app.delete('/api/admin/membership-plans/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT name FROM membership_plans WHERE id = ?').get(id) as { name: string } | undefined;
    if (!existing) return res.status(404).json({ error: 'Plan not found.' });
    db.prepare('DELETE FROM membership_plans WHERE id = ?').run(id);
    logAdminActivity(req.user!, 'DELETE_MEMBERSHIP_PLAN', 'membership_plan', id, `Deleted membership plan ${existing.name}`);
    res.json({ ok: true });
  });

  // Admin verifies / rejects Membership Purchase payment
  app.patch('/api/admin/membership-purchases/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { paymentStatus, paymentNote } = req.body ?? {};
    if (!PAYMENT_STATUSES.includes(paymentStatus as PaymentStatus)) {
      return res.status(400).json({ error: 'Invalid payment status.' });
    }
    const purchase = db.prepare('SELECT * FROM membership_purchases WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!purchase) return res.status(404).json({ error: 'Membership purchase not found.' });

    const plan = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(Number(purchase.plan_id)) as MembershipPlanRow | undefined;
    const now = new Date().toISOString();
    const cleanNote = typeof paymentNote === 'string' ? paymentNote.trim().slice(0, 200) : null;

    db.prepare(`
      UPDATE membership_purchases
      SET payment_status = ?, payment_note = COALESCE(?, payment_note), verified_by_admin_id = ?, updated_at = ?
      WHERE id = ?
    `).run(paymentStatus, cleanNote, paymentStatus === 'Payment Received' ? req.user!.id : null, now, id);

    if (paymentStatus === 'Payment Received' && plan) {
      const expiresAt = new Date(Date.now() + Number(plan.validity_days) * 24 * 60 * 60 * 1000).toISOString();
      db.prepare(
        'UPDATE users SET membership_tier = ?, membership_plan_id = ?, membership_issued_at = ?, membership_expires_at = ?, membership_card_name = COALESCE(membership_card_name, name) WHERE id = ?'
      ).run(plan.slug, plan.id, now, expiresAt, Number(purchase.user_id));
      db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
        Number(purchase.user_id),
        `${plan.name} Card Activated!`,
        `Payment verified! Your ${plan.name} Card (${plan.discount_pct}% Off) is now active until ${expiresAt.slice(0, 10)}.`,
        'membership',
        now
      );
    } else if (paymentStatus === 'Payment Not Received' || paymentStatus === 'Payment Rejected') {
      db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
        Number(purchase.user_id),
        `Membership ${paymentStatus}`,
        cleanNote || `Membership payment for ${String(purchase.plan_name)} marked as ${paymentStatus}.`,
        'membership',
        now
      );
    }

    logAdminActivity(
      req.user!,
      'VERIFY_MEMBERSHIP_PAYMENT',
      'membership_purchase',
      id,
      `Set membership purchase #${id} (${String(purchase.plan_name)}) to ${paymentStatus}`
    );
    res.json({ ok: true });
  });

  app.get('/api/admin/activity-logs', requireAuth, requireAdmin, (_req, res) => {
    const rows = db.prepare('SELECT * FROM admin_activity_logs ORDER BY id DESC LIMIT 100').all() as Array<Record<string, unknown>>;
    res.json({
      logs: rows.map((l) => ({
        id: Number(l.id),
        adminId: Number(l.admin_id),
        adminEmail: String(l.admin_email),
        action: String(l.action),
        targetType: String(l.target_type),
        targetId: l.target_id ? String(l.target_id) : null,
        details: String(l.details),
        createdAt: String(l.created_at),
      })),
    });
  });

  app.post('/api/admin/products', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const { title, subtitle, description, category, price, mrp, stock, isDeal, imageUrl, colors, sizes } = req.body ?? {};
    const cTitle = typeof title === 'string' ? title.trim() : '';
    const cSub = typeof subtitle === 'string' ? subtitle.trim() : 'Premium Quality';
    const cDesc = typeof description === 'string' ? description.trim() : cSub;
    const cCat = typeof category === 'string' ? category.trim() : 'Men Fashion';
    const nPrice = Math.max(1, Math.round(Number(price || 0)));
    const nMrp = Math.max(nPrice, Math.round(Number(mrp || nPrice)));
    const discountPct = nMrp > nPrice ? Math.round(((nMrp - nPrice) / nMrp) * 100) : 0;
    const nStock = Math.max(0, Math.round(Number(stock ?? 50)));
    const imgs = [safeImageUrl(String(imageUrl || '/src/assets/images/product_black_shirt_1797169636483.jpg'))];
    const cols = Array.isArray(colors) && colors.length > 0 ? colors.map(String) : ['Black', 'Blue'];
    const szs = Array.isArray(sizes) && sizes.length > 0 ? sizes.map(String) : ['S', 'M', 'L', 'XL'];

    if (!cTitle || nPrice <= 0) {
      return res.status(400).json({ error: 'Product title and positive price are required.' });
    }

    const result = db
      .prepare(`
        INSERT INTO products (
          title, subtitle, description, category, price, mrp, discount_pct,
          rating, ratings_count, assured, images_json, colors_json, sizes_json, stock, is_deal, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 4.5, 'New Arrival', 1, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        cTitle,
        cSub,
        cDesc,
        cCat,
        nPrice,
        nMrp,
        discountPct,
        JSON.stringify(imgs),
        JSON.stringify(cols),
        JSON.stringify(szs),
        nStock,
        isDeal ? 1 : 0,
        new Date().toISOString()
      );

    logAdminActivity(req.user!, 'CREATE_PRODUCT', 'product', Number(result.lastInsertRowid), `Added product "${cTitle}" (₹${nPrice})`);
    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ product: parseProductRow(created) });
  });

  app.patch('/api/admin/products/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'Product not found.' });

    const { title, subtitle, category, price, mrp, stock, isDeal } = req.body ?? {};
    const nextPrice = price !== undefined ? Math.max(1, Math.round(Number(price))) : Number(existing.price);
    const nextMrp = mrp !== undefined ? Math.max(nextPrice, Math.round(Number(mrp))) : Number(existing.mrp);
    const nextDisc = nextMrp > nextPrice ? Math.round(((nextMrp - nextPrice) / nextMrp) * 100) : 0;

    db.prepare(`
      UPDATE products SET title = ?, subtitle = ?, category = ?, price = ?, mrp = ?, discount_pct = ?, stock = ?, is_deal = ?
      WHERE id = ?
    `).run(
      typeof title === 'string' && title.trim() ? title.trim() : String(existing.title),
      typeof subtitle === 'string' && subtitle.trim() ? subtitle.trim() : String(existing.subtitle),
      typeof category === 'string' && category.trim() ? category.trim() : String(existing.category),
      nextPrice,
      nextMrp,
      nextDisc,
      stock !== undefined ? Math.max(0, Math.round(Number(stock))) : Number(existing.stock),
      isDeal !== undefined ? (isDeal ? 1 : 0) : Number(existing.is_deal),
      id
    );

    logAdminActivity(req.user!, 'UPDATE_PRODUCT', 'product', id, `Updated product #${id} (${String(existing.title)})`);
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ product: parseProductRow(updated) });
  });

  app.delete('/api/admin/products/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    logAdminActivity(req.user!, 'DELETE_PRODUCT', 'product', id, `Deleted product #${id}`);
    res.json({ ok: true });
  });

  function getAdminOrderCounts() {
    const counts = {
      all: 0,
      'Order Pending': 0,
      'Order Confirm': 0,
      'Out for Delivery': 0,
      'Order Delivered': 0,
      'Order Cancelled': 0,
      archived: 0,
    };
    const grouped = db
      .prepare('SELECT status, archived, COUNT(*) as c FROM orders GROUP BY status, archived')
      .all() as Array<{ status: string; archived: number; c: number }>;
    for (const g of grouped) {
      if (Number(g.archived) === 1) {
        counts.archived += Number(g.c);
      } else {
        counts.all += Number(g.c);
        if (g.status in counts) {
          counts[g.status as OrderStatus] = Number(g.c);
        }
      }
    }
    return counts;
  }

  function isOrderDeletable(order: { status: string; archived: number }): boolean {
    if (Number(order.archived) === 1) return true;
    return order.status === 'Order Delivered' || order.status === 'Order Cancelled';
  }

  function applyOrderStatusTransition(
    order: Record<string, unknown>,
    nextStatus: OrderStatus,
    admin: AuthedUser,
    deliveryPartnerId?: unknown,
    archived?: boolean
  ): { error?: string; statusCode?: number } {
    const isOnline = ['UPI', 'QR', 'Google Pay', 'PhonePe', 'Paytm'].includes(String(order.payment_method));
    const fulfillmentStatuses: OrderStatus[] = ['Order Confirm', 'Out for Delivery', 'Order Delivered'];
    if (isOnline && fulfillmentStatuses.includes(nextStatus) && String(order.payment_status) !== 'Payment Received') {
      return {
        statusCode: 400,
        error: `Cannot mark online order #${String(order.order_code)} as "${nextStatus}" before payment is verified ("Payment Received"). Current payment status: ${String(order.payment_status)}.`,
      };
    }

    let nextPartnerId = order.delivery_partner_id ? Number(order.delivery_partner_id) : null;
    let nextPartnerName = order.delivery_partner_name ? String(order.delivery_partner_name) : null;

    if (deliveryPartnerId !== undefined) {
      if (deliveryPartnerId === null || deliveryPartnerId === '' || deliveryPartnerId === 0) {
        nextPartnerId = null;
        nextPartnerName = null;
      } else {
        const partner = db
          .prepare("SELECT id, name FROM users WHERE id = ? AND role = 'delivery'")
          .get(Number(deliveryPartnerId)) as { id: number; name: string } | undefined;
        if (!partner) {
          return { statusCode: 400, error: 'Invalid delivery partner selected.' };
        }
        nextPartnerId = partner.id;
        nextPartnerName = partner.name;
      }
    }

    const prevStatus = String(order.status);
    if (nextStatus === 'Order Cancelled' && prevStatus !== 'Order Cancelled') {
      const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(Number(order.id)) as Array<{
        product_id: number;
        quantity: number;
      }>;
      const incStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
      for (const it of items) {
        incStock.run(it.quantity, it.product_id);
      }
    }

    const now = new Date().toISOString();
    const nextArchived = archived !== undefined ? (archived ? 1 : 0) : Number(order.archived ?? 0);
    const nextArchivedAt =
      archived !== undefined ? (archived ? now : null) : order.archived_at ? String(order.archived_at) : null;

    // Never auto-mark unpaid orders as Payment Received during order status updates
    db.prepare(
      'UPDATE orders SET status = ?, delivery_partner_id = ?, delivery_partner_name = ?, archived = ?, archived_at = ?, updated_at = ? WHERE id = ?'
    ).run(nextStatus, nextPartnerId, nextPartnerName, nextArchived, nextArchivedAt, now, Number(order.id));

    if (nextStatus !== prevStatus || (deliveryPartnerId !== undefined && nextPartnerId !== (order.delivery_partner_id ?? null))) {
      db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
        Number(order.user_id),
        `Order #${String(order.order_code)} · ${nextStatus}`,
        `Your order status is now ${nextStatus}${nextPartnerName ? ` (Partner: ${nextPartnerName})` : ''}.`,
        'order',
        now
      );
    }

    logAdminActivity(
      admin,
      archived !== undefined && nextStatus === prevStatus ? (archived ? 'ARCHIVE_ORDER' : 'UNARCHIVE_ORDER') : 'UPDATE_ORDER',
      'order',
      String(order.order_code),
      `Order status -> ${nextStatus}${nextPartnerName ? `, Partner: ${nextPartnerName}` : ''}${archived !== undefined ? `, archived=${Boolean(nextArchived)}` : ''}`
    );

    return {};
  }

  app.get('/api/admin/orders', requireAuth, requireAdmin, (req, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const paymentStatusFilter = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus.trim() : '';
    const searchFilter = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const archivedParam = typeof req.query.archived === 'string' ? req.query.archived.trim() : '0';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

    let sql = `
      SELECT o.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email
      FROM orders o
      JOIN users u ON u.id = o.user_id
      WHERE 1=1
    `;
    const params: (string | number)[] = [];

    if (archivedParam === '1') {
      sql += ' AND o.archived = 1';
    } else if (archivedParam !== 'all') {
      sql += ' AND o.archived = 0';
    }

    if (statusFilter && statusFilter !== 'All' && ORDER_STATUSES.includes(statusFilter as OrderStatus)) {
      sql += ' AND o.status = ?';
      params.push(statusFilter);
    }

    if (paymentStatusFilter && paymentStatusFilter !== 'All') {
      sql += ' AND o.payment_status = ?';
      params.push(paymentStatusFilter);
    }

    if (searchFilter) {
      const like = `%${searchFilter}%`;
      sql += ' AND (LOWER(o.order_code) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.phone) LIKE ? OR LOWER(o.address_json) LIKE ?)';
      params.push(like, like, like, like);
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      sql += ' AND substr(o.created_at, 1, 10) >= ?';
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      sql += ' AND substr(o.created_at, 1, 10) <= ?';
      params.push(dateTo);
    }

    sql += ' ORDER BY o.id DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json({
      orders: hydrateOrders(rows),
      counts: getAdminOrderCounts(),
    });
  });

  app.patch('/api/admin/orders/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const { status, deliveryPartnerId, archived } = req.body ?? {};
    if (status !== undefined && !ORDER_STATUSES.includes(status as OrderStatus)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }
    const nextStatus = (status !== undefined ? status : order.status) as OrderStatus;

    db.exec('BEGIN IMMEDIATE');
    try {
      const result = applyOrderStatusTransition(
        order,
        nextStatus,
        req.user!,
        deliveryPartnerId,
        typeof archived === 'boolean' ? archived : undefined
      );
      if (result.error) {
        db.exec('ROLLBACK');
        return res.status(result.statusCode || 400).json({ error: result.error });
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: 'Failed to update order.' });
    }

    const updated = db
      .prepare('SELECT o.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?')
      .get(id) as Record<string, unknown>;
    res.json({ order: hydrateOrders([updated])[0], counts: getAdminOrderCounts() });
  });

  app.delete('/api/admin/orders/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const order = db
      .prepare('SELECT id, order_code, status, archived FROM orders WHERE id = ?')
      .get(id) as { id: number; order_code: string; status: string; archived: number } | undefined;
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    if (!isOrderDeletable(order)) {
      return res.status(400).json({
        error: `Active order #${order.order_code} (${order.status}) cannot be deleted. Cancel, deliver, or archive it first.`,
      });
    }

    db.prepare('DELETE FROM orders WHERE id = ?').run(id);
    logAdminActivity(req.user!, 'DELETE_ORDER', 'order', order.order_code, `Deleted order #${order.order_code} (was ${order.status})`);
    res.json({ ok: true, counts: getAdminOrderCounts() });
  });

  app.post('/api/admin/orders/bulk', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const { orderIds, action, status } = req.body ?? {};
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one order.' });
    }
    const cleanIds = Array.from(new Set(orderIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    if (cleanIds.length === 0) {
      return res.status(400).json({ error: 'No valid order IDs provided.' });
    }
    if (!['archive', 'unarchive', 'delete', 'status'].includes(action)) {
      return res.status(400).json({ error: 'Invalid bulk action.' });
    }
    if (action === 'status' && !ORDER_STATUSES.includes(status as OrderStatus)) {
      return res.status(400).json({ error: 'Valid target order status required.' });
    }

    const placeholders = cleanIds.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM orders WHERE id IN (${placeholders})`)
      .all(...cleanIds) as Array<Record<string, unknown>>;

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Selected orders were not found.' });
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      if (action === 'delete') {
        const blocked = rows.filter((r) => !isOrderDeletable({ status: String(r.status), archived: Number(r.archived ?? 0) }));
        if (blocked.length > 0) {
          db.exec('ROLLBACK');
          const codes = blocked.slice(0, 3).map((b) => `#${String(b.order_code)} (${String(b.status)})`).join(', ');
          return res.status(400).json({
            error: `Cannot delete active orders: ${codes}. Cancel, deliver, or archive active orders first.`,
          });
        }
        db.prepare(`DELETE FROM orders WHERE id IN (${placeholders})`).run(...cleanIds);
        logAdminActivity(
          req.user!,
          'BULK_DELETE_ORDERS',
          'order',
          cleanIds.join(','),
          `Bulk deleted ${rows.length} order(s): ${rows.map((r) => `#${String(r.order_code)}`).join(', ')}`
        );
      } else if (action === 'archive' || action === 'unarchive') {
        const flag = action === 'archive' ? 1 : 0;
        const now = new Date().toISOString();
        db.prepare(`UPDATE orders SET archived = ?, archived_at = ?, updated_at = ? WHERE id IN (${placeholders})`).run(
          flag,
          flag ? now : null,
          now,
          ...cleanIds
        );
        logAdminActivity(
          req.user!,
          action === 'archive' ? 'BULK_ARCHIVE_ORDERS' : 'BULK_UNARCHIVE_ORDERS',
          'order',
          cleanIds.join(','),
          `${action === 'archive' ? 'Archived' : 'Unarchived'} ${rows.length} order(s)`
        );
      } else if (action === 'status') {
        for (const r of rows) {
          const outcome = applyOrderStatusTransition(r, status as OrderStatus, req.user!);
          if (outcome.error) {
            db.exec('ROLLBACK');
            return res.status(outcome.statusCode || 400).json({ error: outcome.error });
          }
        }
      }
      db.exec('COMMIT');
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      return res.status(500).json({ error: 'Bulk order action failed.' });
    }

    res.json({ ok: true, affected: rows.length, counts: getAdminOrderCounts() });
  });

  app.get('/api/admin/customers', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(`
        SELECT u.id, u.name, u.email, u.phone, u.membership_tier, u.membership_plan_id, u.membership_expires_at, u.wallet_balance, u.created_at,
               COUNT(o.id) as orders_count, COALESCE(SUM(o.total_amount), 0) as total_spent
        FROM users u
        LEFT JOIN orders o ON o.user_id = u.id
        WHERE u.role = 'customer'
        GROUP BY u.id
        ORDER BY u.id DESC
      `)
      .all() as Array<Record<string, unknown>>;

    res.json({
      customers: rows.map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        email: String(r.email),
        phone: String(r.phone),
        membershipTier: String(r.membership_tier),
        membershipPlanId: r.membership_plan_id ? Number(r.membership_plan_id) : null,
        membershipExpiresAt: r.membership_expires_at ? String(r.membership_expires_at) : null,
        walletBalance: Number(r.wallet_balance),
        createdAt: String(r.created_at),
        ordersCount: Number(r.orders_count),
        totalSpent: Number(r.total_spent),
      })),
    });
  });

  app.patch('/api/admin/customers/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { membershipTier, membershipPlanId, walletBonus } = req.body ?? {};
    const customer = db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'customer'").get(id) as
      | { id: number; name: string }
      | undefined;
    if (!customer) return res.status(404).json({ error: 'Customer not found.' });

    const now = new Date().toISOString();
    if (membershipPlanId === null || membershipTier === 'free') {
      db.prepare("UPDATE users SET membership_tier = 'free', membership_plan_id = NULL, membership_issued_at = NULL, membership_expires_at = NULL WHERE id = ?").run(id);
      logAdminActivity(req.user!, 'UPDATE_CUSTOMER_MEMBERSHIP', 'customer', id, `Reset ${customer.name} membership to Free`);
    } else if (membershipPlanId) {
      const plan = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(Number(membershipPlanId)) as MembershipPlanRow | undefined;
      if (!plan) return res.status(404).json({ error: 'Membership plan not found.' });
      const expiresAt = new Date(Date.now() + Number(plan.validity_days) * 24 * 60 * 60 * 1000).toISOString();
      db.prepare(
        'UPDATE users SET membership_tier = ?, membership_plan_id = ?, membership_issued_at = ?, membership_expires_at = ?, membership_card_name = COALESCE(membership_card_name, name) WHERE id = ?'
      ).run(plan.slug, plan.id, now, expiresAt, id);
      logAdminActivity(req.user!, 'UPDATE_CUSTOMER_MEMBERSHIP', 'customer', id, `Assigned ${plan.name} to ${customer.name}`);
    } else if (typeof membershipTier === 'string' && membershipTier !== 'free') {
      const plan = db.prepare('SELECT * FROM membership_plans WHERE slug = ?').get(membershipTier) as MembershipPlanRow | undefined;
      if (plan) {
        const expiresAt = new Date(Date.now() + Number(plan.validity_days) * 24 * 60 * 60 * 1000).toISOString();
        db.prepare(
          'UPDATE users SET membership_tier = ?, membership_plan_id = ?, membership_issued_at = ?, membership_expires_at = ?, membership_card_name = COALESCE(membership_card_name, name) WHERE id = ?'
        ).run(plan.slug, plan.id, now, expiresAt, id);
        logAdminActivity(req.user!, 'UPDATE_CUSTOMER_MEMBERSHIP', 'customer', id, `Assigned ${plan.name} to ${customer.name}`);
      }
    }
    if (typeof walletBonus === 'number' && Number.isInteger(walletBonus) && walletBonus !== 0) {
      db.prepare('UPDATE users SET wallet_balance = MAX(0, wallet_balance + ?) WHERE id = ?').run(walletBonus, id);
      logAdminActivity(req.user!, 'ADJUST_WALLET', 'customer', id, `Adjusted wallet by ₹${walletBonus} for ${customer.name}`);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/offers', requireAuth, requireAdmin, (_req, res) => {
    const rows = db.prepare('SELECT * FROM offers ORDER BY id DESC').all() as Array<Record<string, unknown>>;
    res.json({
      offers: rows.map((r) => ({
        id: Number(r.id),
        code: String(r.code),
        title: String(r.title),
        description: String(r.description),
        discountType: String(r.discount_type),
        discountValue: Number(r.discount_value),
        minOrder: Number(r.min_order),
        maxDiscount: Number(r.max_discount),
        memberOnly: Boolean(r.member_only),
        requiredPlanId: r.required_plan_id ? Number(r.required_plan_id) : null,
        isActive: Boolean(r.is_active),
      })),
    });
  });

  app.post('/api/admin/offers', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const { code, title, description, discountType, discountValue, minOrder, maxDiscount, memberOnly, requiredPlanId } = req.body ?? {};
    const cCode = typeof code === 'string' ? code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const cTitle = typeof title === 'string' ? title.trim() : '';
    const cDesc = typeof description === 'string' && description.trim() ? description.trim() : cTitle;
    const dType = discountType === 'percent' ? 'percent' : 'flat';
    const dVal = Math.max(1, Math.round(Number(discountValue || 0)));
    const mOrder = Math.max(0, Math.round(Number(minOrder || 0)));
    const mDisc = Math.max(dVal, Math.round(Number(maxDiscount || dVal)));
    const mOnly = memberOnly ? 1 : 0;
    const reqPlan = mOnly && requiredPlanId ? Number(requiredPlanId) : null;

    if (cCode.length < 3 || !cTitle) {
      return res.status(400).json({ error: 'Valid offer code and title required.' });
    }
    const exists = db.prepare('SELECT id FROM offers WHERE code = ?').get(cCode);
    if (exists) return res.status(409).json({ error: 'Offer code already exists.' });

    const r = db.prepare(`
      INSERT INTO offers (code, title, description, discount_type, discount_value, min_order, max_discount, member_only, required_plan_id, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(cCode, cTitle, cDesc, dType, dVal, mOrder, mDisc, mOnly, reqPlan, new Date().toISOString());

    logAdminActivity(req.user!, 'CREATE_OFFER', 'offer', Number(r.lastInsertRowid), `Created ${mOnly ? 'Member-Only ' : ''}offer ${cCode} (${cTitle})`);
    res.status(201).json({ ok: true });
  });

  app.patch('/api/admin/offers/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const isActive = Boolean(req.body?.isActive);
    db.prepare('UPDATE offers SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
    logAdminActivity(req.user!, 'TOGGLE_OFFER', 'offer', id, `Set offer #${id} active=${isActive}`);
    res.json({ ok: true });
  });

  app.delete('/api/admin/offers/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM offers WHERE id = ?').run(id);
    logAdminActivity(req.user!, 'DELETE_OFFER', 'offer', id, `Deleted offer #${id}`);
    res.json({ ok: true });
  });

  app.get('/api/admin/delivery-partners', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(`
        SELECT u.id, u.name, u.email, u.phone, u.created_at,
               COUNT(o.id) as assigned_count
        FROM users u
        LEFT JOIN orders o ON o.delivery_partner_id = u.id
        WHERE u.role = 'delivery'
        GROUP BY u.id
        ORDER BY u.id DESC
      `)
      .all() as Array<Record<string, unknown>>;
    res.json({
      partners: rows.map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        email: String(r.email),
        phone: String(r.phone),
        assignedCount: Number(r.assigned_count),
      })),
    });
  });

  app.post('/api/admin/delivery-partners', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const { name, email, phone, password } = req.body ?? {};
    const cName = typeof name === 'string' ? name.trim() : '';
    const cEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cPhone = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
    const cPass = typeof password === 'string' ? password : '';

    if (cName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cEmail) || cPhone.length < 10 || cPass.length < 6) {
      return res.status(400).json({ error: 'Valid name, email, 10-digit phone, and 6+ char password required.' });
    }
    const conflict = db.prepare('SELECT id FROM users WHERE email = ? OR phone = ?').get(cEmail, cPhone);
    if (conflict) return res.status(409).json({ error: 'Email or phone already registered.' });

    const r = db
      .prepare(`
        INSERT INTO users (name, email, phone, password_hash, role, membership_tier, wallet_balance, created_at)
        VALUES (?, ?, ?, ?, 'delivery', 'free', 0, ?)
      `)
      .run(cName, cEmail, cPhone, hashPassword(cPass), new Date().toISOString());

    logAdminActivity(req.user!, 'CREATE_PARTNER', 'delivery_partner', Number(r.lastInsertRowid), `Created delivery partner ${cName}`);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  // --- DELIVERY PARTNER PORTAL ROUTES (STRICTLY DELIVERY ROLE ONLY) ---
  app.get('/api/delivery/orders', requireAuth, requireDelivery, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT o.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email
        FROM orders o
        JOIN users u ON u.id = o.user_id
        WHERE o.archived = 0 AND (
          (o.delivery_partner_id = ? AND o.status IN ('Order Confirm', 'Out for Delivery', 'Order Delivered'))
          OR (o.delivery_partner_id IS NULL AND o.status = 'Order Confirm')
        )
        ORDER BY CASE WHEN o.delivery_partner_id = ? THEN 0 ELSE 1 END, o.id DESC
      `)
      .all(req.user!.id, req.user!.id) as Array<Record<string, unknown>>;
    res.json({ orders: hydrateOrders(rows) });
  });

  app.post('/api/delivery/orders/:id/claim', requireAuth, requireDelivery, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.exec('BEGIN IMMEDIATE');
    const order = db.prepare('SELECT id, delivery_partner_id, status, archived FROM orders WHERE id = ?').get(id) as
      | { id: number; delivery_partner_id: number | null; status: string; archived: number }
      | undefined;
    if (!order || Number(order.archived) === 1) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (order.status !== 'Order Confirm') {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Order is not confirmed for delivery yet.' });
    }
    if (order.delivery_partner_id && order.delivery_partner_id !== req.user!.id) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'Order already claimed by another delivery partner.' });
    }
    db.prepare('UPDATE orders SET delivery_partner_id = ?, delivery_partner_name = ?, updated_at = ? WHERE id = ?').run(
      req.user!.id,
      req.user!.name,
      new Date().toISOString(),
      id
    );
    db.exec('COMMIT');
    res.json({ ok: true });
  });

  app.patch('/api/delivery/orders/:id/status', requireAuth, requireDelivery, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status } = req.body ?? {};
    const allowed = ['Out for Delivery', 'Order Delivered'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'Invalid delivery status transition.' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND delivery_partner_id = ? AND archived = 0').get(id, req.user!.id) as
      | Record<string, unknown>
      | undefined;
    if (!order) {
      return res.status(403).json({ error: 'Claim this order first before updating its status.' });
    }

    const isOnline = ['UPI', 'QR', 'Google Pay', 'PhonePe', 'Paytm'].includes(String(order.payment_method));
    if (isOnline && String(order.payment_status) !== 'Payment Received') {
      return res.status(400).json({ error: 'Cannot advance delivery before online payment is verified.' });
    }

    const now = new Date().toISOString();
    // Never mark an unpaid online order as Payment Received; COD collected on delivery marks Payment Received
    const nextPayStatus =
      status === 'Order Delivered' && String(order.payment_method) === 'COD'
        ? 'Payment Received'
        : String(order.payment_status);

    db.prepare('UPDATE orders SET status = ?, payment_status = ?, updated_at = ? WHERE id = ?').run(
      status,
      nextPayStatus,
      now,
      id
    );

    db.prepare('INSERT INTO notifications (user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      Number(order.user_id),
      `Order #${String(order.order_code)} · ${status}`,
      status === 'Order Delivered'
        ? `Delivered by ${req.user!.name}. Thank you for shopping with NIMO!`
        : `Delivery Partner ${req.user!.name} updated your order to ${status}.`,
      'order',
      now
    );

    res.json({ ok: true });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error('API error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  // --- VITE / STATIC SERVING ---
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(path.join(distDir, 'index.html')));

  if (isProduction) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        let html = fs.readFileSync(templatePath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NIMO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
