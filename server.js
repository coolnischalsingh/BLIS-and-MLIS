// backend/server.js — Main Express Server, Open-Entry API, Razorpay & Signed PDF Access
import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pg from 'pg';
import Razorpay from 'razorpay';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  requireRole,
  createStudyAsset,
  validateAssignmentUploadMeta,
} from './admin-and-pipeline.js';

const { Pool } = pg;
const app = express();

// Database Pool
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

// Razorpay & Private S3/R2 Clients
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || '',
  key_secret: process.env.RAZORPAY_KEY_SECRET || '',
});

const s3 = new S3Client({
  region: process.env.AWS_REGION || 'auto',
  ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT } : {}),
  credentials:
    process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
      ? {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
});

// Security & Middleware
app.use(helmet());
app.use(
  cors({
    origin: process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',') : '*',
    credentials: true,
  })
);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
});

// Razorpay Webhook MUST use raw body BEFORE express.json() so HMAC signature matches exact bytes
app.post(
  '/api/v1/webhooks/razorpay',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    try {
      const signature = req.headers['x-razorpay-signature'];
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
      if (!signature || !secret) {
        return res.status(401).json({ error: 'WEBHOOK_AUTH_MISSING' });
      }

      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(req.body)
        .digest('hex');

      const sigBuf = Buffer.from(String(signature), 'utf8');
      const expBuf = Buffer.from(expectedSignature, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(401).json({ error: 'INVALID_WEBHOOK_SIGNATURE' });
      }

      const event = JSON.parse(req.body.toString('utf8'));
      const eventId = req.headers['x-razorpay-event-id'] || event.id || `${event.event}_${Date.now()}`;

      if (event.event === 'payment.captured') {
        const payment = event.payload?.payment?.entity;
        if (payment?.order_id) {
          const client = await db.connect();
          try {
            await client.query('BEGIN');
            const updatedOrder = await client.query(
              `UPDATE payment_orders
               SET status = 'PAID',
                   gateway_payment_id = $1,
                   webhook_event_id = $2,
                   paid_at = NOW()
               WHERE gateway_order_id = $3
                 AND status != 'PAID'
               RETURNING user_id`,
              [payment.id, String(eventId), payment.order_id]
            );

            if (updatedOrder.rowCount > 0) {
              await client.query(
                `UPDATE users
                 SET role = 'STUDENT_PRO'
                 WHERE id = $1
                   AND role != 'ADMIN_CURATOR'`,
                [updatedOrder.rows[0].user_id]
              );
            }
            await client.query('COMMIT');
          } catch (txErr) {
            await client.query('ROLLBACK');
            throw txErr;
          } finally {
            client.release();
          }
        }
      }

      return res.status(200).json({ received: true });
    } catch (err) {
      console.error('Webhook error:', err);
      return res.status(500).json({ error: 'WEBHOOK_PROCESSING_FAILED' });
    }
  }
);

// Standard JSON parser for regular API routes
app.use('/api/', apiLimiter, express.json({ limit: '1mb' }));

// Optional/Demo Auth Middleware (Replace with production JWT/session verification)
function attachOptionalUser(req, _res, next) {
  const demoRole = req.headers['x-demo-role'];
  const demoUserId = req.headers['x-demo-user-id'];
  const demoEmail = req.headers['x-demo-email'];

  if (demoUserId) {
    req.user = {
      id: String(demoUserId),
      email: demoEmail ? String(demoEmail) : 'student@example.in',
      role:
        demoRole === 'ADMIN_CURATOR'
          ? 'ADMIN_CURATOR'
          : demoRole === 'STUDENT_PRO'
          ? 'STUDENT_PRO'
          : 'STUDENT_FREE',
    };
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user || !req.user.id) {
    return res.status(401).json({
      error: 'AUTH_REQUIRED',
      message: 'इस सुविधा के लिए कृपया लॉगिन करें।',
    });
  }
  next();
}

app.use(attachOptionalUser);

// Health Check
app.get('/api/v1/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ ok: true, service: 'ignou-lis-backend' });
  } catch {
    res.status(500).json({ ok: false, error: 'DB_UNAVAILABLE' });
  }
});

// 1. Open-Entry Public Courses Endpoint (No login required)
app.get('/api/v1/public/courses', async (req, res) => {
  try {
    const { programme, search = '', lang = 'hi' } = req.query;
    const params = [];
    const where = [];

    if (programme && ['BLIS', 'MLIS'].includes(String(programme).toUpperCase())) {
      params.push(String(programme).toUpperCase());
      where.push(`programme = $${params.length}`);
    }

    if (String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      const idx = params.length;
      where.push(
        `(course_code ILIKE $${idx} OR title_en ILIKE $${idx} OR title_hi ILIKE $${idx})`
      );
    }

    const sql = `
      SELECT id, programme, course_code, title_en, title_hi, course_type, credits
      FROM courses
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY id ASC
    `;

    const result = await db.query(sql, params);
    res.json({
      lang: lang === 'en' ? 'en' : 'hi',
      count: result.rowCount,
      courses: result.rows,
    });
  } catch (err) {
    console.error('Courses query error:', err);
    res.status(500).json({ error: 'COURSES_FETCH_FAILED' });
  }
});

// 2. Course Syllabus & Study Assets Metadata
app.get('/api/v1/public/courses/:courseCode/syllabus', async (req, res) => {
  try {
    const courseCode = String(req.params.courseCode).toUpperCase();
    const courseRes = await db.query(
      'SELECT id, programme, course_code, title_en, title_hi, course_type, credits FROM courses WHERE course_code = $1',
      [courseCode]
    );

    if (courseRes.rowCount === 0) {
      return res.status(404).json({ error: 'COURSE_NOT_FOUND' });
    }

    // Never expose raw private_s3_key values to public catalog responses
    const assetsRes = await db.query(
      `SELECT id, course_code, block_no, unit_no, title_en, title_hi, asset_type, access_tier, egyankosh_url
       FROM study_assets
       WHERE course_code = $1
       ORDER BY block_no ASC, unit_no ASC`,
      [courseCode]
    );

    res.json({
      course: courseRes.rows[0],
      assets: assetsRes.rows,
    });
  } catch (err) {
    console.error('Syllabus error:', err);
    res.status(500).json({ error: 'SYLLABUS_FETCH_FAILED' });
  }
});

// 3. Create Razorpay Order (Server-authoritative pricing)
app.post('/api/v1/payments/create-order', requireAuth, async (req, res) => {
  try {
    const PLAN_PRICES_PAISE = {
      BLIS_GUIDE: 49900,
      MLIS_GUIDE: 59900,
      ASSIGNMENT_PACK: 19900,
    };

    const planCode = String(req.body?.planCode || '');
    const amountPaise = PLAN_PRICES_PAISE[planCode];
    if (!amountPaise) {
      return res.status(400).json({ error: 'INVALID_PLAN_CODE' });
    }

    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `lis_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    });

    await db.query(
      `INSERT INTO payment_orders (user_id, gateway_order_id, plan_code, amount_paise, status)
       VALUES ($1, $2, $3, $4, 'CREATED')`,
      [req.user.id, order.id, planCode, amountPaise]
    );

    res.json({
      orderId: order.id,
      amount: amountPaise,
      currency: 'INR',
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'ORDER_CREATION_FAILED' });
  }
});

// 4. Protected Asset Download / Signed URL (60s expiry)
app.get('/api/v1/assets/:assetId/download', requireAuth, async (req, res) => {
  try {
    const lang = String(req.query.lang || 'hi').toLowerCase() === 'en' ? 'en' : 'hi';
    const assetRes = await db.query('SELECT * FROM study_assets WHERE id = $1', [
      req.params.assetId,
    ]);

    if (assetRes.rowCount === 0) {
      return res.status(404).json({ error: 'ASSET_NOT_FOUND' });
    }

    const asset = assetRes.rows[0];

    if (asset.asset_type === 'EGYANKOSH_LINK' && asset.egyankosh_url) {
      return res.json({ externalUrl: asset.egyankosh_url });
    }

    if (
      asset.access_tier === 'PRO' &&
      !['STUDENT_PRO', 'ADMIN_CURATOR'].includes(req.user.role)
    ) {
      return res.status(403).json({
        code: 'UPGRADE_REQUIRED',
        message: 'यह प्रीमियम सामग्री है। कृपया वैकल्पिक प्रो प्लान सक्रिय करें।',
      });
    }

    const s3Key = lang === 'en' ? asset.private_s3_key_en : asset.private_s3_key_hi;
    if (!s3Key || !process.env.PRIVATE_PDF_BUCKET) {
      return res.status(404).json({ error: 'PDF_NOT_CONFIGURED' });
    }

    const cmd = new GetObjectCommand({
      Bucket: process.env.PRIVATE_PDF_BUCKET,
      Key: s3Key,
      ResponseContentDisposition: 'inline',
    });

    const url = await getSignedUrl(s3, cmd, { expiresIn: 60 });
    res.json({ url, expiresInSeconds: 60 });
  } catch (err) {
    console.error('Signed URL error:', err);
    res.status(500).json({ error: 'SIGNED_URL_FAILED' });
  }
});

// 5. Assignment Upload Pre-Flight Metadata Check
app.post('/api/v1/assignments/upload-check', requireAuth, (req, res) => {
  const check = validateAssignmentUploadMeta({
    mimeType: req.body?.mimeType,
    fileSizeBytes: Number(req.body?.fileSizeBytes),
    courseCode: req.body?.courseCode,
    sessionCycle: req.body?.sessionCycle,
  });

  if (!check.valid) {
    return res.status(400).json({ valid: false, message: check.reason });
  }
  return res.json({ valid: true, message: 'असाइनमेंट फ़ाइल मानकों के अनुसार मान्य है।' });
});

// 6. Admin-Only Route to Add Study Asset
app.post(
  '/api/v1/admin/assets',
  requireAuth,
  requireRole(['ADMIN_CURATOR']),
  (req, res) => createStudyAsset(req, res, db)
);

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`IGNOU LIS Backend running on port ${PORT}`);
});