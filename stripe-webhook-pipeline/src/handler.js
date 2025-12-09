import { verifyWebhookSignature, SignatureVerificationError, WebhookError, isEventFresh } from './verifySignature.js';
import { routeEvent, hasHandler } from './router.js';

/**
 * AWS Lambda Handler for Stripe Webhooks
 * 
 * Receives webhook events from AWS API Gateway, verifies signatures,
 * and routes events to appropriate handlers.
 */

// Configuration
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
const SIGNATURE_TOLERANCE_SECONDS = parseInt(process.env.SIGNATURE_TOLERANCE_SECONDS || '300', 10);

/**
 * Main Lambda handler function
 * 
 * @param {import('aws-lambda').APIGatewayProxyEvent} event - API Gateway event
 * @param {import('aws-lambda').Context} context - Lambda context
 * @returns {Promise<import('aws-lambda').APIGatewayProxyResult>} API Gateway response
 */
export async function handler(event, context) {
  const requestId = context?.awsRequestId || `local-${Date.now()}`;
  const startTime = Date.now();

  console.log(`[Handler] Incoming webhook request`, {
    requestId,
    httpMethod: event.httpMethod,
    path: event.path,
    sourceIp: event.requestContext?.identity?.sourceIp,
  });

  try {
    // Step 1: Extract raw body and signature
    const { rawBody, signature } = extractRequestData(event);

    // Step 2: Check signature freshness (optional but recommended)
    if (!isEventFresh(signature, SIGNATURE_TOLERANCE_SECONDS)) {
      console.warn(`[Handler] Event signature may be stale`, { requestId });
      // Continue processing but log warning - Stripe's verification will catch actual issues
    }

    // Step 3: Verify webhook signature
    console.log(`[Handler] Verifying signature...`, { requestId });
    const stripeEvent = await verifyWebhookSignature(rawBody, signature, WEBHOOK_SECRET);

    console.log(`[Handler] Signature verified`, {
      requestId,
      eventId: stripeEvent.id,
      eventType: stripeEvent.type,
      livemode: stripeEvent.livemode,
    });

    // Step 4: Route to appropriate handler
    const result = await routeEvent(stripeEvent);

    // Step 5: Return success response
    const duration = Date.now() - startTime;
    console.log(`[Handler] Request completed`, {
      requestId,
      eventId: stripeEvent.id,
      eventType: stripeEvent.type,
      handled: result.handled,
      success: result.success,
      duration,
    });

    return createResponse(200, {
      received: true,
      eventId: stripeEvent.id,
      eventType: stripeEvent.type,
      handled: result.handled,
      duration,
    });

  } catch (error) {
    return handleError(error, requestId, startTime);
  }
}

/**
 * Extracts raw body and signature from API Gateway event
 * 
 * IMPORTANT: For signature verification, we need the raw request body
 * (not parsed JSON). API Gateway can base64 encode the body.
 * 
 * @param {import('aws-lambda').APIGatewayProxyEvent} event
 * @returns {{ rawBody: string, signature: string }}
 */
function extractRequestData(event) {
  // Get raw body (handle base64 encoding from API Gateway)
  let rawBody;
  if (event.isBase64Encoded) {
    rawBody = Buffer.from(event.body, 'base64').toString('utf8');
  } else {
    rawBody = event.body;
  }

  // Extract Stripe signature header (case-insensitive)
  const headers = normalizeHeaders(event.headers);
  const signature = headers['stripe-signature'];

  return { rawBody, signature };
}

/**
 * Normalizes headers to lowercase keys
 * API Gateway headers can be case-sensitive
 * 
 * @param {Object} headers
 * @returns {Object} Headers with lowercase keys
 */
function normalizeHeaders(headers) {
  const normalized = {};
  for (const [key, value] of Object.entries(headers || {})) {
    normalized[key.toLowerCase()] = value;
  }
  return normalized;
}

/**
 * Creates a standardized API Gateway response
 * 
 * @param {number} statusCode
 * @param {Object} body
 * @returns {import('aws-lambda').APIGatewayProxyResult}
 */
function createResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'X-Webhook-Handler': 'stripe-webhook-pipeline',
    },
    body: JSON.stringify(body),
  };
}

/**
 * Handles errors and returns appropriate response
 * 
 * @param {Error} error
 * @param {string} requestId
 * @param {number} startTime
 * @returns {import('aws-lambda').APIGatewayProxyResult}
 */
function handleError(error, requestId, startTime) {
  const duration = Date.now() - startTime;

  // Handle signature verification errors (401)
  if (error instanceof SignatureVerificationError) {
    console.error(`[Handler] Signature verification failed`, {
      requestId,
      error: error.message,
      code: error.code,
      duration,
    });

    return createResponse(401, {
      error: 'Webhook signature verification failed',
      code: error.code,
      message: error.message,
    });
  }

  // Handle webhook processing errors (400)
  if (error instanceof WebhookError) {
    console.error(`[Handler] Webhook processing error`, {
      requestId,
      error: error.message,
      code: error.code,
      duration,
    });

    return createResponse(400, {
      error: 'Webhook processing failed',
      code: error.code,
      message: error.message,
    });
  }

  // Handle unexpected errors (500)
  console.error(`[Handler] Unexpected error`, {
    requestId,
    error: error.message,
    stack: error.stack,
    duration,
  });

  return createResponse(500, {
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? error.message : 'An unexpected error occurred',
  });
}

/**
 * Express.js compatible middleware (for local testing)
 * 
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function expressHandler(req, res) {
  const event = {
    body: req.body,
    headers: req.headers,
    httpMethod: req.method,
    path: req.path,
    isBase64Encoded: false,
    requestContext: {
      identity: {
        sourceIp: req.ip,
      },
    },
  };

  const context = {
    awsRequestId: `express-${Date.now()}`,
  };

  const result = await handler(event, context);
  
  res.status(result.statusCode);
  Object.entries(result.headers || {}).forEach(([key, value]) => {
    res.setHeader(key, value);
  });
  res.send(result.body);
}

// For local testing
if (process.argv[1]?.endsWith('handler.js') && process.env.LOCAL_TEST) {
  console.log('Running local test...');
  
  const testEvent = {
    body: JSON.stringify({
      id: 'evt_test',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_test', customer: 'cus_test' } },
    }),
    headers: {
      'stripe-signature': 'test-signature',
    },
    httpMethod: 'POST',
    path: '/webhook',
    isBase64Encoded: false,
  };

  handler(testEvent, { awsRequestId: 'local-test' })
    .then(result => console.log('Result:', result))
    .catch(err => console.error('Error:', err));
}

