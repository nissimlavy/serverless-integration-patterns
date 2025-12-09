/**
 * Webhook Type Detection Module
 * 
 * Inspects incoming webhook payloads and determines their type
 * based on key signatures and structural patterns.
 */

/**
 * Type signature definitions
 * Each type has a set of identifying keys that uniquely identify it
 */
const typeSignatures = {
  // Type A: Stripe-style webhook (nested data.object structure)
  typeA: {
    requiredKeys: ['id', 'object', 'data'],
    optionalKeys: ['type', 'created', 'livemode'],
    nestedCheck: (payload) => payload.data?.object !== undefined,
    confidence: (payload) => {
      let score = 0;
      if (payload.id?.startsWith('evt_')) score += 30;
      if (payload.object === 'event') score += 30;
      if (payload.data?.object) score += 30;
      if (payload.type?.includes('.')) score += 10;
      return score;
    },
  },

  // Type B: HubSpot-style webhook (flat structure with subscriptionType)
  typeB: {
    requiredKeys: ['subscriptionType', 'portalId', 'objectId'],
    optionalKeys: ['changeSource', 'eventId', 'occurredAt'],
    nestedCheck: (payload) => payload.properties !== undefined || payload.subscriptionType !== undefined,
    confidence: (payload) => {
      let score = 0;
      if (payload.subscriptionType) score += 40;
      if (payload.portalId) score += 30;
      if (payload.objectId) score += 20;
      if (payload.properties) score += 10;
      return score;
    },
  },

  // Type C: Generic webhook (simple flat structure)
  typeC: {
    requiredKeys: ['email'],
    optionalKeys: ['first_name', 'last_name', 'phone', 'name', 'created_at'],
    nestedCheck: () => true,
    confidence: (payload) => {
      let score = 0;
      if (payload.email) score += 40;
      if (payload.first_name || payload.firstName || payload.name) score += 20;
      if (payload.phone || payload.phoneNumber || payload.phone_number) score += 20;
      if (payload.created_at || payload.createdAt) score += 10;
      if (!payload.data && !payload.subscriptionType) score += 10;
      return score;
    },
  },
};

/**
 * Detects the type of a webhook payload
 * 
 * @param {Object} payload - The raw webhook payload
 * @returns {DetectionResult} Detection result with type and confidence
 */
export function detectType(payload) {
  if (!payload || typeof payload !== 'object') {
    return {
      type: null,
      confidence: 0,
      error: 'Invalid payload: must be a non-null object',
    };
  }

  const results = [];

  // Calculate confidence for each type
  for (const [typeName, signature] of Object.entries(typeSignatures)) {
    const hasRequiredKeys = signature.requiredKeys.every(key => 
      hasKey(payload, key)
    );
    
    const passesNestedCheck = signature.nestedCheck(payload);
    const confidenceScore = signature.confidence(payload);

    results.push({
      type: typeName,
      hasRequiredKeys,
      passesNestedCheck,
      confidence: confidenceScore,
      matchScore: hasRequiredKeys && passesNestedCheck ? confidenceScore : confidenceScore * 0.5,
    });
  }

  // Sort by match score (descending)
  results.sort((a, b) => b.matchScore - a.matchScore);

  const bestMatch = results[0];

  // If best match has low confidence, return unknown
  if (bestMatch.matchScore < 30) {
    return {
      type: 'unknown',
      confidence: bestMatch.matchScore,
      detectedSignature: bestMatch.type,
      message: 'Low confidence detection - payload structure not recognized',
      allResults: results,
    };
  }

  return {
    type: bestMatch.type,
    confidence: bestMatch.matchScore,
    hasRequiredKeys: bestMatch.hasRequiredKeys,
    passesNestedCheck: bestMatch.passesNestedCheck,
    allResults: results,
  };
}

/**
 * Checks if payload has a key (supports dot notation)
 * @param {Object} obj - Object to check
 * @param {string} key - Key to look for
 * @returns {boolean}
 */
function hasKey(obj, key) {
  if (key.includes('.')) {
    const parts = key.split('.');
    let current = obj;
    for (const part of parts) {
      if (current === null || current === undefined || !Object.prototype.hasOwnProperty.call(current, part)) {
        return false;
      }
      current = current[part];
    }
    return true;
  }
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Registers a new type signature for detection
 * 
 * @param {string} typeName - Name of the type (e.g., 'typeD')
 * @param {TypeSignature} signature - Type signature definition
 */
export function registerType(typeName, signature) {
  if (!signature.requiredKeys || !signature.confidence) {
    throw new Error('Type signature must include requiredKeys and confidence function');
  }

  typeSignatures[typeName] = {
    requiredKeys: signature.requiredKeys || [],
    optionalKeys: signature.optionalKeys || [],
    nestedCheck: signature.nestedCheck || (() => true),
    confidence: signature.confidence,
  };

  console.log(`[DetectType] Registered new type: ${typeName}`);
}

/**
 * Gets all registered type names
 * @returns {string[]} Array of type names
 */
export function getRegisteredTypes() {
  return Object.keys(typeSignatures);
}

/**
 * Gets signature for a specific type
 * @param {string} typeName - Type name
 * @returns {TypeSignature|null} Type signature or null
 */
export function getTypeSignature(typeName) {
  return typeSignatures[typeName] || null;
}

/**
 * @typedef {Object} DetectionResult
 * @property {string|null} type - Detected type name
 * @property {number} confidence - Confidence score (0-100)
 * @property {boolean} [hasRequiredKeys] - Whether required keys were found
 * @property {boolean} [passesNestedCheck] - Whether nested structure matches
 * @property {string} [error] - Error message if detection failed
 * @property {Array} [allResults] - All type scores for debugging
 */

/**
 * @typedef {Object} TypeSignature
 * @property {string[]} requiredKeys - Keys that must be present
 * @property {string[]} [optionalKeys] - Keys that may be present
 * @property {function(Object): boolean} [nestedCheck] - Function to check nested structure
 * @property {function(Object): number} confidence - Function returning confidence score (0-100)
 */

