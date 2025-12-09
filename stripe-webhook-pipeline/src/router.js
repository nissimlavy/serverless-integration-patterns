import { handleCheckoutCompleted } from './jobs/handleCheckoutCompleted.js';
import { handleSubscriptionUpdated } from './jobs/handleSubscriptionUpdated.js';

/**
 * Stripe Webhook Event Router
 * 
 * Routes incoming Stripe events to their appropriate handlers
 * using a pattern-based dispatch system.
 */

/**
 * Event handler registry
 * Maps Stripe event types to their handler functions
 * 
 * To add a new handler:
 * 1. Create a handler in src/jobs/
 * 2. Import it at the top of this file
 * 3. Add the mapping below
 */
const eventHandlers = {
  // Checkout events
  'checkout.session.completed': handleCheckoutCompleted,
  'checkout.session.async_payment_succeeded': handleCheckoutCompleted,
  'checkout.session.async_payment_failed': handleCheckoutCompleted,

  // Subscription events
  'customer.subscription.created': handleSubscriptionUpdated,
  'customer.subscription.updated': handleSubscriptionUpdated,
  'customer.subscription.deleted': handleSubscriptionUpdated,
  'customer.subscription.paused': handleSubscriptionUpdated,
  'customer.subscription.resumed': handleSubscriptionUpdated,
  'customer.subscription.trial_will_end': handleSubscriptionUpdated,

  // Invoice events (can add handlers later)
  // 'invoice.paid': handleInvoicePaid,
  // 'invoice.payment_failed': handleInvoicePaymentFailed,

  // Payment intent events (can add handlers later)
  // 'payment_intent.succeeded': handlePaymentIntentSucceeded,
  // 'payment_intent.payment_failed': handlePaymentIntentFailed,
};

/**
 * Pattern-based handlers for wildcard matching
 * Useful for handling groups of related events
 */
const patternHandlers = [
  // Example: Handle all customer.* events with a generic handler
  // { pattern: /^customer\./, handler: handleCustomerEvent },
];

/**
 * Routes a Stripe event to the appropriate handler
 * 
 * @param {import('stripe').Stripe.Event} event - The verified Stripe event
 * @returns {Promise<RouterResult>} Result of the handler execution
 */
export async function routeEvent(event) {
  const { type, id, data } = event;
  const startTime = Date.now();

  const context = {
    eventId: id,
    eventType: type,
    timestamp: new Date().toISOString(),
    livemode: event.livemode,
  };

  try {
    // First, try exact match
    let handler = eventHandlers[type];

    // If no exact match, try pattern matching
    if (!handler) {
      for (const { pattern, handler: patternHandler } of patternHandlers) {
        if (pattern.test(type)) {
          handler = patternHandler;
          break;
        }
      }
    }

    // If no handler found, log and return
    if (!handler) {
      console.log(`[Router] No handler registered for event type: ${type}`, context);
      return {
        success: true,
        handled: false,
        eventType: type,
        eventId: id,
        message: `No handler registered for ${type}`,
        duration: Date.now() - startTime,
      };
    }

    // Execute the handler
    console.log(`[Router] Routing event ${id} to handler for ${type}`, context);
    const result = await handler(event, context);

    const duration = Date.now() - startTime;
    console.log(`[Router] Handler completed for ${type} in ${duration}ms`, {
      ...context,
      result,
      duration,
    });

    return {
      success: true,
      handled: true,
      eventType: type,
      eventId: id,
      result,
      duration,
    };
  } catch (error) {
    const duration = Date.now() - startTime;
    console.error(`[Router] Handler failed for ${type}:`, {
      ...context,
      error: error.message,
      stack: error.stack,
      duration,
    });

    return {
      success: false,
      handled: true,
      eventType: type,
      eventId: id,
      error: error.message,
      duration,
    };
  }
}

/**
 * Returns list of registered event types
 * Useful for debugging and documentation
 * 
 * @returns {string[]} Array of registered event types
 */
export function getRegisteredEventTypes() {
  return Object.keys(eventHandlers);
}

/**
 * Checks if an event type has a registered handler
 * 
 * @param {string} eventType - The Stripe event type
 * @returns {boolean} True if handler exists
 */
export function hasHandler(eventType) {
  if (eventHandlers[eventType]) return true;
  
  for (const { pattern } of patternHandlers) {
    if (pattern.test(eventType)) return true;
  }
  
  return false;
}

/**
 * Registers a new event handler dynamically
 * Useful for plugins or runtime configuration
 * 
 * @param {string} eventType - The Stripe event type
 * @param {Function} handler - The handler function
 */
export function registerHandler(eventType, handler) {
  if (typeof handler !== 'function') {
    throw new Error('Handler must be a function');
  }
  eventHandlers[eventType] = handler;
  console.log(`[Router] Registered handler for ${eventType}`);
}

/**
 * @typedef {Object} RouterResult
 * @property {boolean} success - Whether routing completed without errors
 * @property {boolean} handled - Whether a handler was found and executed
 * @property {string} eventType - The Stripe event type
 * @property {string} eventId - The Stripe event ID
 * @property {any} [result] - Handler result if successful
 * @property {string} [error] - Error message if failed
 * @property {string} [message] - Additional message
 * @property {number} duration - Execution time in milliseconds
 */

