# Webhook Normalizer

Transforms webhooks from different sources into a consistent format. Stripe sends data one way, HubSpot another, your form provider yet another. This normalizes them all.

## The problem

```javascript
// Stripe:
{ "data": { "object": { "email": "user@example.com", "name": "John" } } }

// HubSpot:
{ "properties": { "email": { "value": "user@example.com" }, "firstname": { "value": "John" } } }

// Form:
{ "email": "user@example.com", "first_name": "John" }
```

## The solution

```javascript
{
  "id": "norm_123456789",
  "name": "John",
  "email": "user@example.com",
  "phone": "5551234567",
  "createdAt": "2024-01-15T10:00:00.000Z",
  "tags": ["customer"],
  "source": "stripe"
}
```

## Structure

```
src/
├── detectType.js  # Figures out the webhook type
├── normalize.js   # Main normalization
└── mappers/
    ├── typeA.js   # Stripe-style
    ├── typeB.js   # HubSpot-style
    └── typeC.js   # Flat form data
samples/
├── typeA.json
├── typeB.json
└── typeC.json
cli/
└── demo.js
```

## Setup

```bash
cd webhook-normalizer
npm install
```

## Demo

```bash
npm run demo              # All types
npm run demo:typeA        # Stripe-style
node cli/demo.js --file ./my-webhook.json
```

## Usage

```javascript
import { normalize } from './src/normalize.js';

const result = normalize(rawPayload);

if (result.success) {
  console.log(result.normalized);
} else {
  console.error(result.error);
}
```

## Output schema

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `id` | string | yes | Unique identifier |
| `name` | string | yes | Full name |
| `email` | string | yes | Lowercased |
| `phone` | string | no | Digits only |
| `createdAt` | string | yes | ISO-8601 |
| `tags` | array | no | |
| `source` | string | no | |
| `metadata` | object | no | Extra data |

## Adding a mapper

1. Create `src/mappers/typeD.js`:

```javascript
export function mapTypeD(payload) {
  return {
    id: payload.record_id,
    name: `${payload.given_name} ${payload.surname}`,
    email: payload.email_address,
    // ...
  };
}
```

2. Register it:

```javascript
import { registerMapper } from './src/normalize.js';
import { mapTypeD } from './src/mappers/typeD.js';

registerMapper('typeD', mapTypeD);
```

3. Add detection:

```javascript
import { registerType } from './src/detectType.js';

registerType('typeD', {
  requiredKeys: ['record_id', 'email_address'],
  confidence: (payload) => {
    let score = 0;
    if (payload.record_id) score += 50;
    if (payload.email_address) score += 30;
    return score;
  },
});
```

## Type detection

The normalizer figures out the webhook type by checking for specific fields and structure. Confidence scores:

| Score | Meaning |
|-------|---------|
| 90-100 | Definite match |
| 70-89 | Likely match |
| 50-69 | Possible match |
| < 50 | Unknown type |

## Tests

```bash
npm test
```

## License

MIT
