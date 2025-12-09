# API Error Triage and Monitoring

Wraps outgoing API calls with automatic error detection, retry logic, and notifications. When an external API fails, you get a Slack message (or email) with the details and suggested next steps.

## What it does

- Catches API failures (4xx, 5xx status codes)
- Retries transient errors with exponential backoff
- Sends Slack/email alerts with error context
- Provides a dashboard API for viewing error history
- Works as a drop-in replacement for axios

## Setup

```bash
cd api-error-triage-and-monitoring
npm install
```

### Configure notifications

Create a `.env` file:

```env
# Slack (optional)
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/YOUR/WEBHOOK/URL
SLACK_CHANNEL=#alerts
SLACK_ENABLED=true

# Email (optional)
EMAIL_ENABLED=true
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
EMAIL_TO=team@yourapp.com
```

### Run

```bash
npm run dev
```

## Usage

Replace your axios imports:

**Before:**
```typescript
import axios from 'axios';
const response = await axios.get('https://api.example.com/data');
```

**After:**
```typescript
import { createMonitoredAxios } from './utils/axiosWrapper';
const axios = createMonitoredAxios('my-service');
const response = await axios.get('https://api.example.com/data');
```

That's it. Errors are now automatically detected, retried (if appropriate), and alerted.

### Custom retry config

```typescript
const axios = createMonitoredAxios('payment-service', {
  maxRetries: 5,
  initialDelayMs: 2000,
  maxDelayMs: 60000,
});
```

### Express middleware

Monitor your own API's error responses:

```typescript
import { ErrorTriageService } from './services/errorTriageService';
import { createRequestMonitor } from './middleware/requestMonitor';

const errorTriageService = new ErrorTriageService();
app.use(createRequestMonitor(errorTriageService));
```

## Dashboard API

View error history and stats:

| Endpoint | Description |
|----------|-------------|
| `GET /dashboard` | Overview with stats |
| `GET /dashboard/stats` | Detailed statistics |
| `GET /dashboard/errors` | List errors (supports filtering) |
| `GET /dashboard/errors/:id` | Error details |
| `GET /dashboard/services` | Services with error counts |
| `DELETE /dashboard/errors` | Clear logs |

Example:
```bash
curl http://localhost:3002/dashboard/stats
```

```json
{
  "stats": {
    "summary": {
      "total": 42,
      "lastHour": 5,
      "last24Hours": 28,
      "retrySuccessRate": "73%"
    },
    "byService": {
      "payment-service": 15,
      "email-service": 8
    }
  }
}
```

## What gets retried

Server errors (5xx) and rate limits (429) are retried with exponential backoff:
- Attempt 1: 1s
- Attempt 2: 2s
- Attempt 3: 5s
- Attempt 4: 10s
- Attempt 5: 30s

Client errors (4xx except 429) are not retried since they usually indicate a problem with the request itself.

## What triggers alerts

By default, alerts are sent when:
- First failure occurs
- Max retries reached without success

Configure this with:
```env
ALERT_ON_FIRST_FAILURE=true
ALERT_ON_MAX_RETRIES=true
```

## Slack notification example

```
🔴 API Error: Internal Server Error

Status: 500
URL: https://api.example.com/payments
Service: payment-service
Retry: Attempt 3 of 3
Action: Contact API provider or check service status

Response: {"error": "Database connection failed"}
```

## Running tests

```bash
npm test
```

## License

MIT
