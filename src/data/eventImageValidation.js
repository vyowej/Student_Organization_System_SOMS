/**
 * Client-side Event Cover Image Validation (src/data/eventImageValidation.js)
 *
 * Mirrors backend/eventImageValidation.js limits exactly so users receive
 * instant, consistent feedback before submission.
 */

export const MAX_EVENT_IMAGE_BYTES = 2 * 1024 * 1024 // 2 MB
export const MIN_EVENT_IMAGE_WIDTH = 400
export const MIN_EVENT_IMAGE_HEIGHT = 225
export const MAX_EVENT_IMAGE_WIDTH = 3840
export const MAX_EVENT_IMAGE_HEIGHT = 2160

export const ALLOWED_EVENT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const ALLOWED_EVENT_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp']

export const EVENT_IMAGE_REQUIREMENTS_TEXT =
  'JPG, PNG, or WEBP · Max 2 MB · Resolution 400×225px to 3840×2160px'

function formatMegabytes(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2)
}

/**
 * Pure validation helper for file size and image dimensions.
 * Shared by UI file selection and automated tests.
 */
export function validateEventImageDimensions({ width, height, sizeBytes }) {
  if (typeof sizeBytes === 'number') {
    if (sizeBytes <= 0) {
      return { ok: false, error: 'Selected image file is empty.' }
    }
    if (sizeBytes > MAX_EVENT_IMAGE_BYTES) {
      return {
        ok: false,
        error: `Event image size (${formatMegabytes(sizeBytes)} MB) exceeds the maximum allowed file size of ${formatMegabytes(MAX_EVENT_IMAGE_BYTES)} MB.`,
      }
    }
  }

  const w = Number(width)
  const h = Number(height)
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return {
      ok: false,
      error: 'Unable to determine image dimensions. Please upload a valid JPG, PNG, or WEBP image.',
    }
  }

  if (w < MIN_EVENT_IMAGE_WIDTH || h < MIN_EVENT_IMAGE_HEIGHT) {
    return {
      ok: false,
      error: `Event image resolution (${w}×${h}px) is too small and may appear pixelated. Minimum required resolution is ${MIN_EVENT_IMAGE_WIDTH}×${MIN_EVENT_IMAGE_HEIGHT}px.`,
    }
  }

  if (w > MAX_EVENT_IMAGE_WIDTH || h > MAX_EVENT_IMAGE_HEIGHT) {
    return {
      ok: false,
      error: `Event image resolution (${w}×${h}px) exceeds the maximum allowed resolution of ${MAX_EVENT_IMAGE_WIDTH}×${MAX_EVENT_IMAGE_HEIGHT}px.`,
    }
  }

  return { ok: true, width: w, height: h, sizeBytes }
}

function readDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Unable to read the selected image file.'))
    reader.readAsDataURL(file)
  })
}

function measureImageDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      })
    }
    img.onerror = () => {
      reject(new Error('The selected file could not be decoded as a valid JPG, PNG, or WEBP image.'))
    }
    img.src = dataUrl
  })
}

/**
 * Validates a browser File object for event cover image upload:
 * checks extension, MIME type, file size (<= 2 MB), decodes the image,
 * and validates minimum & maximum resolution limits.
 */
export async function validateEventImageFile(file) {
  if (!file) {
    return { ok: false, error: 'Please select an event image file.' }
  }

  const name = String(file.name || '').trim()
  const lowerName = name.toLowerCase()
  const hasValidExt = ALLOWED_EVENT_IMAGE_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
  const mime = String(file.type || '').toLowerCase()
  const hasValidMime = !mime || ALLOWED_EVENT_IMAGE_TYPES.includes(mime) || mime === 'image/jpg'

  if (!hasValidExt || !hasValidMime) {
    return {
      ok: false,
      error: 'Unsupported image file format. Please upload a JPG, PNG, or WEBP image.',
    }
  }

  if (file.size <= 0) {
    return { ok: false, error: 'Selected image file is empty.' }
  }

  if (file.size > MAX_EVENT_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Event image size (${formatMegabytes(file.size)} MB) exceeds the maximum allowed file size of ${formatMegabytes(MAX_EVENT_IMAGE_BYTES)} MB.`,
    }
  }

  let dataUrl
  try {
    dataUrl = await readDataUrl(file)
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to read the selected image file.' }
  }

  let dimensions
  try {
    dimensions = await measureImageDataUrl(dataUrl)
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'The selected file is not a readable JPG, PNG, or WEBP image.',
    }
  }

  const dimCheck = validateEventImageDimensions({
    width: dimensions.width,
    height: dimensions.height,
    sizeBytes: file.size,
  })
  if (!dimCheck.ok) {
    return dimCheck
  }

  return {
    ok: true,
    fileName: name,
    dataUrl,
    width: dimensions.width,
    height: dimensions.height,
    sizeBytes: file.size,
  }
}
