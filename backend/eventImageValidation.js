/**
 * Event Cover Image Validation (backend/eventImageValidation.js)
 *
 * Strictly validates uploaded event cover images on the server:
 * - Allowed formats: JPG/JPEG, PNG, WEBP (extension, MIME type, and binary header)
 * - Maximum file size: 2 MB
 * - Minimum resolution: 400 x 225 px (prevents overly small / pixelated images)
 * - Maximum resolution: 3840 x 2160 px (prevents overly large images)
 */

const path = require('path');

const MAX_EVENT_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const MIN_EVENT_IMAGE_WIDTH = 400;
const MIN_EVENT_IMAGE_HEIGHT = 225;
const MAX_EVENT_IMAGE_WIDTH = 3840;
const MAX_EVENT_IMAGE_HEIGHT = 2160;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const MIME_TO_FORMAT = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const FORMAT_TO_EXT = {
  jpeg: '.jpg',
  png: '.png',
  webp: '.webp',
};

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3,
  0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb,
  0xcd, 0xce, 0xcf,
]);

function formatMegabytes(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

/**
 * Inspects binary headers of PNG, JPEG, or WEBP buffers to extract exact pixel dimensions.
 * Returns { format, width, height } or null if unrecognized / malformed.
 */
function parseImageDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // 1. PNG: 8-byte signature + IHDR chunk (width at 16..19, height at 20..23)
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a &&
    buffer.toString('ascii', 12, 16) === 'IHDR'
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width > 0 && height > 0) {
      return { format: 'png', width, height };
    }
    return null;
  }

  // 2. WEBP: RIFF....WEBP followed by VP8 , VP8L, or VP8X chunk
  if (
    buffer.length >= 30 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunkHeader = buffer.toString('ascii', 12, 16);
    if (chunkHeader === 'VP8 ') {
      // Lossy VP8 frame starts with 3-byte sync code 0x9D 0x01 0x2A at offset 23
      if (buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a) {
        const width = buffer.readUInt16LE(26) & 0x3fff;
        const height = buffer.readUInt16LE(28) & 0x3fff;
        if (width > 0 && height > 0) return { format: 'webp', width, height };
      }
      return null;
    }
    if (chunkHeader === 'VP8L') {
      // Lossless VP8L starts with signature byte 0x2F at offset 20
      if (buffer[20] === 0x2f) {
        const bits = buffer.readUInt32LE(21);
        const width = (bits & 0x3fff) + 1;
        const height = ((bits >> 14) & 0x3fff) + 1;
        if (width > 0 && height > 0) return { format: 'webp', width, height };
      }
      return null;
    }
    if (chunkHeader === 'VP8X') {
      const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
      const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
      if (width > 0 && height > 0) return { format: 'webp', width, height };
      return null;
    }
    return null;
  }

  // 3. JPEG: SOI marker 0xFF 0xD8 followed by segment scan until SOF0..SOF15
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < buffer.length && buffer[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= buffer.length) break;

      const marker = buffer[offset];
      offset += 1;

      // End of Image or Start of Scan (entropy data follows)
      if (marker === 0xd9 || marker === 0xda) break;

      // Standalone markers without payload length
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        continue;
      }

      if (offset + 2 > buffer.length) break;
      const segmentLength = buffer.readUInt16BE(offset);
      if (segmentLength < 2 || offset + segmentLength > buffer.length) break;

      if (JPEG_SOF_MARKERS.has(marker)) {
        if (segmentLength >= 7 && offset + 7 <= buffer.length) {
          const height = buffer.readUInt16BE(offset + 3);
          const width = buffer.readUInt16BE(offset + 5);
          if (width > 0 && height > 0) {
            return { format: 'jpeg', width, height };
          }
        }
        return null;
      }

      offset += segmentLength;
    }
  }

  return null;
}

/**
 * Validates an uploaded event cover image data URL and optional file name.
 * Returns { ok: true, fileName, dataUrl, width, height, sizeBytes, format, mime }
 * or { ok: false, error }.
 */
function validateEventImagePayload(fileName, dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    return { ok: false, error: 'Event image data is empty or invalid.' };
  }

  const trimmedDataUrl = dataUrl.trim();
  const match = trimmedDataUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return {
      ok: false,
      error: 'Invalid event image format. Please upload a valid JPG, PNG, or WEBP image file.',
    };
  }

  const declaredMime = match[1].toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIMES.has(declaredMime)) {
    return {
      ok: false,
      error: `Unsupported event image type (${declaredMime}). Only JPG, PNG, and WEBP images are allowed.`,
    };
  }

  const cleanFileName = fileName ? String(fileName).trim() : '';
  if (cleanFileName) {
    const ext = path.extname(cleanFileName).toLowerCase();
    if (ext && !ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        error: `Unsupported event image extension (${ext}). Please upload a JPG, PNG, or WEBP image.`,
      };
    }
  }

  const base64Body = match[2].replace(/\s+/g, '');
  if (!base64Body) {
    return { ok: false, error: 'Event image payload is empty.' };
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: 'Unable to decode event image file data.' };
  }

  if (buffer.length > MAX_EVENT_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Event image size (${formatMegabytes(buffer.length)} MB) exceeds the maximum allowed file size of ${formatMegabytes(MAX_EVENT_IMAGE_BYTES)} MB.`,
    };
  }

  const dimensions = parseImageDimensions(buffer);
  if (!dimensions) {
    return {
      ok: false,
      error: 'The uploaded file is not a valid or readable JPG, PNG, or WEBP image.',
    };
  }

  const expectedFormat = MIME_TO_FORMAT[declaredMime];
  if (expectedFormat && dimensions.format !== expectedFormat) {
    return {
      ok: false,
      error: `Event image content (${dimensions.format.toUpperCase()}) does not match its declared file type (${declaredMime}).`,
    };
  }

  const { width, height, format } = dimensions;

  if (width < MIN_EVENT_IMAGE_WIDTH || height < MIN_EVENT_IMAGE_HEIGHT) {
    return {
      ok: false,
      error: `Event image resolution (${width}×${height}px) is too small and may appear pixelated. Minimum required resolution is ${MIN_EVENT_IMAGE_WIDTH}×${MIN_EVENT_IMAGE_HEIGHT}px.`,
    };
  }

  if (width > MAX_EVENT_IMAGE_WIDTH || height > MAX_EVENT_IMAGE_HEIGHT) {
    return {
      ok: false,
      error: `Event image resolution (${width}×${height}px) exceeds the maximum allowed resolution of ${MAX_EVENT_IMAGE_WIDTH}×${MAX_EVENT_IMAGE_HEIGHT}px.`,
    };
  }

  const safeName = cleanFileName || `event-cover${FORMAT_TO_EXT[format] || '.png'}`;

  return {
    ok: true,
    fileName: safeName,
    dataUrl: trimmedDataUrl,
    width,
    height,
    sizeBytes: buffer.length,
    format,
    mime: declaredMime === 'image/jpg' ? 'image/jpeg' : declaredMime,
  };
}

module.exports = {
  MAX_EVENT_IMAGE_BYTES,
  MIN_EVENT_IMAGE_WIDTH,
  MIN_EVENT_IMAGE_HEIGHT,
  MAX_EVENT_IMAGE_WIDTH,
  MAX_EVENT_IMAGE_HEIGHT,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_IMAGE_EXTENSIONS,
  parseImageDimensions,
  validateEventImagePayload,
};
