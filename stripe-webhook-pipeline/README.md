# Stripe Webhook Pipeline

Handles Stripe webhooks in a serverless environment. Parses raw bodies, verifies signatures, routes events to handlers. Includes a local CLI for testing.

## Structure

```
src/
├── handler.js         # Lambda entry point
├── verifySignature.js # Signature verification
├── router.js          # Event routing
└── jobs/
    ├── handleCheckoutCompleted.js
    └── handleSubscriptionUpdated.js
localTest/
└── sendTestEvent.js   # Local testing
```

## Setup

```bash
cd stripe-webhook-pipeline
npm install
```

Set environment variables:

```bash
export STRIPE_SECRET_KEY=sk_test_...
export STRIPE_WEBHOOK_SECRET=whsec_...
```

## Local testing

```bash
# Send a test event
npm run test:local checkout.session.completed

# Or use Stripe CLI
stripe listen --forward-to localhost:3000/webhook
stripe trigger checkout.session.completed
```

## Deploying to Lambda

1. Create the deployment package:
   ```bash
   npm run deploy  # creates function.zip
   ```

2. Create the Lambda function and API Gateway

3. In Stripe Dashboard → Webhooks, add your API Gateway URL and grab the signing secret

## Adding new handlers

1. Create a handler in `src/jobs/`:

```javascript
// src/jobs/handleInvoicePaid.js
export async function handleInvoicePaid(event, context) {
  const invoice = event.data.object;
  console.log(`Processing invoice ${invoice.id}`);
  // Your logic here
  return { action: 'processed', invoiceId: invoice.id };
}
```

2. Register it in `router.js`:

```javascript
import { handleInvoicePaid } from './jobs/handleInvoicePaid.js';

const eventHandlers = {
  'invoice.paid': handleInvoicePaid,
};
```

## Handled events

| Event | Handler |
|-------|---------|
| `checkout.session.completed` | handleCheckoutCompleted |
| `checkout.session.async_payment_succeeded` | handleCheckoutCompleted |
| `checkout.session.async_payment_failed` | handleCheckoutCompleted |
| `customer.subscription.created` | handleSubscriptionUpdated |
| `customer.subscription.updated` | handleSubscriptionUpdated |
| `customer.subscription.deleted` | handleSubscriptionUpdated |
| `customer.subscription.paused` | handleSubscriptionUpdated |
| `customer.subscription.resumed` | handleSubscriptionUpdated |
| `customer.subscription.trial_will_end` | handleSubscriptionUpdated |

## Signature verification

Always verify signatures. Without it, anyone can send fake events to your endpoint. The pipeline uses Stripe's SDK to check signatures and reject invalid requests with a 401.

## Error handling

- Invalid signature → 401
- Missing payload → 400
- Handler errors → 200 (Stripe won't retry)
- Unknown events → 200 with `handled: false`

## Tips

- Return 200 quickly. Queue long-running work.
- Use `event.id` for idempotency - events can arrive multiple times.
- Use different webhook secrets for dev and prod.

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `STRIPE_SECRET_KEY` | Yes | Stripe API key |
| `STRIPE_WEBHOOK_SECRET` | Yes | Webhook signing secret |
| `SIGNATURE_TOLERANCE_SECONDS` | No | Max event age (default: 300) |

## License

MIT
