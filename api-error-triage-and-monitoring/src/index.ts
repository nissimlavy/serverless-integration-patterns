import express, { Express, Request, Response } from 'express';
import * as dotenv from 'dotenv';
import { ErrorTriageService } from './services/errorTriageService';
import { createRequestMonitor, apiCallMonitor } from './middleware/requestMonitor';
import { createDashboardRouter } from './routes/dashboard';

dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3002;

// Initialize error triage service
const errorTriageService = new ErrorTriageService();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request monitoring middleware
app.use(createRequestMonitor(errorTriageService));
app.use(apiCallMonitor(errorTriageService));

// Dashboard routes
app.use('/dashboard', createDashboardRouter(errorTriageService));

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    service: 'api-error-triage-and-monitoring'
  });
});

// Example endpoint that uses monitored axios
app.get('/test', async (req: Request, res: Response) => {
  try {
    // Create monitored axios instance
    const axios = errorTriageService.createMonitoredAxios('test-service');

    // Make API call - errors will be automatically detected and alerted
    const response = await axios.get('https://httpstat.us/500'); // Example: will trigger error

    res.json({
      success: true,
      data: response.data,
    });
  } catch (error: any) {
    res.status(error.response?.status || 500).json({
      success: false,
      error: error.message,
    });
  }
});

// Example endpoint with custom retry config
app.post('/api/call', async (req: Request, res: Response) => {
  try {
    const { url, method = 'GET', service } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    // Create monitored axios with custom retry config
    const axios = errorTriageService.createMonitoredAxios(service || 'custom', {
      maxRetries: 5,
      initialDelayMs: 2000,
    });

    const response = await axios.request({
      url,
      method: method.toUpperCase(),
      data: req.body.data,
      headers: req.body.headers,
    });

    res.json({
      success: true,
      data: response.data,
    });
  } catch (error: any) {
    res.status(error.response?.status || 500).json({
      success: false,
      error: error.message,
    });
  }
});

// Root endpoint
app.get('/', (req: Request, res: Response) => {
  res.json({
    service: 'API Error Triage and Monitoring',
    version: '1.0.0',
    description: 'Lightweight tool that catches API failures and notifies Slack/email',
    endpoints: {
      health: '/health',
      test: '/test',
      apiCall: '/api/call',
      dashboard: {
        overview: '/dashboard',
        stats: '/dashboard/stats',
        errors: '/dashboard/errors',
        errorDetail: '/dashboard/errors/:id',
        services: '/dashboard/services',
      },
    },
    usage: {
      'Create monitored axios': 'const axios = errorTriageService.createMonitoredAxios("service-name")',
      'Use in Express': 'app.use(createRequestMonitor(errorTriageService))',
    },
  });
});

// Error handling middleware
app.use((err: Error, req: Request, res: Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined,
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 API Error Triage and Monitoring running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
  console.log(`🧪 Test endpoint: http://localhost:${PORT}/test`);
  console.log(`📡 API call endpoint: http://localhost:${PORT}/api/call`);
  console.log(`📈 Dashboard: http://localhost:${PORT}/dashboard`);
  console.log(`\n💡 Usage:`);
  console.log(`   const axios = errorTriageService.createMonitoredAxios('my-service')`);
  console.log(`   await axios.get('https://api.example.com/data')`);
});

