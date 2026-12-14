import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.DB_PATH?.trim()
  ? path.resolve(process.env.DB_PATH.trim())
  : path.join(DATA_DIR, 'nimo.db');
const dbParentDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbParentDir)) {
  fs.mkdirSync(dbParentDir, { recursive: true });
}
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export const PAYMENT_STATUSES = [
  'Payment Pending',
  'Payment Verification',
  'Payment Received',
  'Payment Not Received',
  'Payment Rejected',
  'Refund Pending',
  'Refunded',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ORDER_STATUSES = [
  'Order Pending',
  'Order Confirm',
  'Out for Delivery',
  'Order Delivered',
  'Order Cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export function makeDefaultQrSvgDataUri(upiId = 'nimo.store@icici', merchantName = 'NIMO Store'): string {
  const safeUpi = upiId.replace(/[<>&"']/g, '');
  const safeName = merchantName.replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 240">
    <rect width="220" height="240" rx="16" fill="#FFFFFF"/>
    <rect x="20" y="16" width="180" height="180" rx="12" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
    <rect x="34" y="30" width="40" height="40" fill="#0F172A"/>
    <rect x="40" y="36" width="28" height="28" fill="#FFFFFF"/>
    <rect x="46" y="42" width="16" height="16" fill="#0F172A"/>
    <rect x="146" y="30" width="40" height="40" fill="#0F172A"/>
    <rect x="152" y="36" width="28" height="28" fill="#FFFFFF"/>
    <rect x="158" y="42" width="16" height="16" fill="#0F172A"/>
    <rect x="34" y="142" width="40" height="40" fill="#0F172A"/>
    <rect x="40" y="148" width="28" height="28" fill="#FFFFFF"/>
    <rect x="46" y="154" width="16" height="16" fill="#0F172A"/>
    <path d="M88 34h12v12H88zM108 38h14v18h-14zM128 46h10v10h-10zM86 64h22v12H86zM116 68h18v12h-18zM38 84h24v12H38zM70 86h28v14H70zM106 86h18v26h-18zM134 84h50v12h-50zM38 106h18v22H38zM66 108h28v14H66zM132 108h22v22h-22zM164 106h20v16h-20zM88 134h26v14H88zM124 138h22v14h-22zM156 134h28v16h-28zM86 156h18v24H86zM114 158h24v22h-24zM148 158h36v22h-36z" fill="#0B53EB"/>
    <rect x="92" y="92" width="36" height="24" rx="6" fill="#FFD600" stroke="#0B53EB" stroke-width="2"/>
    <text x="110" y="108" text-anchor="middle" fill="#0B53EB" font-family="sans-serif" font-size="11" font-weight="900">NIMO</text>
    <text x="110" y="214" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="11" font-weight="700">${safeName}</text>
    <text x="110" y="229" text-anchor="middle" fill="#475569" font-family="monospace" font-size="10">${safeUpi}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function tableHasColumn(table: string, col: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === col);
}

function getTableSql(table: string): string {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table) as { sql?: string } | undefined;
  return row?.sql || '';
}

function migrateExistingTablesIfNeeded() {
  const usersSql = getTableSql('users');
  if (usersSql && (usersSql.includes("CHECK(membership_tier IN") || !tableHasColumn('users', 'membership_plan_id'))) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          phone TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('customer', 'admin', 'delivery')),
          membership_tier TEXT NOT NULL DEFAULT 'free',
          membership_plan_id INTEGER,
          membership_card_name TEXT,
          membership_issued_at TEXT,
          membership_expires_at TEXT,
          wallet_balance INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
      `);
      db.exec(`
        INSERT INTO users_new (id, name, email, phone, password_hash, role, membership_tier, membership_plan_id, membership_card_name, membership_issued_at, membership_expires_at, wallet_balance, created_at)
        SELECT id, name, email, phone, password_hash, role, membership_tier, NULL, NULL, NULL, membership_expires_at, wallet_balance, created_at
        FROM users;
      `);
      db.exec('DROP TABLE users;');
      db.exec('ALTER TABLE users_new RENAME TO users;');
      db.exec('COMMIT;');
    } catch (e) {
      db.exec('ROLLBACK;');
      throw e;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  if (getTableSql('users')) {
    if (!tableHasColumn('users', 'membership_card_name')) {
      db.exec('ALTER TABLE users ADD COLUMN membership_card_name TEXT;');
    }
    if (!tableHasColumn('users', 'membership_issued_at')) {
      db.exec('ALTER TABLE users ADD COLUMN membership_issued_at TEXT;');
    }
    db.exec(`
      UPDATE users
      SET membership_issued_at = COALESCE(membership_issued_at, created_at)
      WHERE membership_tier != 'free' AND membership_issued_at IS NULL;
    `);
  }

  const ordersSql = getTableSql('orders');
  if (ordersSql && (!ordersSql.includes("'Order Pending'") || !tableHasColumn('orders', 'archived'))) {
    const hasUtr = tableHasColumn('orders', 'utr_number');
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE orders_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_code TEXT UNIQUE NOT NULL,
          user_id INTEGER NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('Order Pending', 'Order Confirm', 'Out for Delivery', 'Order Delivered', 'Order Cancelled')),
          subtotal INTEGER NOT NULL,
          discount_amount INTEGER NOT NULL DEFAULT 0,
          membership_discount INTEGER NOT NULL DEFAULT 0,
          coupon_code TEXT,
          delivery_fee INTEGER NOT NULL DEFAULT 0,
          total_amount INTEGER NOT NULL,
          payment_method TEXT NOT NULL,
          upi_app TEXT,
          upi_id TEXT,
          upi_txn_ref TEXT,
          utr_number TEXT,
          payment_status TEXT NOT NULL DEFAULT 'Payment Pending',
          payment_note TEXT,
          verified_by_admin_id INTEGER,
          verified_at TEXT,
          address_json TEXT NOT NULL,
          delivery_partner_id INTEGER,
          delivery_partner_name TEXT,
          archived INTEGER NOT NULL DEFAULT 0,
          archived_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
      `);
      db.exec(`
        INSERT INTO orders_new (
          id, order_code, user_id, status, subtotal, discount_amount, membership_discount,
          coupon_code, delivery_fee, total_amount, payment_method, upi_app, upi_id,
          upi_txn_ref, utr_number, payment_status, payment_note, verified_by_admin_id, verified_at,
          address_json, delivery_partner_id, delivery_partner_name, archived, archived_at, created_at, updated_at
        )
        SELECT
          id, order_code, user_id,
          CASE
            WHEN status IN ('Awaiting Verification', 'Processing', 'Payment Not Received', 'Order Pending') THEN 'Order Pending'
            WHEN status IN ('Confirmed', 'Shipped', 'Order Confirm') THEN 'Order Confirm'
            WHEN status = 'Out for Delivery' THEN 'Out for Delivery'
            WHEN status IN ('Delivered', 'Order Delivered') THEN 'Order Delivered'
            WHEN status IN ('Cancelled', 'Order Cancelled') THEN 'Order Cancelled'
            ELSE 'Order Pending'
          END,
          subtotal, discount_amount, membership_discount,
          coupon_code, delivery_fee, total_amount, payment_method, upi_app, upi_id,
          upi_txn_ref, ${hasUtr ? 'utr_number' : 'upi_txn_ref'},
          CASE
            WHEN payment_status = 'Paid' THEN 'Payment Received'
            WHEN payment_status = 'Pending on Delivery' THEN 'Payment Pending'
            ELSE payment_status
          END,
          ${hasUtr ? 'payment_note' : 'NULL'},
          ${hasUtr ? 'verified_by_admin_id' : 'NULL'},
          ${hasUtr ? 'verified_at' : 'NULL'},
          address_json, delivery_partner_id, delivery_partner_name, 0, NULL, created_at, updated_at
        FROM orders;
      `);
      db.exec('DROP TABLE orders;');
      db.exec('ALTER TABLE orders_new RENAME TO orders;');
      db.exec('COMMIT;');
    } catch (e) {
      db.exec('ROLLBACK;');
      throw e;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  if (getTableSql('offers')) {
    if (!tableHasColumn('offers', 'member_only')) {
      db.exec('ALTER TABLE offers ADD COLUMN member_only INTEGER NOT NULL DEFAULT 0;');
    }
    if (!tableHasColumn('offers', 'required_plan_id')) {
      db.exec('ALTER TABLE offers ADD COLUMN required_plan_id INTEGER;');
    }
  }
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('customer', 'admin', 'delivery')),
      membership_tier TEXT NOT NULL DEFAULT 'free',
      membership_plan_id INTEGER,
      membership_card_name TEXT,
      membership_issued_at TEXT,
      membership_expires_at TEXT,
      wallet_balance INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      price INTEGER NOT NULL,
      mrp INTEGER NOT NULL,
      discount_pct INTEGER NOT NULL,
      rating REAL NOT NULL DEFAULT 4.4,
      ratings_count TEXT NOT NULL DEFAULT '1.2L+ ratings',
      assured INTEGER NOT NULL DEFAULT 1,
      images_json TEXT NOT NULL,
      colors_json TEXT NOT NULL,
      sizes_json TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 50,
      is_deal INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      selected_color TEXT NOT NULL,
      selected_size TEXT NOT NULL,
      selected INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wishlist (
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, product_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      line1 TEXT NOT NULL,
      line2 TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      pincode TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Home',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS membership_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      price INTEGER NOT NULL,
      discount_pct INTEGER NOT NULL,
      min_order INTEGER NOT NULL DEFAULT 0,
      max_discount INTEGER NOT NULL DEFAULT 400,
      validity_days INTEGER NOT NULL DEFAULT 365,
      card_bg_color TEXT NOT NULL DEFAULT '#18181B',
      card_accent_color TEXT NOT NULL DEFAULT '#FFD600',
      card_text_color TEXT NOT NULL DEFAULT '#FFFFFF',
      badge_label TEXT NOT NULL DEFAULT 'Member',
      benefits_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS membership_purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan_id INTEGER NOT NULL,
      plan_name TEXT NOT NULL,
      amount INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      upi_app TEXT,
      utr_number TEXT,
      payment_status TEXT NOT NULL DEFAULT 'Payment Verification',
      payment_note TEXT,
      verified_by_admin_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (plan_id) REFERENCES membership_plans(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('flat', 'percent')),
      discount_value INTEGER NOT NULL,
      min_order INTEGER NOT NULL DEFAULT 0,
      max_discount INTEGER NOT NULL DEFAULT 500,
      banner_title TEXT,
      banner_subtitle TEXT,
      banner_cta TEXT,
      member_only INTEGER NOT NULL DEFAULT 0,
      required_plan_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Order Pending', 'Order Confirm', 'Out for Delivery', 'Order Delivered', 'Order Cancelled')),
      subtotal INTEGER NOT NULL,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      membership_discount INTEGER NOT NULL DEFAULT 0,
      coupon_code TEXT,
      delivery_fee INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      upi_app TEXT,
      upi_id TEXT,
      upi_txn_ref TEXT,
      utr_number TEXT,
      payment_status TEXT NOT NULL DEFAULT 'Payment Pending',
      payment_note TEXT,
      verified_by_admin_id INTEGER,
      verified_at TEXT,
      address_json TEXT NOT NULL,
      delivery_partner_id INTEGER,
      delivery_partner_name TEXT,
      archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      image TEXT NOT NULL,
      selected_color TEXT NOT NULL,
      selected_size TEXT NOT NULL,
      price INTEGER NOT NULL,
      mrp INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payment_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      merchant_name TEXT NOT NULL DEFAULT 'NIMO Store',
      upi_id TEXT NOT NULL DEFAULT 'nimo.store@icici',
      qr_code_image TEXT NOT NULL,
      upi_enabled INTEGER NOT NULL DEFAULT 1,
      qr_enabled INTEGER NOT NULL DEFAULT 1,
      gpay_enabled INTEGER NOT NULL DEFAULT 1,
      gpay_details_json TEXT NOT NULL,
      phonepe_enabled INTEGER NOT NULL DEFAULT 1,
      phonepe_details_json TEXT NOT NULL,
      paytm_enabled INTEGER NOT NULL DEFAULT 1,
      paytm_details_json TEXT NOT NULL,
      wallet_enabled INTEGER NOT NULL DEFAULT 1,
      cod_enabled INTEGER NOT NULL DEFAULT 1,
      instructions TEXT NOT NULL,
      require_utr INTEGER NOT NULL DEFAULT 1,
      min_utr_length INTEGER NOT NULL DEFAULT 8,
      verification_mode TEXT NOT NULL DEFAULT 'manual',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL,
      admin_email TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      caption TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      product_id INTEGER NOT NULL,
      thumbnail_url TEXT NOT NULL,
      badge_text TEXT NOT NULL DEFAULT 'Trending',
      likes_count INTEGER NOT NULL DEFAULT 0,
      shares_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reel_likes (
      user_id INTEGER NOT NULL,
      reel_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, reel_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reel_id) REFERENCES reels(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'promo',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  migrateExistingTablesIfNeeded();
  seedInitialData();
}

export function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  const existing = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('session_secret') as { value: string } | undefined;
  if (existing?.value) {
    return existing.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)').run('session_secret', generated);
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('session_secret') as { value: string };
  return row.value;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function makeProductSvgDataUri(label: string, bg: string, accent: string, kind: 'sneaker' | 'watch' | 'earbuds' | 'hoodie'): string {
  let iconSvg = '';
  if (kind === 'sneaker') {
    iconSvg = `
      <path d="M55 150 C65 110, 95 95, 130 108 L175 130 C205 135, 225 142, 232 160 C235 170, 224 178, 206 178 L58 178 C46 178, 46 164, 55 150 Z" fill="${accent}" stroke="#0F172A" stroke-width="5"/>
      <path d="M48 168 L232 168" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/>
      <path d="M120 112 L135 128 M136 117 L150 132" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
    `;
  } else if (kind === 'watch') {
    iconSvg = `
      <rect x="115" y="45" width="50" height="45" rx="8" fill="#1E293B"/>
      <rect x="115" y="190" width="50" height="45" rx="8" fill="#1E293B"/>
      <rect x="92" y="80" width="96" height="120" rx="26" fill="#0F172A" stroke="${accent}" stroke-width="6"/>
      <rect x="104" y="94" width="72" height="92" rx="16" fill="#1D4ED8"/>
      <text x="140" y="148" text-anchor="middle" fill="#FFD600" font-family="sans-serif" font-size="24" font-weight="bold">10:09</text>
    `;
  } else if (kind === 'earbuds') {
    iconSvg = `
      <rect x="85" y="80" width="110" height="120" rx="34" fill="#0F172A" stroke="#334155" stroke-width="4"/>
      <rect x="92" y="114" width="96" height="4" fill="#334155"/>
      <circle cx="140" cy="146" r="8" fill="${accent}"/>
      <circle cx="118" cy="100" r="10" fill="#E2E8F0"/>
      <circle cx="162" cy="100" r="10" fill="#E2E8F0"/>
    `;
  } else {
    iconSvg = `
      <path d="M90 78 L115 62 Q140 78 165 62 L190 78 L220 120 L195 135 L184 112 L184 205 L96 205 L96 112 L85 135 L60 120 Z" fill="${accent}" stroke="#0F172A" stroke-width="4"/>
      <path d="M116 66 Q140 94 164 66" fill="none" stroke="#0F172A" stroke-width="4"/>
    `;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 280"><rect width="280" height="280" fill="${bg}"/>${iconSvg}<text x="140" y="255" text-anchor="middle" fill="#475569" font-family="sans-serif" font-size="13" font-weight="600">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function seedInitialData() {
  const now = new Date().toISOString();

  // Payment settings singleton
  const paySettingsCount = (db.prepare('SELECT COUNT(*) as c FROM payment_settings').get() as { c: number }).c;
  if (paySettingsCount === 0) {
    db.prepare(`
      INSERT INTO payment_settings (
        id, merchant_name, upi_id, qr_code_image,
        upi_enabled, qr_enabled, gpay_enabled, gpay_details_json,
        phonepe_enabled, phonepe_details_json, paytm_enabled, paytm_details_json,
        wallet_enabled, cod_enabled, instructions, require_utr, min_utr_length, verification_mode, updated_at
      ) VALUES (1, ?, ?, ?, 1, 1, 1, ?, 1, ?, 1, ?, 1, 1, ?, 1, 8, 'manual', ?)
    `).run(
      'NIMO Shopping Official',
      'nimo.store@icici',
      makeDefaultQrSvgDataUri('nimo.store@icici', 'NIMO Shopping Official'),
      JSON.stringify({ upiId: 'nimo.gpay@okicici', label: 'Google Pay', note: 'Pay via GPay & enter 12-digit UTR' }),
      JSON.stringify({ upiId: 'nimo.phonepe@ybl', label: 'PhonePe', note: 'Pay via PhonePe & enter UTR number' }),
      JSON.stringify({ upiId: 'nimo.paytm@paytm', label: 'Paytm', note: 'Pay via Paytm UPI & submit Transaction ID' }),
      'Scan the official NIMO QR code or pay to the Merchant UPI ID. Enter your 12-digit UTR / Transaction ID to submit for verification. Orders are confirmed only after payment verification.',
      now
    );
  }

  // Membership plans
  const planCount = (db.prepare('SELECT COUNT(*) as c FROM membership_plans').get() as { c: number }).c;
  if (planCount === 0) {
    const insertPlan = db.prepare(`
      INSERT INTO membership_plans (
        slug, name, tagline, price, discount_pct, min_order, max_discount, validity_days,
        card_bg_color, card_accent_color, card_text_color, badge_label, benefits_json, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    insertPlan.run(
      'silver',
      'NIMO Silver',
      'Get 15% Extra Discount',
      149,
      15,
      299,
      200,
      180,
      '#1E293B',
      '#E2E8F0',
      '#FFFFFF',
      'Silver Member',
      JSON.stringify([
        '15% extra discount on orders above ₹299 (up to ₹200/order)',
        'Access to Silver Member coupon drops',
        'Valid for 180 days from activation',
      ]),
      now,
      now
    );
    insertPlan.run(
      'gold',
      'NIMO Gold',
      'Get 30% Discount',
      299,
      30,
      0,
      400,
      365,
      '#18181B',
      '#FFD600',
      '#FFFFFF',
      'Gold Member',
      JSON.stringify([
        '30% instant discount on every order (up to ₹400/order)',
        'Priority dispatch & express delivery support',
        'Exclusive Gold Member-Only coupon access',
        'Valid for 365 days from activation',
      ]),
      now,
      now
    );
  }

  // Link any existing users with silver/gold membership_tier to matching plan_id if missing
  db.exec(`
    UPDATE users
    SET membership_plan_id = (SELECT id FROM membership_plans WHERE slug = users.membership_tier LIMIT 1)
    WHERE membership_plan_id IS NULL AND membership_tier != 'free';
  `);

  const productCount = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  if (productCount === 0) {
    const insertProduct = db.prepare(`
      INSERT INTO products (
        title, subtitle, description, category, price, mrp, discount_pct,
        rating, ratings_count, assured, images_json, colors_json, sizes_json,
        stock, is_deal, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedProducts = [
      {
        title: "Men's Stylish Shirt",
        subtitle: "Premium Cotton Fabric",
        description: "Tailored slim-fit button-down shirt crafted from 100% breathable premium cotton. Ideal for smart-casual workdays and evening outings with crisp collar structure and reinforced stitching.",
        category: "Men Fashion",
        price: 399,
        mrp: 1499,
        discount_pct: 73,
        rating: 4.4,
        ratings_count: "1.2L+ ratings",
        assured: 1,
        images: [
          "/src/assets/images/product_model_shirt_1797169636382.jpg",
          "/src/assets/images/product_black_shirt_1797169636483.jpg",
          "/src/assets/images/product_blue_tshirt_1797169636664.jpg",
          "/src/assets/images/product_blue_jeans_1797169637707.jpg",
          "/src/assets/images/product_white_sneakers_1797169636683.jpg"
        ],
        colors: ["Black", "Navy Blue", "Charcoal"],
        sizes: ["S", "M", "L", "XL"],
        stock: 85,
        is_deal: 1,
      },
      {
        title: "Men Shirt",
        subtitle: "Black Color · Slim Cotton Polo",
        description: "Minimalist jet-black collared half-sleeve shirt with soft matte finish and comfortable everyday fit. Wrinkle-resistant cotton blend.",
        category: "Men Fashion",
        price: 299,
        mrp: 999,
        discount_pct: 70,
        rating: 4.5,
        ratings_count: "84K+ ratings",
        assured: 1,
        images: [
          "/src/assets/images/product_black_shirt_1797169636483.jpg",
          "/src/assets/images/product_model_shirt_1797169636382.jpg",
          "/src/assets/images/product_blue_tshirt_1797169636664.jpg"
        ],
        colors: ["Black Color", "Slate Gray"],
        sizes: ["S", "M", "L", "XL"],
        stock: 120,
        is_deal: 1,
      },
      {
        title: "Sports Shoes",
        subtitle: "White · Breathable Cushion Sneakers",
        description: "Lightweight white low-top sneakers with memory-foam footbed, anti-slip rubber outsole, and sleek streetwear silhouette.",
        category: "Shoes",
        price: 999,
        mrp: 2499,
        discount_pct: 60,
        rating: 4.6,
        ratings_count: "65K+ ratings",
        assured: 1,
        images: [
          "/src/assets/images/product_white_sneakers_1797169636683.jpg",
          makeProductSvgDataUri("White Cushion Sole", "#F8FAFC", "#0B53EB", "sneaker"),
          "/src/assets/images/product_blue_jeans_1797169637707.jpg"
        ],
        colors: ["White", "Ice Gray"],
        sizes: ["7", "8", "9", "10"],
        stock: 64,
        is_deal: 1,
      },
      {
        title: "Slim Fit Blue Jeans",
        subtitle: "Stretch Comfort Mid-Wash Denim",
        description: "Classic five-pocket mid-wash indigo denim jeans engineered with 2% elastane for unrestricted movement and all-day shape retention.",
        category: "Jeans",
        price: 699,
        mrp: 1499,
        discount_pct: 53,
        rating: 4.3,
        ratings_count: "48K+ ratings",
        assured: 1,
        images: [
          "/src/assets/images/product_blue_jeans_1797169637707.jpg",
          "/src/assets/images/product_model_shirt_1797169636382.jpg",
          "/src/assets/images/product_white_sneakers_1797169636683.jpg"
        ],
        colors: ["Indigo Blue", "Midnight Wash"],
        sizes: ["30", "32", "34", "36"],
        stock: 92,
        is_deal: 1,
      },
      {
        title: "Royal Blue Crew T-Shirt",
        subtitle: "100% Super Combed Cotton",
        description: "Vibrant NIMO cobalt blue everyday crew-neck tee. Pre-shrunk 180 GSM bio-washed cotton for ultra-soft skin feel.",
        category: "T-Shirt",
        price: 349,
        mrp: 899,
        discount_pct: 61,
        rating: 4.5,
        ratings_count: "92K+ ratings",
        assured: 1,
        images: [
          "/src/assets/images/product_blue_tshirt_1797169636664.jpg",
          "/src/assets/images/product_black_shirt_1797169636483.jpg",
          "/src/assets/images/product_blue_jeans_1797169637707.jpg"
        ],
        colors: ["Royal Blue", "Jet Black"],
        sizes: ["S", "M", "L", "XL"],
        stock: 140,
        is_deal: 1,
      },
      {
        title: "Crimson Runner Sneakers",
        subtitle: "Red & Black · High-Grip Running Shoe",
        description: "Responsive cushioned running sneakers designed for daily road miles and gym training with breathable mesh upper.",
        category: "Shoes",
        price: 1199,
        mrp: 2999,
        discount_pct: 60,
        rating: 4.4,
        ratings_count: "31K+ ratings",
        assured: 1,
        images: [
          makeProductSvgDataUri("NIMO Pro Runner", "#FEF2F2", "#DC2626", "sneaker"),
          "/src/assets/images/product_white_sneakers_1797169636683.jpg"
        ],
        colors: ["Red/Black", "Midnight Black"],
        sizes: ["7", "8", "9", "10"],
        stock: 45,
        is_deal: 0,
      },
      {
        title: "NIMO Smart Watch Pro",
        subtitle: "AMOLED Display · Bluetooth Calling",
        description: "1.85-inch vivid AMOLED smartwatch with 7-day battery life, SpO2 & heart rate tracking, and IP68 water resistance.",
        category: "Watches",
        price: 1499,
        mrp: 3999,
        discount_pct: 63,
        rating: 4.6,
        ratings_count: "27K+ ratings",
        assured: 1,
        images: [
          makeProductSvgDataUri("AMOLED Smart Watch", "#EFF6FF", "#FFD600", "watch")
        ],
        colors: ["Matte Black", "Cobalt Strap"],
        sizes: ["One Size"],
        stock: 38,
        is_deal: 0,
      },
      {
        title: "NIMO Buds ANC",
        subtitle: "Active Noise Cancellation · 40H Battery",
        description: "Deep bass wireless earbuds with environmental noise cancellation, low-latency gaming mode, and USB-C fast charging.",
        category: "Electronics",
        price: 1299,
        mrp: 3499,
        discount_pct: 63,
        rating: 4.5,
        ratings_count: "19K+ ratings",
        assured: 1,
        images: [
          makeProductSvgDataUri("NIMO Buds ANC", "#F1F5F9", "#0B53EB", "earbuds")
        ],
        colors: ["Obsidian Black", "Pearl White"],
        sizes: ["One Size"],
        stock: 52,
        is_deal: 0,
      },
      {
        title: "Urban Heavyweight Hoodie",
        subtitle: "320 GSM Fleece · Relaxed Streetwear Fit",
        description: "Cozy brushed-fleece pullover hoodie featured in our Big Saving Days lookbook. Structured hood and kangaroo pocket.",
        category: "Men Fashion",
        price: 799,
        mrp: 1999,
        discount_pct: 60,
        rating: 4.7,
        ratings_count: "41K+ ratings",
        assured: 1,
        images: [
          makeProductSvgDataUri("Heavyweight Hoodie", "#F8FAFC", "#1E293B", "hoodie"),
          "/src/assets/images/nimo_promo_hero_1797169636805.jpg"
        ],
        colors: ["Jet Black", "Royal Blue"],
        sizes: ["M", "L", "XL"],
        stock: 60,
        is_deal: 0,
      }
    ];

    for (const p of seedProducts) {
      insertProduct.run(
        p.title,
        p.subtitle,
        p.description,
        p.category,
        p.price,
        p.mrp,
        p.discount_pct,
        p.rating,
        p.ratings_count,
        p.assured,
        JSON.stringify(p.images),
        JSON.stringify(p.colors),
        JSON.stringify(p.sizes),
        p.stock,
        p.is_deal,
        now
      );
    }
  }

  const offerCount = (db.prepare('SELECT COUNT(*) as c FROM offers').get() as { c: number }).c;
  if (offerCount === 0) {
    const insertOffer = db.prepare(`
      INSERT INTO offers (
        code, title, description, discount_type, discount_value,
        min_order, max_discount, banner_title, banner_subtitle, banner_cta, member_only, required_plan_id, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertOffer.run(
      'NIMO50',
      '₹50 Off on Orders above ₹999',
      'Instant ₹50 discount on orders totaling ₹999 or more.',
      'flat',
      50,
      999,
      50,
      'Big Saving Days',
      'Up to 70% OFF',
      'Shop Now',
      0,
      null,
      1,
      now
    );
    insertOffer.run(
      'SAVE100',
      'Flat ₹100 Off',
      'Save ₹100 on fashion & footwear orders above ₹1,499.',
      'flat',
      100,
      1499,
      100,
      'Super Saver Fest',
      'Flat ₹100 Extra Off',
      'Explore Deals',
      0,
      null,
      1,
      now
    );
    insertOffer.run(
      'WELCOME20',
      '20% Off Welcome Offer',
      'Get 20% extra discount up to ₹250 on any NIMO order.',
      'percent',
      20,
      499,
      250,
      'New Member Bonus',
      'Extra 20% OFF Today',
      'Grab Offer',
      0,
      null,
      1,
      now
    );
    insertOffer.run(
      'GOLD150',
      'Member Exclusive: Flat ₹150 Off',
      'Special extra ₹150 off exclusively for active NIMO Membership Card holders on orders ₹799+.',
      'flat',
      150,
      799,
      150,
      'VIP Member Reward',
      'Extra ₹150 Member Bonus',
      'Apply GOLD150',
      1,
      null,
      1,
      now
    );
  }

  const reelCount = (db.prepare('SELECT COUNT(*) as c FROM reels').get() as { c: number }).c;
  if (reelCount === 0) {
    const products = db.prepare('SELECT id, title, images_json FROM products ORDER BY id ASC').all() as Array<{ id: number; title: string; images_json: string }>;
    if (products.length > 0) {
      const insertReel = db.prepare(`
        INSERT INTO reels (title, caption, creator_name, product_id, thumbnail_url, badge_text, likes_count, shares_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const sampleReels = [
        {
          title: "Smart Casual Black Shirt Lookbook",
          caption: "Tailored 100% cotton black shirt paired with dark shades. Now 73% OFF on NIMO!",
          creator: "@nimo.style",
          productIdx: 0,
          thumb: "/src/assets/images/product_model_shirt_1797169636382.jpg",
          badge: "73% OFF Deal",
          likes: 1420,
          shares: 312,
        },
        {
          title: "Clean White Sneakers Unboxing",
          caption: "Ultra-lightweight white leather kicks under ₹999. Comfort tested all day!",
          creator: "@urbankicks.in",
          productIdx: 2,
          thumb: "/src/assets/images/product_white_sneakers_1797169636683.jpg",
          badge: "Bestseller",
          likes: 980,
          shares: 185,
        },
        {
          title: "Everyday Denim Fit Check",
          caption: "Stretch slim-fit blue jeans that move with you from desk to dinner.",
          creator: "@denim.studio",
          productIdx: 3,
          thumb: "/src/assets/images/product_blue_jeans_1797169637707.jpg",
          badge: "Trending",
          likes: 760,
          shares: 140,
        },
        {
          title: "Big Saving Days Hoodie Drop",
          caption: "Heavyweight 320 GSM streetwear hoodie — grab yours before stock runs out!",
          creator: "@nimo.official",
          productIdx: Math.min(8, products.length - 1),
          thumb: "/src/assets/images/nimo_promo_hero_1797169636805.jpg",
          badge: "Flash Drop",
          likes: 2150,
          shares: 540,
        },
      ];
      for (const r of sampleReels) {
        const prod = products[r.productIdx] || products[0];
        insertReel.run(r.title, r.caption, r.creator, prod.id, r.thumb, r.badge, r.likes, r.shares, now);
      }
    }
  }

  const notifCount = (db.prepare('SELECT COUNT(*) as c FROM notifications').get() as { c: number }).c;
  if (notifCount === 0) {
    const insertNotif = db.prepare(`
      INSERT INTO notifications (user_id, title, body, type, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertNotif.run(null, 'Big Saving Days Live!', 'Up to 70% OFF on Men Fashion, Shoes & Jeans. Apply NIMO50 at checkout.', 'promo', 0, now);
    insertNotif.run(null, 'Gold Member Perk', 'Activate Gold Membership to unlock 30% instant member savings on every order.', 'membership', 0, now);
  }
}
