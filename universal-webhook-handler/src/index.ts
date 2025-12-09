import express, { Express, Request, Response } from 'express';
import * as dotenv from 'dotenv';
import { runMigrations } from './db/migrations';
import webhookRouter from './routes/webhooks';
import dashboardRouter from './routes/dashboard';
import { RetryService } from './services/retryService';

dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(express.json({ limit: '10mb' })); // Support large payloads
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.set('trust proxy', true);

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    service: 'universal-webhook-handler'
  });
});

// Routes
app.use('/webhooks', webhookRouter);
app.use('/dashboard', dashboardRouter);

// Root endpoint
app.get('/', (req: Request, res: Response) => {
  res.json({
    service: 'Universal Webhook Handler',
    version: '1.0.0',
    endpoints: {
      webhooks: '/webhooks/:source',
      dashboard: '/dashboard',
      health: '/health',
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

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: 'Not found',
    path: req.path,
  });
});

// Initialize database and start server
async function startServer() {
  try {
    // Run migrations on startup
    await runMigrations();
    
    // Start retry processor
    const retryService = new RetryService();
    const retryInterval = parseInt(process.env.RETRY_INTERVAL_MS || '60000', 10);
    retryService.startRetryProcessor(retryInterval);
    console.log(`🔄 Retry processor started (interval: ${retryInterval}ms)`);
    
    app.listen(PORT, () => {
      console.log(`🚀 Universal Webhook Handler running on port ${PORT}`);
      console.log(`📊 Health check: http://localhost:${PORT}/health`);
      console.log(`📥 Webhook endpoint: http://localhost:${PORT}/webhooks/:source`);
      console.log(`📈 Dashboard: http://localhost:${PORT}/dashboard`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

