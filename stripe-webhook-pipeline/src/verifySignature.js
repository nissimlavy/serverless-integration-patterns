import Stripe from 'stripe';

/**
 * Stripe Webhook Signature Verification Module
 * 
 * Verifies that incoming webhook payloads are genuinely from Stripe
 * using their official signature verification mechanism.
 */

// Initialize Stripe client
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder');

/**
 * Verifies the Stripe webhook signature and constructs the event object
 * 
 * @param {Buffer|string} rawBody - The raw request body (must be unparsed)
 * @param {string} signature - The Stripe-Signature header value
 * @param {string} webhookSecret - The webhook endpoint secret from Stripe Dashboard
 * @returns {Promise<Stripe.Event>} The verified Stripe event object
 * @throws {SignatureVerificationError} If signature is invalid or missing
 * @throws {WebhookError} If payload is malformed or verification fails
 */
export async function verifyWebhookSignature(rawBody, signature, webhookSecret) {
  // Validate inputs
  if (!rawBody) {
    throw new WebhookError(
      'MISSING_PAYLOAD',
      'Request body is required for webhook verification'
    );
  }

  if (!signature) {
    throw new SignatureVerificationError(
      'MISSING_SIGNATURE',
      'Stripe-Signature header is required'
    );
  }

  if (!webhookSecret) {
    throw new WebhookError(
      'MISSING_SECRET',
      'Webhook secret is not configured. Set STRIPE_WEBHOOK_SECRET environment variable.'
    );
  }

  try {
    // Stripe's constructEvent verifies the signature and parses the payload
    // This is the official and recommended way to verify webhooks
    const event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      webhookSecret
    );

    return event;
  } catch (err) {
    // Handle specific Stripe signature errors
    if (err.type === 'StripeSignatureVerificationError') {
      throw new SignatureVerificationError(
        'INVALID_SIGNATURE',
        `Webhook signature verification failed: ${err.message}`,
        { originalError: err.message }
      );
    }

    // Handle JSON parsing errors
    if (err instanceof SyntaxError) {
      throw new WebhookError(
        'INVALID_PAYLOAD',
        'Webhook payload is not valid JSON',
        { originalError: err.message }
      );
    }

    // Re-throw unknown errors
    throw new WebhookError(
      'VERIFICATION_FAILED',
      `Webhook verification failed: ${err.message}`,
      { originalError: err.message }
    );
  }
}

/**
 * Custom error class for signature verification failures
 */
export class SignatureVerificationError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'SignatureVerificationError';
    this.code = code;
    this.details = details;
    this.statusCode = 401;
    this.isOperational = true;
  }

  toJSON() {
    return {
      error: this.name,
      code: this.code,
      message: this.message,
      details: this.details,
    };
  }
}

/**
 * Custom error class for general webhook processing errors
 */
export class WebhookError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'WebhookError';
    this.code = code;
    this.details = details;
    this.statusCode = 400;
    this.isOperational = true;
  }

  toJSON() {
    return {
      error: this.name,
      code: this.code,
      message: this.message,
      details: this.details,
    };
  }
}

/**
 * Extracts timestamp from Stripe signature for replay attack detection
 * 
 * @param {string} signature - The Stripe-Signature header
 * @returns {number|null} Unix timestamp or null if not found
 */
export function extractSignatureTimestamp(signature) {
  if (!signature) return null;
  
  const timestampMatch = signature.match(/t=(\d+)/);
  return timestampMatch ? parseInt(timestampMatch[1], 10) : null;
}

/**
 * Checks if a webhook event is too old (potential replay attack)
 * 
 * @param {string} signature - The Stripe-Signature header
 * @param {number} toleranceSeconds - Maximum age in seconds (default: 300 = 5 minutes)
 * @returns {boolean} True if event is within tolerance
 */
export function isEventFresh(signature, toleranceSeconds = 300) {
  const timestamp = extractSignatureTimestamp(signature);
  if (!timestamp) return false;
  
  const now = Math.floor(Date.now() / 1000);
  return Math.abs(now - timestamp) <= toleranceSeconds;
}

