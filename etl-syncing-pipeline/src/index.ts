import express, { Express, Request, Response } from 'express';
import * as dotenv from 'dotenv';
import { ETLPipeline } from './services/etlPipeline';

dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3003;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'etl-syncing-pipeline',
  });
});

// Run sync endpoint
app.post('/sync', async (req: Request, res: Response) => {
  try {
    const config = {
      batchSize: req.body.batchSize,
      dryRun: req.body.dryRun,
      reportOutputDir: req.body.reportOutputDir,
      dedupeByEmail: req.body.dedupeByEmail,
      dedupeByPhone: req.body.dedupeByPhone,
      dedupeByName: req.body.dedupeByName,
    };

    const pipeline = new ETLPipeline(config);
    const result = await pipeline.run();

    res.json({
      success: true,
      stats: result.stats,
      reportPath: result.reportPath,
    });
  } catch (error: any) {
    console.error('Sync error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Unknown error',
    });
  }
});

// Root endpoint
app.get('/', (req: Request, res: Response) => {
  res.json({
    service: 'ETL Syncing Pipeline',
    version: '1.0.0',
    description: 'ETL pipeline for syncing contacts between two CRMs',
    endpoints: {
      health: '/health',
      sync: 'POST /sync',
    },
  });
});

// CLI mode
if (process.argv[2] === 'sync' || process.argv[2] === 'run') {
  (async () => {
    try {
      console.log('🚀 Starting ETL Pipeline (CLI mode)...\n');
      const pipeline = new ETLPipeline();
      await pipeline.run();
      process.exit(0);
    } catch (error) {
      console.error('❌ Pipeline failed:', error);
      process.exit(1);
    }
  })();
} else {
  // Start server
  app.listen(PORT, () => {
    console.log(`🚀 ETL Syncing Pipeline running on port ${PORT}`);
    console.log(`📊 Health check: http://localhost:${PORT}/health`);
    console.log(`🔄 Sync endpoint: POST http://localhost:${PORT}/sync`);
    console.log(`\n💡 Run sync via CLI: npm run sync`);
  });
}

