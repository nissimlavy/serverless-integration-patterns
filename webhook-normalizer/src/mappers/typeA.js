/**
 * Type A Mapper - Stripe-style Webhooks
 * 
 * Handles webhooks with nested data.object structure:
 * {
 *   id: "evt_xxx",
 *   object: "event",
 *   type: "customer.created",
 *   data: {
 *     object: {
 *       id: "cus_xxx",
 *       email: "user@example.com",
 *       name: "John Doe",
 *       ...
 *     }
 *   }
 * }
 */

import { generateId } from '../normalize.js';

/**
 * Maps a Type A (Stripe-style) payload to canonical schema
 * 
 * @param {Object} payload - Raw Type A payload
 * @returns {Object} Mapped payload in canonical schema
 */
export function mapTypeA(payload) {
  // Extract the nested data object (the actual entity)
  const entity = payload.data?.object || payload.data || {};
  const eventMeta = {
    eventId: payload.id,
    eventType: payload.type,
    livemode: payload.livemode,
  };

  // Extract name (handle various formats)
  const name = extractName(entity);

  // Extract tags from various sources
  const tags = extractTags(entity, payload.type);

  return {
    // ID: prefer customer/subscription/etc ID over event ID
    id: entity.id || payload.id || generateId('typeA'),

    // Name: try various fields
    name: name || 'Unknown',

    // Email: try various fields
    email: entity.email || 
           entity.billing_details?.email || 
           entity.customer_details?.email ||
           entity.receipt_email ||
           '',

    // Phone: try various fields
    phone: entity.phone || 
           entity.billing_details?.phone ||
           entity.customer_details?.phone ||
           entity.shipping?.phone ||
           '',

    // Created: prefer entity creation time
    createdAt: entity.created 
      ? new Date(entity.created * 1000).toISOString()
      : payload.created 
        ? new Date(payload.created * 1000).toISOString()
        : new Date().toISOString(),

    // Tags: derive from event type and metadata
    tags,

    // Source
    source: 'stripe',

    // Metadata: preserve useful info
    metadata: {
      ...eventMeta,
      stripeCustomerId: entity.customer || entity.id,
      originalMetadata: entity.metadata,
    },
  };
}

/**
 * Extracts name from various possible fields
 */
function extractName(entity) {
  // Direct name field
  if (entity.name) return entity.name;

  // Billing details
  if (entity.billing_details?.name) return entity.billing_details.name;

  // Customer details (checkout)
  if (entity.customer_details?.name) return entity.customer_details.name;

  // Shipping details
  if (entity.shipping?.name) return entity.shipping.name;

  // Combine first/last name if available in metadata
  if (entity.metadata?.first_name || entity.metadata?.last_name) {
    return `${entity.metadata.first_name || ''} ${entity.metadata.last_name || ''}`.trim();
  }

  // Description as fallback
  if (entity.description) return entity.description;

  return null;
}

/**
 * Extracts tags from event type and entity
 */
function extractTags(entity, eventType) {
  const tags = [];

  // Add event type as tag (e.g., "customer.created" -> ["customer", "created"])
  if (eventType) {
    tags.push(...eventType.split('.'));
  }

  // Add status if present
  if (entity.status) {
    tags.push(entity.status);
  }

  // Add subscription status
  if (entity.subscription_status) {
    tags.push(`subscription:${entity.subscription_status}`);
  }

  // Add livemode tag
  if (entity.livemode === false) {
    tags.push('test');
  }

  // Add metadata tags
  if (entity.metadata?.tags) {
    const metaTags = Array.isArray(entity.metadata.tags) 
      ? entity.metadata.tags 
      : entity.metadata.tags.split(',');
    tags.push(...metaTags);
  }

  return [...new Set(tags)].filter(Boolean);
}

/**
 * Type A sample payload for reference
 */
export const samplePayload = {
  id: 'evt_1OaXXX123456789',
  object: 'event',
  api_version: '2023-10-16',
  created: 1705312800,
  type: 'customer.created',
  livemode: false,
  data: {
    object: {
      id: 'cus_PXX123456789',
      object: 'customer',
      email: 'john.doe@example.com',
      name: 'John Doe',
      phone: '+1-555-123-4567',
      created: 1705312800,
      metadata: {
        source: 'website_signup',
        plan: 'pro',
      },
      description: 'Premium customer',
    },
  },
};

