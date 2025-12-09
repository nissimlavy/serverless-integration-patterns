# Universal Webhook Handler

A webhook processor that works with any service. Validates signatures, normalizes payloads, logs everything to Postgres, and retries failed downstream calls.

## What it does

- Validates webhook signatures (HMAC-SHA256, Stripe-style)
- Normalizes payloads from different services into a consistent format
- Logs all events to a database
- Prevents duplicate processing (idempotency based on event ID)
- Retries failed downstream calls with exponential backoff
- Provides a dashboard API for viewing events and stats

## Setup

### Requirements

- Node.js 18+
- PostgreSQL 12+

### Install

```bash
cd universal-webhook-handler
npm install
```

### Configure

Create a `.env` file:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/webhook_handler
PORT=3001
DEFAULT_MAX_RETRIES=3
RETRY_INTERVAL_MS=60000
```

### Run

```bash
# Dev
npm run dev

# Production
npm run build && npm start
```

The database tables are created automatically on startup.

## Usage

### Configure a webhook source

```bash
curl -X PUT http://localhost:3001/webhooks/stripe/config \
  -H "Content-Type: application/json" \
  -d '{
    "signature_secret": "whsec_...",
    "signature_algorithm": "stripe",
    "downstream_url": "https://your-app.com/webhooks/stripe",
    "max_retries": 5,
    "normalize_payload": true
  }'
```

### Point your service to the handler

Set your webhook URL in Stripe/GitHub/etc. to:
```
https://your-handler.com/webhooks/stripe
```

### View events

```
GET /dashboard
GET /dashboard/:eventId
```

## Signature validation

Supports two modes:

**HMAC-SHA256** (GitHub, etc.)
```json
{
  "signature_secret": "your-secret",
  "signature_algorithm": "hmac-sha256",
  "signature_header": "x-hub-signature-256"
}
```

**Stripe-style** (timestamp + signature)
```json
{
  "signature_secret": "whsec_...",
  "signature_algorithm": "stripe",
  "signature_header": "stripe-signature"
}
```

## Supported services

Built-in normalizers for:
- Stripe
- GitHub
- Shopify
- SendGrid
- Twilio

Other services use a default normalizer that passes through the payload.

## Idempotency

If a webhook has an event ID, the handler checks if it's already been processed. Duplicate events return the original response without re-processing. This prevents issues when webhook providers retry delivery.

## Retry logic

Failed downstream calls are retried with exponential backoff:
- Attempt 1: 1s delay
- Attempt 2: 2s delay
- Attempt 3: 5s delay
- Attempt 4: 10s delay
- Attempt 5: 30s delay

Only server errors (5xx) and network failures are retried. Client errors (4xx) are not.

## API

### Webhook endpoint
```
POST /webhooks/:source
```

### Configuration
```
PUT /webhooks/:source/config
```

### Dashboard
```
GET /dashboard?source_service=stripe&status=success&limit=50
GET /dashboard/:eventId
GET /dashboard/stats/summary
```

## Database schema

**webhook_events**: Stores events with payload, signature validation result, status, retry count.

**webhook_retries**: Tracks individual retry attempts with response status and errors.

## Running tests

```bash
npm test
```

## License

MIT
