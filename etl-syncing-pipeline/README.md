# ETL Pipeline

Syncs contacts between two CRMs. Fetches from CRM A, transforms the data, deduplicates, and writes to CRM B. Generates a report of what changed.

## What it does

1. Fetches contacts from source CRM
2. Transforms field names/formats to match destination CRM
3. Deduplicates by email/phone/name
4. Creates or updates contacts in destination
5. Generates JSON and CSV reports

## Setup

```bash
cd etl-syncing-pipeline
npm install
```

Configure `.env`:

```env
# Source CRM
CRMA_API_URL=https://api.crma.example.com
CRMA_API_KEY=your-key

# Destination CRM
CRMB_API_URL=https://api.crmb.example.com
CRMB_API_KEY=your-key

# Options
BATCH_SIZE=100
DRY_RUN=false
DEDUPE_BY_EMAIL=true
```

## Running

```bash
# CLI
npm run sync

# API
npm run dev
curl -X POST http://localhost:3003/sync

# Test mode (no writes)
DRY_RUN=true npm run sync
```

## Field mapping

Default mappings:

| Source | Destination | Transform |
|--------|-------------|-----------|
| `firstName` | `first_name` | - |
| `lastName` | `last_name` | - |
| `email` | `email_address` | lowercase, trim |
| `phone` | `phone_number` | normalize |
| `company` | `company_name` | - |
| `title` | `job_title` | - |

Custom mappings:

```typescript
const pipeline = new ETLPipeline({
  fieldMappings: [
    {
      sourceField: 'email',
      targetField: 'email_address',
      required: true,
      transform: (v) => v.toLowerCase().trim(),
    },
  ],
});
```

## Deduplication

Three strategies, any can be enabled:

```env
DEDUPE_BY_EMAIL=true   # Match by email (default)
DEDUPE_BY_PHONE=true   # Match by phone
DEDUPE_BY_NAME=true    # Match by first + last name
```

## Reports

The pipeline generates:

**JSON report** with full details:
```json
{
  "entries": [
    {
      "action": "created",
      "sourceId": "1",
      "targetId": "b-1",
      "sourceData": {...},
      "targetData": {...}
    },
    {
      "action": "updated",
      "sourceId": "2",
      "differences": [
        { "field": "phone", "oldValue": "555-0102", "newValue": "555-9999" }
      ]
    }
  ],
  "summary": { "created": 3, "updated": 1, "skipped": 1, "errors": 0 }
}
```

**CSV report** for spreadsheet analysis.

## Architecture

```
CRM A → Extract → Transform → Dedupe → Validate → Load → CRM B
                                          ↓
                                      Reports
```

Components:
- `src/clients/crmAClient.ts` - Source CRM client
- `src/clients/crmBClient.ts` - Destination CRM client
- `src/services/transformer.ts` - Field mapping and transformation
- `src/services/deduplicator.ts` - Deduplication logic
- `src/services/reportGenerator.ts` - Report generation
- `src/services/etlPipeline.ts` - Orchestration

## Error handling

- Missing required fields: skipped, logged to report
- API errors: retried with backoff
- Duplicates: compared and updated if different
- Validation errors: skipped with reason in report

## Tips

- Test with `DRY_RUN=true` first
- Start with `BATCH_SIZE=10`
- Check the diff report for unexpected changes
- Back up CRM B before first real sync

## License

MIT
