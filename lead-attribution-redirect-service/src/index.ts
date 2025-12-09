import express, { Express, Request, Response } from 'express';
import * as dotenv from 'dotenv';
import { runMigrations } from './db/migrations';
import redirectRouter from './routes/redirect';
import webhookRouter from './routes/webhooks';
import cookieParser from 'cookie-parser';

dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.set('trust proxy', true); // Trust proxy for accurate IP addresses

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/r', redirectRouter);
app.use('/webhooks', webhookRouter);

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
    
    app.listen(PORT, () => {
      console.log(`🚀 Lead Attribution Redirect Service running on port ${PORT}`);
      console.log(`📊 Health check: http://localhost:${PORT}/health`);
      console.log(`🔗 Redirect endpoint: http://localhost:${PORT}/r/:id`);
      console.log(`📥 Webhook endpoint: http://localhost:${PORT}/webhooks/form-provider`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

