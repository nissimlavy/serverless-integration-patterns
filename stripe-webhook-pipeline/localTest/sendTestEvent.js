#!/usr/bin/env node

/**
 * Local Test Script for Stripe Webhook Pipeline
 * 
 * Simulates sending Stripe webhook events to your local handler
 * without needing Stripe CLI or real webhook delivery.
 * 
 * Usage:
 *   node localTest/sendTestEvent.js [event-type]
 * 
 * Examples:
 *   node localTest/sendTestEvent.js checkout.session.completed
 *   node localTest/sendTestEvent.js customer.subscription.updated
 */

import http from 'http';
import crypto from 'crypto';

// Configuration
const WEBHOOK_URL = process.env.WEBHOOK_URL || 'http://localhost:3000/webhook';
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_secret';

/**
 * Sample event payloads (Stripe CLI style format)
 */
const sampleEvents = {
  'checkout.session.completed': {
    id: `evt_test_${Date.now()}`,
    object: 'event',
    api_version: '2023-10-16',
    created: Math.floor(Date.now() / 1000),
    type: 'checkout.session.completed',
    livemode: false,
    pending_webhooks: 1,
    request: {
      id: `req_test_${Date.now()}`,
      idempotency_key: null,
    },
    data: {
      object: {
        id: `cs_test_${Date.now()}`,
        object: 'checkout.session',
        amount_subtotal: 2000,
        amount_total: 2000,
        currency: 'usd',
        customer: `cus_test_${Date.now()}`,
        customer_email: 'test@example.com',
        customer_details: {
          email: 'test@example.com',
          name: 'Test Customer',
          phone: null,
        },
        mode: 'subscription',
        payment_status: 'paid',
        status: 'complete',
        subscription: `sub_test_${Date.now()}`,
        success_url: 'https://example.com/success',
        cancel_url: 'https://example.com/cancel',
        metadata: {
          plan_id: 'pro',
          plan_name: 'Pro Plan',
        },
        created: Math.floor(Date.now() / 1000),
      },
    },
  },

  'customer.subscription.created': {
    id: `evt_test_${Date.now()}`,
    object: 'event',
    api_version: '2023-10-16',
    created: Math.floor(Date.now() / 1000),
    type: 'customer.subscription.created',
    livemode: false,
    pending_webhooks: 1,
    request: {
      id: `req_test_${Date.now()}`,
      idempotency_key: null,
    },
    data: {
      object: {
        id: `sub_test_${Date.now()}`,
        object: 'subscription',
        customer: `cus_test_${Date.now()}`,
        status: 'active',
        current_period_start: Math.floor(Date.now() / 1000),
        current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
        items: {
          object: 'list',
          data: [
            {
              id: `si_test_${Date.now()}`,
              object: 'subscription_item',
              price: {
                id: 'price_test',
                object: 'price',
                product: 'prod_test',
                recurring: {
                  interval: 'month',
                  interval_count: 1,
                },
                unit_amount: 2000,
                currency: 'usd',
              },
              quantity: 1,
            },
          ],
        },
        metadata: {},
        created: Math.floor(Date.now() / 1000),
      },
    },
  },

  'customer.subscription.updated': {
    id: `evt_test_${Date.now()}`,
    object: 'event',
    api_version: '2023-10-16',
    created: Math.floor(Date.now() / 1000),
    type: 'customer.subscription.updated',
    livemode: false,
    pending_webhooks: 1,
    request: {
      id: `req_test_${Date.now()}`,
      idempotency_key: null,
    },
    data: {
      object: {
        id: `sub_test_${Date.now()}`,
        object: 'subscription',
        customer: `cus_test_${Date.now()}`,
        status: 'active',
        cancel_at_period_end: false,
        current_period_start: Math.floor(Date.now() / 1000),
        current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
        items: {
          object: 'list',
          data: [
            {
              id: `si_test_${Date.now()}`,
              object: 'subscription_item',
              price: {
                id: 'price_test',
                product: 'prod_test',
                recurring: { interval: 'month' },
              },
              quantity: 1,
            },
          ],
        },
        metadata: {},
        created: Math.floor(Date.now() / 1000),
      },
      previous_attributes: {
        status: 'trialing',
      },
    },
  },

  'customer.subscription.deleted': {
    id: `evt_test_${Date.now()}`,
    object: 'event',
    api_version: '2023-10-16',
    created: Math.floor(Date.now() / 1000),
    type: 'customer.subscription.deleted',
    livemode: false,
    pending_webhooks: 1,
    request: {
      id: `req_test_${Date.now()}`,
      idempotency_key: null,
    },
    data: {
      object: {
        id: `sub_test_${Date.now()}`,
        object: 'subscription',
        customer: `cus_test_${Date.now()}`,
        status: 'canceled',
        canceled_at: Math.floor(Date.now() / 1000),
        ended_at: Math.floor(Date.now() / 1000),
        items: {
          object: 'list',
          data: [],
        },
        metadata: {},
      },
    },
  },

  'invoice.paid': {
    id: `evt_test_${Date.now()}`,
    object: 'event',
    api_version: '2023-10-16',
    created: Math.floor(Date.now() / 1000),
    type: 'invoice.paid',
    livemode: false,
    pending_webhooks: 1,
    data: {
      object: {
        id: `in_test_${Date.now()}`,
        object: 'invoice',
        customer: `cus_test_${Date.now()}`,
        customer_email: 'test@example.com',
        subscription: `sub_test_${Date.now()}`,
        amount_paid: 2000,
        currency: 'usd',
        status: 'paid',
        created: Math.floor(Date.now() / 1000),
      },
    },
  },
};

/**
 * Generates Stripe-style webhook signature
 */
function generateSignature(payload, secret) {
  const timestamp = Math.floor(Date.now() / 1000);
  const payloadString = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const signedPayload = `${timestamp}.${payloadString}`;
  
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex');
  
  return `t=${timestamp},v1=${signature}`;
}

/**
 * Sends test event to webhook endpoint
 */
async function sendTestEvent(eventType) {
  const payload = sampleEvents[eventType];
  
  if (!payload) {
    console.error(`❌ Unknown event type: ${eventType}`);
    console.log('\nAvailable event types:');
    Object.keys(sampleEvents).forEach(type => console.log(`  - ${type}`));
    process.exit(1);
  }

  const payloadString = JSON.stringify(payload);
  const signature = generateSignature(payloadString, WEBHOOK_SECRET);
  
  console.log(`\n📤 Sending ${eventType} event to ${WEBHOOK_URL}\n`);
  console.log('Event ID:', payload.id);
  console.log('Signature:', signature.substring(0, 50) + '...');
  console.log('Payload size:', payloadString.length, 'bytes');
  console.log('\n' + '─'.repeat(60) + '\n');

  return new Promise((resolve, reject) => {
    const url = new URL(WEBHOOK_URL);
    
    const options = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payloadString),
        'Stripe-Signature': signature,
        'User-Agent': 'Stripe-Webhook-Test/1.0',
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        console.log(`📥 Response Status: ${res.statusCode}`);
        console.log('Response Headers:', JSON.stringify(res.headers, null, 2));
        
        try {
          const responseBody = JSON.parse(data);
          console.log('Response Body:', JSON.stringify(responseBody, null, 2));
        } catch {
          console.log('Response Body:', data);
        }

        if (res.statusCode >= 200 && res.statusCode < 300) {
          console.log('\n✅ Webhook delivered successfully!\n');
          resolve();
        } else {
          console.log('\n❌ Webhook delivery failed!\n');
          reject(new Error(`HTTP ${res.statusCode}`));
        }
      });
    });

    req.on('error', (err) => {
      console.error('\n❌ Failed to send webhook:', err.message);
      console.log('\n💡 Make sure your webhook server is running on', WEBHOOK_URL);
      reject(err);
    });

    req.write(payloadString);
    req.end();
  });
}

/**
 * Runs all test events
 */
async function runAllTests() {
  console.log('🧪 Running all test events...\n');
  
  for (const eventType of Object.keys(sampleEvents)) {
    try {
      await sendTestEvent(eventType);
      await new Promise(resolve => setTimeout(resolve, 500)); // Brief pause between events
    } catch (err) {
      console.error(`Failed to send ${eventType}:`, err.message);
    }
  }
  
  console.log('\n✅ All test events sent!\n');
}

// Main execution
const eventType = process.argv[2];

if (eventType === 'all') {
  runAllTests().catch(console.error);
} else if (eventType) {
  sendTestEvent(eventType).catch(console.error);
} else {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║     Stripe Webhook Pipeline - Local Test Script          ║
╚══════════════════════════════════════════════════════════╝

Usage:
  node localTest/sendTestEvent.js <event-type>
  node localTest/sendTestEvent.js all

Available event types:
${Object.keys(sampleEvents).map(t => `  - ${t}`).join('\n')}

Environment variables:
  WEBHOOK_URL         Target URL (default: http://localhost:3000/webhook)
  STRIPE_WEBHOOK_SECRET   Webhook secret for signing (default: whsec_test_secret)

Examples:
  # Send a checkout completed event
  node localTest/sendTestEvent.js checkout.session.completed

  # Send all test events
  node localTest/sendTestEvent.js all

  # Send to a different URL
  WEBHOOK_URL=http://localhost:4000/api/webhook node localTest/sendTestEvent.js checkout.session.completed
`);
}

