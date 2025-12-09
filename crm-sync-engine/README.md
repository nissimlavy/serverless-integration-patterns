# CRM Sync Engine

Syncs leads between systems with rate limit handling. Uses exponential backoff with jitter to avoid hammering APIs when they're struggling.

## The rate limit problem

When you hit a rate limit (429 status), you need to back off. Immediate retries make things worse. Fixed delays cause "thundering herd" when multiple clients retry at the same time.

This uses exponential backoff (1s, 2s, 4s, 8s...) plus random jitter to spread out retries.

## Structure

```
src/
├── index.js       # Orchestrator
├── fetchLeads.js  # Fetches with pagination
├── syncToCRM.js   # Transforms and syncs
└── safeRequest.js # HTTP client with retry logic
sampleData/
├── leadsPage1.json
└── leadsPage2.json
tests/
└── safeRequest.test.js
```

## Setup

```bash
cd crm-sync-engine
npm install
```

## Running

```bash
# With mock data
npm run sync

# With real API
export LEADS_API_URL=https://api.example.com
export LEADS_API_KEY=your-key
node src/index.js --live
```

## Configuration

The `safeRequest` function accepts these options:

```javascript
await safeRequest(requestConfig, {
  maxRetries: 5,           // default: 5
  initialDelayMs: 1000,    // default: 1000
  maxDelayMs: 30000,       // default: 30000
  backoffMultiplier: 2,    // default: 2
  jitterFactor: 0.3,       // default: 0.3
  retryableStatusCodes: [429, 500, 502, 503, 504],
});
```

## Backoff timing

With defaults (1000ms initial, 2x multiplier, 0.3 jitter):

| Attempt | Base delay | With jitter |
|---------|------------|-------------|
| 1 | 1,000ms | 700-1,300ms |
| 2 | 2,000ms | 1,400-2,600ms |
| 3 | 4,000ms | 2,800-5,200ms |
| 4 | 8,000ms | 5,600-10,400ms |
| 5 | 16,000ms | 11,200-20,800ms |

## Data transformation

The sync normalizes various input formats:

```javascript
// These all become:
{ firstName: 'John', lastName: 'Doe', email: 'john@example.com' }
{ first_name: 'John', last_name: 'Doe', email_address: 'john@example.com' }
{ name: 'John Doe', emailAddress: 'JOHN@EXAMPLE.COM' }

// → Output:
{
  firstName: 'John',
  lastName: 'Doe',
  fullName: 'John Doe',
  email: 'john@example.com',  // lowercased
  phone: '5550101',           // digits only
}
```

## Deduplication

Records are deduplicated by email. When duplicates exist, the most recently updated one wins.

## Tests

```bash
npm test
npm run test:coverage
```

## License

MIT
