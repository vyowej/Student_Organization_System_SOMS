/**
 * Shared Backend Validation Utilities (backend/utils.js)
 */

/**
 * Parses a positive finite integer ID or returns null when invalid.
 */
function resolvePositiveInt(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const num = Number(value);
  return Number.isInteger(num) && num > 0 && num <= 2147483647 ? num : null;
}

module.exports = {
  resolvePositiveInt,
};
