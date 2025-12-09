# Lead Attribution Redirect Service

Tracks ad clicks with UTM parameters and matches them to form submissions. When someone clicks an ad and later fills out a form, this service connects the two so you know which campaigns are actually producing leads.

## How it works

1. You create redirect URLs for your ads with UTM parameters
2. When someone clicks, we log the click and redirect them to your landing page
3. When they fill out a form, the form provider sends a webhook
4. We match the form submission to the original click
5. You get the lead data enriched with the original attribution

## Setup

### Requirements

- Node.js 18+
- PostgreSQL 12+

### Install

```bash
cd lead-attribution-redirect-service
npm install
```

### Configure

Create a `.env` file:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/lead_attribution
PORT=3000
DEFAULT_LANDING_PAGE=https://your-landing-page.com
```

### Run

```bash
npm run dev
```

Tables are created automatically on first start.

## Usage

### Create redirect URLs for your ads

```
https://your-service.com/r/campaign-123?utm_source=google&utm_medium=cpc&utm_campaign=summer_sale&url=https://your-landing-page.com
```

When someone clicks this:
1. We generate a `click_id` and log everything
2. Redirect them to the landing page with `?click_id=xxx` appended

### Capture click_id on your landing page

```javascript
const clickId = new URLSearchParams(window.location.search).get('click_id');
// Add this to a hidden form field
```

### Set up your form webhook

Point your form provider (Typeform, JotForm, etc.) to:
```
POST https://your-service.com/webhooks/form-provider
```

Include the `click_id` in the webhook payload.

### Get enriched lead data

The webhook response includes the original click data:

```json
{
  "success": true,
  "lead": {
    "email": "user@example.com",
    "matched": true,
    "click_data": {
      "utm_source": "google",
      "utm_campaign": "summer_sale",
      "created_at": "2024-01-15T10:30:00Z"
    }
  }
}
```

## Matching rules

The attribution engine tries to match leads to clicks using these rules in order:

| Priority | Rule | Description |
|----------|------|-------------|
| 1 | Click ID | Direct match via click_id in the payload |
| 2 | Email | Same email, within 7 days |
| 3 | Phone | Same phone number (normalized), within 7 days |
| 4 | IP + Time | Same IP address within 30 minutes |

## Attribution models

You can configure how credit is assigned when there are multiple touches:

- **First touch** (default) - credit to the first click
- **Last touch** - credit to the most recent click
- **Linear** - equal credit across all touches
- **Time decay** - more credit to recent touches
- **Position based** - 40% first, 40% last, 20% middle

## Custom rules

Add your own matching rules:

```typescript
const matchingService = new MatchingService();

matchingService.addMatchingRule({
  id: 'custom_rule',
  name: 'Campaign Match',
  priority: 5,
  enabled: true,
  matchType: 'exact',
  sourceField: 'utm_campaign',
  targetField: 'utm_campaign',
  windowMinutes: 60 * 24,
});
```

## API

### Redirect
```
GET /r/:id?utm_source=...&utm_medium=...&url=...
```

### Webhook
```
POST /webhooks/form-provider
Content-Type: application/json

{
  "click_id": "xxx",
  "email": "user@example.com",
  ...
}
```

## Database

**clicks**: Stores click events with UTM parameters, IP, user agent, etc.

**leads**: Stores form submissions with a link back to matched clicks.

## Running tests

```bash
npm test
```

## License

MIT
