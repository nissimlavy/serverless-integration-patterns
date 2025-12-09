/**
 * Webhook Normalization Module
 * 
 * Transforms inconsistent webhook payloads into a clean, canonical schema.
 * Uses type detection and mapper functions for flexible normalization.
 */

import { detectType } from './detectType.js';
import { mapTypeA } from './mappers/typeA.js';
import { mapTypeB } from './mappers/typeB.js';
import { mapTypeC } from './mappers/typeC.js';

/**
 * Registry of mapper functions by type
 */
const mappers = {
  typeA: mapTypeA,
  typeB: mapTypeB,
  typeC: mapTypeC,
};

/**
 * Canonical output schema definition
 * All normalized payloads conform to this structure
 */
export const CANONICAL_SCHEMA = {
  id: { type: 'string', required: true },
  name: { type: 'string', required: true },
  email: { type: 'string', required: true, format: 'email' },
  phone: { type: 'string', required: false, format: 'digits-only' },
  createdAt: { type: 'string', required: true, format: 'iso-date' },
  tags: { type: 'array', required: false, itemType: 'string' },
  source: { type: 'string', required: false },
  metadata: { type: 'object', required: false },
};

/**
 * Normalizes a webhook payload to the canonical schema
 * 
 * @param {Object} payload - Raw webhook payload
 * @param {NormalizeOptions} [options] - Normalization options
 * @returns {NormalizeResult} Normalized payload with metadata
 */
export function normalize(payload, options = {}) {
  const startTime = Date.now();

  // Step 1: Detect type (unless provided)
  let detectedType = options.forceType;
  let detection = null;

  if (!detectedType) {
    detection = detectType(payload);
    detectedType = detection.type;
  }

  // Step 2: Check if we have a mapper for this type
  const mapper = mappers[detectedType];

  if (!mapper) {
    return {
      success: false,
      error: `No mapper found for type: ${detectedType}`,
      detection,
      raw: payload,
      duration: Date.now() - startTime,
    };
  }

  try {
    // Step 3: Apply mapper to transform payload
    const mapped = mapper(payload);

    // Step 4: Apply post-processing (phone normalization, etc.)
    const normalized = postProcess(mapped);

    // Step 5: Validate the normalized output
    const validation = validate(normalized, options);

    if (!validation.valid && !options.allowInvalid) {
      return {
        success: false,
        error: 'Validation failed',
        validationErrors: validation.errors,
        normalized,
        detection,
        raw: payload,
        duration: Date.now() - startTime,
      };
    }

    return {
      success: true,
      normalized,
      type: detectedType,
      detection,
      validation,
      raw: options.includeRaw ? payload : undefined,
      duration: Date.now() - startTime,
    };

  } catch (error) {
    return {
      success: false,
      error: `Mapper error: ${error.message}`,
      type: detectedType,
      detection,
      raw: payload,
      duration: Date.now() - startTime,
    };
  }
}

/**
 * Post-processes the mapped payload
 * - Normalizes phone numbers (digits only)
 * - Ensures dates are ISO format
 * - Trims strings
 * - Lowercases email
 */
function postProcess(mapped) {
  const processed = { ...mapped };

  // Normalize phone (digits only)
  if (processed.phone) {
    processed.phone = normalizePhone(processed.phone);
  }

  // Normalize email (lowercase, trim)
  if (processed.email) {
    processed.email = normalizeEmail(processed.email);
  }

  // Normalize name (trim)
  if (processed.name) {
    processed.name = normalizeString(processed.name);
  }

  // Ensure createdAt is ISO date
  if (processed.createdAt) {
    processed.createdAt = normalizeDate(processed.createdAt);
  }

  // Ensure tags is an array
  if (processed.tags && !Array.isArray(processed.tags)) {
    processed.tags = [processed.tags];
  }

  // Ensure tags are unique strings
  if (processed.tags) {
    processed.tags = [...new Set(processed.tags.map(t => String(t).trim()))].filter(Boolean);
  }

  return processed;
}

/**
 * Validates normalized payload against the canonical schema
 * 
 * @param {Object} normalized - Normalized payload
 * @param {Object} options - Validation options
 * @returns {ValidationResult} Validation result
 */
export function validate(normalized, options = {}) {
  const errors = [];

  for (const [field, schema] of Object.entries(CANONICAL_SCHEMA)) {
    const value = normalized[field];

    // Check required fields
    if (schema.required && (value === undefined || value === null || value === '')) {
      errors.push({
        field,
        error: 'required',
        message: `Field '${field}' is required`,
      });
      continue;
    }

    // Skip validation if field is empty and not required
    if (value === undefined || value === null) {
      continue;
    }

    // Type validation
    if (schema.type === 'string' && typeof value !== 'string') {
      errors.push({
        field,
        error: 'type',
        message: `Field '${field}' must be a string`,
        received: typeof value,
      });
    }

    if (schema.type === 'array' && !Array.isArray(value)) {
      errors.push({
        field,
        error: 'type',
        message: `Field '${field}' must be an array`,
        received: typeof value,
      });
    }

    // Format validation
    if (schema.format === 'email' && value && !isValidEmail(value)) {
      errors.push({
        field,
        error: 'format',
        message: `Field '${field}' must be a valid email`,
        received: value,
      });
    }

    if (schema.format === 'iso-date' && value && !isValidISODate(value)) {
      errors.push({
        field,
        error: 'format',
        message: `Field '${field}' must be an ISO date string`,
        received: value,
      });
    }

    if (schema.format === 'digits-only' && value && !/^\d*$/.test(value)) {
      errors.push({
        field,
        error: 'format',
        message: `Field '${field}' must contain only digits`,
        received: value,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    checkedFields: Object.keys(CANONICAL_SCHEMA).length,
  };
}

/**
 * Registers a new mapper for a type
 * 
 * @param {string} typeName - Type name
 * @param {function} mapperFn - Mapper function
 */
export function registerMapper(typeName, mapperFn) {
  if (typeof mapperFn !== 'function') {
    throw new Error('Mapper must be a function');
  }
  mappers[typeName] = mapperFn;
  console.log(`[Normalize] Registered mapper for type: ${typeName}`);
}

/**
 * Gets all registered mapper types
 * @returns {string[]}
 */
export function getRegisteredMappers() {
  return Object.keys(mappers);
}

// ============================================
// Normalization Helpers
// ============================================

/**
 * Normalizes phone number to digits only
 */
export function normalizePhone(phone) {
  if (!phone) return '';
  // Remove all non-digit characters
  return String(phone).replace(/\D/g, '');
}

/**
 * Normalizes email (lowercase, trim)
 */
export function normalizeEmail(email) {
  if (!email) return '';
  return String(email).toLowerCase().trim();
}

/**
 * Normalizes a string (trim whitespace)
 */
export function normalizeString(str) {
  if (!str) return '';
  return String(str).trim();
}

/**
 * Normalizes date to ISO format
 */
export function normalizeDate(date) {
  if (!date) return new Date().toISOString();
  
  // Already ISO format
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(date)) {
    return date;
  }

  // Unix timestamp (seconds)
  if (typeof date === 'number') {
    // If less than year 3000 in seconds, assume seconds
    if (date < 100000000000) {
      return new Date(date * 1000).toISOString();
    }
    // Otherwise assume milliseconds
    return new Date(date).toISOString();
  }

  // Try to parse string
  try {
    return new Date(date).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

/**
 * Validates email format
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validates ISO date format
 */
function isValidISODate(date) {
  if (typeof date !== 'string') return false;
  const parsed = new Date(date);
  return !isNaN(parsed.getTime());
}

/**
 * Generates a unique ID
 */
export function generateId(prefix = 'norm') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * @typedef {Object} NormalizeOptions
 * @property {string} [forceType] - Force a specific type instead of detecting
 * @property {boolean} [allowInvalid] - Return result even if validation fails
 * @property {boolean} [includeRaw] - Include raw payload in result
 */

/**
 * @typedef {Object} NormalizeResult
 * @property {boolean} success - Whether normalization succeeded
 * @property {Object} [normalized] - Normalized payload
 * @property {string} [type] - Detected/forced type
 * @property {Object} [detection] - Type detection details
 * @property {Object} [validation] - Validation result
 * @property {string} [error] - Error message if failed
 * @property {Array} [validationErrors] - Validation errors if any
 * @property {Object} [raw] - Raw payload if includeRaw option set
 * @property {number} duration - Processing time in ms
 */

/**
 * @typedef {Object} ValidationResult
 * @property {boolean} valid - Whether payload is valid
 * @property {Array} errors - Validation errors
 * @property {number} checkedFields - Number of fields checked
 */

