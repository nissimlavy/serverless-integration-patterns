# Serverless Integration Patterns

Backend integration examples for agencies and SaaS teams. These are the kinds of systems I build when no-code tools hit their limits.

Each project solves a real problem that comes up when connecting external platforms (Stripe, CRMs, ad networks, form providers) into backend services:

- Webhook ingestion with signature verification
- API integrations that respect rate limits
- Data normalization across inconsistent sources
- ETL pipelines with error recovery
- Lead attribution and tracking

---

## Projects

### 1. Stripe Webhook Pipeline

`stripe-webhook-pipeline/`

Handles Stripe events in a serverless environment. Parses raw bodies, verifies signatures, routes events to handlers. Includes a local CLI for testing.

**Solves:** Processing checkout sessions, subscription changes, and failed payments reliably.

---

### 2. CRM Sync Engine

`crm-sync-engine/`

Syncs leads between systems without getting rate-limited. Handles exponential backoff with jitter, pagination, and upserts.

**Solves:** Pulling leads from one CRM and pushing to HubSpot/Airtable without hitting API limits.

---

### 3. Webhook Normalizer

`webhook-normalizer/`

Transforms inconsistent webhook payloads from multiple sources into a consistent schema. Auto-detects the source and maps fields.

**Solves:** Five different tools sending leads in five different formats. You get one unified shape.

---

### 4. ETL Syncing Pipeline

`etl-syncing-pipeline/`

Express + TypeScript service for scheduled ETL batches. Pulls from sources, transforms, deduplicates, and pushes to destinations.

**Solves:** Nightly syncs of customer data to a data warehouse with full diff reports.

---

### 5. Universal Webhook Handler

`universal-webhook-handler/`

Generic webhook receiver for any platform. Validates signatures, normalizes payloads, logs to Postgres, retries failed downstream calls. Built-in idempotency prevents duplicate processing.

**Solves:** Centralizing webhook ingestion from Stripe, GitHub, Shopify into one monitored service.

---

### 6. Lead Attribution Redirect Service

`lead-attribution-redirect-service/`

Captures UTM parameters from ad clicks, stores them, matches them to form submissions later. Supports first-touch, last-touch, and other attribution models.

**Solves:** Knowing which ad campaigns actually produce leads when conversions happen hours or days later.

---

### 7. API Error Triage & Monitoring

`api-error-triage-and-monitoring/`

Wraps outgoing API calls with error detection, retry logic, and Slack/email alerts. Dashboard API for viewing error history.

**Solves:** Finding out when third-party APIs break before your clients do.

---

## Running these projects

```bash
git clone https://github.com/<your-username>/serverless-integration-patterns
cd serverless-integration-patterns/<project-name>
npm install
```

Each folder has setup instructions in its README.

---

## Contact

I build backend systems that connect platforms together—APIs, CRMs, automations, webhooks, ETL.

- Email: nissim.lavy1@gmail.com
- Website: www.birchwaydigital.com
