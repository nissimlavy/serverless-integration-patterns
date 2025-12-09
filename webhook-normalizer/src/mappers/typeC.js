/**
 * Type C Mapper - Generic Flat Webhooks
 * 
 * Handles simple flat webhook structures from various sources:
 * - Form submissions
 * - Simple CRM webhooks
 * - Custom integrations
 * 
 * {
 *   email: "user@example.com",
 *   first_name: "John",
 *   last_name: "Doe",
 *   phone: "555-123-4567",
 *   ...
 * }
 */

import { generateId } from '../normalize.js';

/**
 * Maps a Type C (generic flat) payload to canonical schema
 * 
 * @param {Object} payload - Raw Type C payload
 * @returns {Object} Mapped payload in canonical schema
 */
export function mapTypeC(payload) {
  // Extract name from various possible fields
  const name = extractName(payload);

  // Extract email from various possible fields
  const email = extractEmail(payload);

  // Extract phone from various possible fields
  const phone = extractPhone(payload);

  // Extract tags from payload
  const tags = extractTags(payload);

  // Extract creation timestamp
  const createdAt = extractCreatedAt(payload);

  return {
    // ID
    id: payload.id || 
        payload._id ||
        payload.contactId ||
        payload.leadId ||
        payload.record_id ||
        generateId('typeC'),

    // Name
    name: name || 'Unknown',

    // Email
    email: email || '',

    // Phone
    phone: phone || '',

    // Created
    createdAt,

    // Tags
    tags,

    // Source
    source: payload.source || 
            payload.utm_source ||
            payload.form_name ||
            payload.origin ||
            'generic',

    // Metadata
    metadata: {
      formId: payload.form_id || payload.formId,
      formName: payload.form_name || payload.formName,
      pageUrl: payload.page_url || payload.pageUrl || payload.url,
      referrer: payload.referrer || payload.ref,
      utmSource: payload.utm_source,
      utmMedium: payload.utm_medium,
      utmCampaign: payload.utm_campaign,
      customFields: extractCustomFields(payload),
    },
  };
}

/**
 * Extracts name from various possible fields
 */
function extractName(payload) {
  // Full name fields
  if (payload.name) return payload.name;
  if (payload.fullName) return payload.fullName;
  if (payload.full_name) return payload.full_name;
  if (payload.displayName) return payload.displayName;
  if (payload.display_name) return payload.display_name;

  // First + Last name
  const firstName = payload.firstName || 
                   payload.first_name || 
                   payload.firstname ||
                   payload.given_name ||
                   '';

  const lastName = payload.lastName || 
                  payload.last_name || 
                  payload.lastname ||
                  payload.family_name ||
                  '';

  if (firstName || lastName) {
    return `${firstName} ${lastName}`.trim();
  }

  // Use email prefix as fallback
  const email = extractEmail(payload);
  if (email) {
    return email.split('@')[0].replace(/[._-]/g, ' ');
  }

  return null;
}

/**
 * Extracts email from various possible fields
 */
function extractEmail(payload) {
  return payload.email ||
         payload.emailAddress ||
         payload.email_address ||
         payload.mail ||
         payload.userEmail ||
         payload.user_email ||
         payload.contact_email ||
         null;
}

/**
 * Extracts phone from various possible fields
 */
function extractPhone(payload) {
  return payload.phone ||
         payload.phoneNumber ||
         payload.phone_number ||
         payload.telephone ||
         payload.tel ||
         payload.mobile ||
         payload.mobilePhone ||
         payload.mobile_phone ||
         payload.cell ||
         payload.cellPhone ||
         null;
}

/**
 * Extracts creation timestamp from various possible fields
 */
function extractCreatedAt(payload) {
  const timestamp = payload.createdAt ||
                   payload.created_at ||
                   payload.dateCreated ||
                   payload.date_created ||
                   payload.timestamp ||
                   payload.submittedAt ||
                   payload.submitted_at ||
                   payload.date ||
                   null;

  if (!timestamp) {
    return new Date().toISOString();
  }

  // Handle various formats
  if (typeof timestamp === 'number') {
    // Unix timestamp (seconds vs milliseconds)
    if (timestamp < 10000000000) {
      return new Date(timestamp * 1000).toISOString();
    }
    return new Date(timestamp).toISOString();
  }

  try {
    return new Date(timestamp).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

/**
 * Extracts tags from payload
 */
function extractTags(payload) {
  const tags = [];

  // Explicit tags field
  if (payload.tags) {
    if (Array.isArray(payload.tags)) {
      tags.push(...payload.tags);
    } else if (typeof payload.tags === 'string') {
      tags.push(...payload.tags.split(',').map(t => t.trim()));
    }
  }

  // Category/type fields
  if (payload.category) tags.push(payload.category);
  if (payload.type) tags.push(payload.type);
  if (payload.lead_type) tags.push(payload.lead_type);
  if (payload.contact_type) tags.push(payload.contact_type);

  // Source-related
  if (payload.utm_source) tags.push(`utm:${payload.utm_source}`);
  if (payload.utm_campaign) tags.push(`campaign:${payload.utm_campaign}`);

  // Form-related
  if (payload.form_name) tags.push(`form:${payload.form_name}`);

  // Status
  if (payload.status) tags.push(payload.status);

  // Interest/product
  if (payload.interest) tags.push(`interest:${payload.interest}`);
  if (payload.product) tags.push(`product:${payload.product}`);

  return [...new Set(tags)].filter(Boolean);
}

/**
 * Extracts custom fields not part of standard schema
 */
function extractCustomFields(payload) {
  const standardFields = new Set([
    'id', '_id', 'contactId', 'leadId', 'record_id',
    'name', 'fullName', 'full_name', 'displayName', 'display_name',
    'firstName', 'first_name', 'firstname', 'given_name',
    'lastName', 'last_name', 'lastname', 'family_name',
    'email', 'emailAddress', 'email_address', 'mail', 'userEmail', 'user_email',
    'phone', 'phoneNumber', 'phone_number', 'telephone', 'tel', 'mobile',
    'createdAt', 'created_at', 'dateCreated', 'timestamp', 'submittedAt',
    'tags', 'category', 'type', 'status',
    'source', 'utm_source', 'utm_medium', 'utm_campaign',
    'form_id', 'formId', 'form_name', 'formName',
    'page_url', 'pageUrl', 'url', 'referrer',
  ]);

  const customFields = {};

  for (const [key, value] of Object.entries(payload)) {
    if (!standardFields.has(key) && value !== null && value !== undefined) {
      customFields[key] = value;
    }
  }

  return Object.keys(customFields).length > 0 ? customFields : undefined;
}

/**
 * Type C sample payload for reference
 */
export const samplePayload = {
  email: 'bob.wilson@startup.io',
  first_name: 'Bob',
  last_name: 'Wilson',
  phone: '(555) 246-8135',
  company: 'Startup.io',
  job_title: 'Founder & CEO',
  message: 'Interested in enterprise pricing',
  utm_source: 'google',
  utm_medium: 'cpc',
  utm_campaign: 'enterprise_2024',
  form_name: 'contact_form',
  created_at: '2024-01-15T14:30:00Z',
  tags: ['enterprise', 'high_priority'],
  interest: 'enterprise_plan',
};

