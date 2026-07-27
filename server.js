require('dotenv').config();

const path = require('path');
const dns = require('dns');
const express = require('express');
const rateLimit = require('express-rate-limit');
const axios = require('axios');
const nodemailer = require('nodemailer');
const ipaddr = require('ipaddr.js');

const PORT = process.env.PORT || 3000;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const DOWNLOAD_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;

class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

// --- Security helpers -------------------------------------------------

function parseHttpUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError('הקישור אינו תקין');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('הקישור אינו תקין');
  }
  return parsed;
}

function isBlockedIp(ip) {
  try {
    const addr = ipaddr.process(ip);
    return addr.range() !== 'unicast';
  } catch {
    return true;
  }
}

async function assertHostIsPublic(hostname) {
  let addresses;
  try {
    addresses = await dns.promises.lookup(hostname, { all: true });
  } catch {
    throw new AppError('לא ניתן לפענח את כתובת הקישור');
  }
  if (addresses.length === 0 || addresses.some((a) => isBlockedIp(a.address))) {
    throw new AppError('הקישור מצביע לכתובת חסומה');
  }
}

function looksLikeImage(buffer) {
  if (buffer.length < 4) return false;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true; // JPEG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true; // PNG
  if (buffer.toString('ascii', 0, 3) === 'GIF') return true; // GIF
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return true; // WEBP
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) return true; // BMP
  return false;
}

const EXTENSION_BY_CONTENT_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
};

// --- Download -----------------------------------------------------------

async function downloadImage(initialUrl) {
  const deadline = Date.now() + DOWNLOAD_TIMEOUT_MS;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = parseHttpUrl(currentUrl);
    await assertHostIsPublic(parsed.hostname);

    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new AppError('תם הזמן הקצוב להורדת התמונה');
    }

    let response;
    try {
      response = await axios.get(currentUrl, {
        responseType: 'arraybuffer',
        timeout: remaining,
        maxRedirects: 0,
        maxContentLength: MAX_FILE_SIZE,
        maxBodyLength: MAX_FILE_SIZE,
        validateStatus: (status) => (status >= 200 && status < 400),
        headers: { 'User-Agent': 'image-to-email-bot/1.0' },
      });
    } catch (err) {
      if (err.code === 'ECONNABORTED' || /timeout/i.test(err.message || '')) {
        throw new AppError('תם הזמן הקצוב להורדת התמונה');
      }
      if (err.code === 'ERR_FR_MAX_CONTENT_LENGTH_EXCEEDED') {
        throw new AppError('גודל הקובץ חורג מהמותר (10MB)');
      }
      if (err.response) {
        throw new AppError('השרת המקורי החזיר שגיאה בעת הורדת התמונה');
      }
      throw new AppError('לא ניתן להוריד את התמונה מהקישור שסופק');
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location) {
        throw new AppError('הקישור אינו תקין');
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    const contentType = (response.headers['content-type'] || '').split(';')[0].trim();
    if (!contentType.startsWith('image/')) {
      throw new AppError('הקישור אינו מצביע לקובץ תמונה');
    }

    const buffer = Buffer.from(response.data);
    if (buffer.length > MAX_FILE_SIZE) {
      throw new AppError('גודל הקובץ חורג מהמותר (10MB)');
    }
    if (!looksLikeImage(buffer)) {
      throw new AppError('הקישור אינו מצביע לקובץ תמונה');
    }

    return { buffer, contentType };
  }

  throw new AppError('הקישור מכיל יותר מדי הפניות (Redirect)');
}

// --- Email ----------------------------------------------------------------

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
  },
});

async function sendImageEmail({ buffer, contentType, sourceUrl }) {
  const extension = EXTENSION_BY_CONTENT_TYPE[contentType] || 'img';
  try {
    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: process.env.DESTINATION_EMAIL,
      subject: 'תמונה חדשה מ-Image To Email',
      text: `התמונה הורדה מהקישור הבא:\n${sourceUrl}`,
      attachments: [
        {
          filename: `image.${extension}`,
          content: buffer,
          contentType,
        },
      ],
    });
  } catch (err) {
    console.error('Email send failed:', err.message);
    throw new AppError('שליחת המייל נכשלה, נסה שוב מאוחר יותר', 502);
  }
}

// --- App --------------------------------------------------------------

const app = express();

app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const sendImageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'יותר מדי בקשות, נסה שוב בעוד מספר דקות' },
});

app.post('/send-image', sendImageLimiter, async (req, res) => {
  let buffer = null;
  try {
    const imageUrl = req.body && req.body.imageUrl;
    if (!imageUrl || typeof imageUrl !== 'string') {
      throw new AppError('נא להזין קישור לתמונה');
    }

    const result = await downloadImage(imageUrl.trim());
    buffer = result.buffer;

    await sendImageEmail({ buffer, contentType: result.contentType, sourceUrl: imageUrl.trim() });

    res.json({ success: true, message: 'התמונה נשלחה בהצלחה' });
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
    } else {
      console.error('Unexpected error:', err);
      res.status(500).json({ success: false, message: 'אירעה שגיאה בשליחת התמונה' });
    }
  } finally {
    buffer = null;
  }
});

app.listen(PORT, () => {
  console.log(`Image To Email server running on http://localhost:${PORT}`);
});
