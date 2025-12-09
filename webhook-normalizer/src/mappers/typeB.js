/**
 * Type B Mapper - HubSpot-style Webhooks
 * 
 * Handles webhooks with flat structure and subscriptionType:
 * {
 *   subscriptionType: "contact.creation",
 *   portalId: 123456,
 *   objectId: 789,
 *   properties: {
 *     email: { value: "user@example.com" },
 *     firstname: { value: "John" },
 *     ...
 *   }
 * }
 */

import { generateId } from '../normalize.js';

/**
 * Maps a Type B (HubSpot-style) payload to canonical schema
 * 
 * @param {Object} payload - Raw Type B payload
 * @returns {Object} Mapped payload in canonical schema
 */
export function mapTypeB(payload) {
  // HubSpot properties can be nested { value: "..." } or flat
  const props = normalizeProperties(payload.properties || {});

  // Extract name (various HubSpot field names)
  const name = extractName(props, payload);

  // Extract tags from subscription type and properties
  const tags = extractTags(payload, props);

  return {
    // ID: use objectId or generate
    id: payload.objectId?.toString() || 
        payload.vid?.toString() || 
        props.hs_object_id ||
        generateId('typeB'),

    // Name
    name: name || 'Unknown',

    // Email
    email: props.email || 
           props.hs_email_address ||
           payload.email ||
           '',

    // Phone
    phone: props.phone || 
           props.mobilephone ||
           props.hs_phone_number ||
           payload.phone ||
           '',

    // Created
    createdAt: normalizeTimestamp(
      props.createdate || 
      props.hs_created_at ||
      payload.occurredAt ||
      payload.timestamp
    ),

    // Tags
    tags,

    // Source
    source: 'hubspot',

    // Metadata
    metadata: {
      portalId: payload.portalId,
      objectId: payload.objectId,
      subscriptionType: payload.subscriptionType,
      changeSource: payload.changeSource,
      eventId: payload.eventId,
      lifecycleStage: props.lifecyclestage,
      leadStatus: props.hs_lead_status,
    },
  };
}

/**
 * Normalizes HubSpot properties (handles nested { value: "..." } format)
 */
function normalizeProperties(properties) {
  const normalized = {};

  for (const [key, val] of Object.entries(properties)) {
    if (val && typeof val === 'object' && 'value' in val) {
      normalized[key.toLowerCase()] = val.value;
    } else {
      normalized[key.toLowerCase()] = val;
    }
  }

  return normalized;
}

/**
 * Extracts name from HubSpot properties
 */
function extractName(props, payload) {
  // Full name if available
  if (props.fullname) return props.fullname;

  // Combine first and last name
  const firstName = props.firstname || props.first_name || '';
  const lastName = props.lastname || props.last_name || '';

  if (firstName || lastName) {
    return `${firstName} ${lastName}`.trim();
  }

  // Company name as fallback for companies
  if (props.company || props.name) {
    return props.company || props.name;
  }

  // Email prefix as last resort
  if (props.email) {
    return props.email.split('@')[0];
  }

  return null;
}

/**
 * Extracts tags from subscription type and properties
 */
function extractTags(payload, props) {
  const tags = [];

  // Add subscription type as tags
  if (payload.subscriptionType) {
    tags.push(...payload.subscriptionType.split('.'));
  }

  // Add lifecycle stage
  if (props.lifecyclestage) {
    tags.push(`lifecycle:${props.lifecyclestage}`);
  }

  // Add lead status
  if (props.hs_lead_status) {
    tags.push(`status:${props.hs_lead_status}`);
  }

  // Add industry
  if (props.industry) {
    tags.push(`industry:${props.industry}`);
  }

  // Add change source
  if (payload.changeSource) {
    tags.push(`source:${payload.changeSource}`);
  }

  return [...new Set(tags)].filter(Boolean);
}

/**
 * Normalizes HubSpot timestamps
 */
function normalizeTimestamp(timestamp) {
  if (!timestamp) return new Date().toISOString();

  // HubSpot uses milliseconds
  if (typeof timestamp === 'number') {
    // If very large number, it's milliseconds
    if (timestamp > 10000000000) {
      return new Date(timestamp).toISOString();
    }
    // Otherwise seconds
    return new Date(timestamp * 1000).toISOString();
  }

  // String timestamp
  try {
    return new Date(timestamp).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

/**
 * Type B sample payload for reference
 */
export const samplePayload = {
  subscriptionType: 'contact.creation',
  portalId: 12345678,
  objectId: 987654321,
  eventId: 100,
  occurredAt: 1705312800000,
  changeSource: 'CRM_UI',
  properties: {
    email: { value: 'jane.smith@company.com' },
    firstname: { value: 'Jane' },
    lastname: { value: 'Smith' },
    phone: { value: '555-987-6543' },
    company: { value: 'Tech Innovators Inc' },
    jobtitle: { value: 'Marketing Director' },
    lifecyclestage: { value: 'lead' },
    hs_lead_status: { value: 'NEW' },
    createdate: { value: 1705312800000 },
  },
};

