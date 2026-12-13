// backend/admin-and-pipeline.js — RBAC, Admin Asset Creation, PDF Watermarking & Assignment Validation
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

export function requireRole(allowedRoles = []) {
  return (req, res, next) => {
    const role = req.user?.role;
    if (!role || !allowedRoles.includes(role)) {
      return res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'इस क्रिया के लिए आवश्यक अनुमति नहीं है।',
      });
    }
    next();
  };
}

export async function createStudyAsset(req, res, db) {
  try {
    const {
      courseCode,
      blockNo = 1,
      unitNo = 1,
      titleEn,
      titleHi,
      assetType,
      accessTier = 'FREE',
      egyankoshUrl = null,
      privateS3KeyEn = null,
      privateS3KeyHi = null,
    } = req.body || {};

    if (!courseCode || !titleEn || !titleHi || !assetType) {
      return res.status(400).json({
        error: 'MISSING_FIELDS',
        message: 'courseCode, titleEn, titleHi और assetType आवश्यक हैं।',
      });
    }

    const validTypes = ['EGYANKOSH_LINK', 'PRO_NOTES', 'PRACTICAL_WORKBOOK', 'TEE_QA'];
    if (!validTypes.includes(assetType)) {
      return res.status(400).json({ error: 'INVALID_ASSET_TYPE' });
    }

    if (egyankoshUrl) {
      let parsedUrl;
      try {
        parsedUrl = new URL(String(egyankoshUrl));
      } catch {
        return res.status(400).json({ error: 'INVALID_URL' });
      }
      if (parsedUrl.protocol !== 'https:') {
        return res.status(400).json({ error: 'HTTPS_REQUIRED' });
      }
    }

    const normalizedTier = accessTier === 'PRO' ? 'PRO' : 'FREE';

    const result = await db.query(
      `INSERT INTO study_assets (
         course_code, block_no, unit_no, title_en, title_hi,
         asset_type, access_tier, egyankosh_url, private_s3_key_en, private_s3_key_hi
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id, course_code, block_no, unit_no, title_en, title_hi, asset_type, access_tier, egyankosh_url`,
      [
        String(courseCode).toUpperCase().trim(),
        Math.max(1, Number(blockNo) || 1),
        Math.max(1, Number(unitNo) || 1),
        String(titleEn).trim(),
        String(titleHi).trim(),
        assetType,
        normalizedTier,
        egyankoshUrl ? String(egyankoshUrl).trim() : null,
        privateS3KeyEn ? String(privateS3KeyEn).trim() : null,
        privateS3KeyHi ? String(privateS3KeyHi).trim() : null,
      ]
    );

    return res.status(201).json({ asset: result.rows[0] });
  } catch (err) {
    console.error('Create study asset error:', err);
    return res.status(500).json({ error: 'ASSET_CREATE_FAILED' });
  }
}

export async function stampUserWatermarkOnPdf(pdfBuffer, userEmail = '', userId = '') {
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();

  const shortId = String(userId || 'USER').slice(0, 8);
  const safeEmail = String(userEmail || 'learner').replace(/[^\x20-\x7E]/g, '*');
  const dateStr = new Date().toISOString().slice(0, 10);
  const stampText = `Licensed: ${safeEmail} | ID: ${shortId} | ${dateStr}`;

  for (const page of pages) {
    const { width } = page.getSize();
    page.drawText(stampText, {
      x: 24,
      y: 14,
      size: 8,
      font,
      color: rgb(0.45, 0.45, 0.5),
    });

    if (width > 320) {
      page.drawText('IGNOU LIS HUB - PERSONAL COPY', {
        x: width - 190,
        y: 14,
        size: 8,
        font,
        color: rgb(0.5, 0.5, 0.58),
      });
    }
  }

  const stampedBytes = await pdfDoc.save();
  return Buffer.from(stampedBytes);
}

export function validateAssignmentUploadMeta({
  mimeType,
  fileSizeBytes,
  courseCode,
  sessionCycle,
}) {
  const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

  if (mimeType !== 'application/pdf') {
    return { valid: false, reason: 'केवल PDF (.pdf) फ़ाइल ही स्वीकार्य है।' };
  }

  if (
    !Number.isInteger(fileSizeBytes) ||
    fileSizeBytes < 1024 ||
    fileSizeBytes > MAX_BYTES
  ) {
    return {
      valid: false,
      reason: 'फ़ाइल का आकार 1 KB से 20 MB के बीच होना चाहिए।',
    };
  }

  if (!courseCode || !String(courseCode).trim()) {
    return { valid: false, reason: 'कृपया कोर्स कोड दर्ज करें।' };
  }

  if (!sessionCycle || !String(sessionCycle).trim()) {
    return { valid: false, reason: 'कृपया एडमिशन / असाइनमेंट सत्र चुनें।' };
  }

  return { valid: true };
}