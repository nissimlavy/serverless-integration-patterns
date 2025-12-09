import { Router, Request, Response } from 'express';
import { WebhookEventService } from '../services/webhookEventService';
import { DashboardQuery } from '../types';
import { pool } from '../db/connection';

const router = Router();
const eventService = new WebhookEventService();

/**
 * GET /dashboard
 * Dashboard endpoint to view webhook logs
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const query: DashboardQuery = {
      source_service: req.query.source_service as string,
      status: req.query.status as string,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 50,
      offset: req.query.offset ? parseInt(req.query.offset as string, 10) : 0,
      start_date: req.query.start_date as string,
      end_date: req.query.end_date as string,
    };

    const { events, total } = await eventService.getEventsForDashboard(query);

    // Get summary statistics
    const stats = await getStatistics(query.source_service);

    res.json({
      success: true,
      events,
      pagination: {
        total,
        limit: query.limit || 50,
        offset: query.offset || 0,
        has_more: (query.offset || 0) + (query.limit || 50) < total,
      },
      statistics: stats,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch dashboard data',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /dashboard/:eventId
 * Get detailed view of a specific webhook event
 */
router.get('/:eventId', async (req: Request, res: Response) => {
  try {
    const eventId = req.params.eventId;
    const event = await eventService.getEventById(eventId);

    if (!event) {
      return res.status(404).json({
        success: false,
        error: 'Event not found',
      });
    }

    const retries = await eventService.getRetriesForEvent(eventId);

    res.json({
      success: true,
      event,
      retries,
    });
  } catch (error) {
    console.error('Dashboard detail error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch event details',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /dashboard/stats/summary
 * Get summary statistics
 */
router.get('/stats/summary', async (req: Request, res: Response) => {
  try {
    const sourceService = req.query.source_service as string | undefined;
    const stats = await getStatistics(sourceService);

    res.json({
      success: true,
      statistics: stats,
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch statistics',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Gets statistics for dashboard
 */
async function getStatistics(sourceService?: string): Promise<any> {
  
  let whereClause = '';
  const params: any[] = [];
  
  if (sourceService) {
    whereClause = 'WHERE source_service = $1';
    params.push(sourceService);
  }

  const query = `
    SELECT 
      COUNT(*) as total_events,
      COUNT(*) FILTER (WHERE status = 'success') as successful,
      COUNT(*) FILTER (WHERE status = 'failed') as failed,
      COUNT(*) FILTER (WHERE status = 'retrying') as retrying,
      COUNT(*) FILTER (WHERE status = 'pending') as pending,
      COUNT(*) FILTER (WHERE signature_valid = true) as valid_signatures,
      COUNT(*) FILTER (WHERE signature_valid = false) as invalid_signatures,
      COUNT(DISTINCT source_service) as unique_sources,
      COUNT(DISTINCT event_type) as unique_event_types,
      AVG(retry_count) as avg_retries
    FROM webhook_events
    ${whereClause}
  `;

  const result = await pool.query(query, params);
  const row = result.rows[0];

  return {
    total_events: parseInt(row.total_events, 10),
    successful: parseInt(row.successful, 10),
    failed: parseInt(row.failed, 10),
    retrying: parseInt(row.retrying, 10),
    pending: parseInt(row.pending, 10),
    valid_signatures: parseInt(row.valid_signatures, 10),
    invalid_signatures: parseInt(row.invalid_signatures, 10),
    unique_sources: parseInt(row.unique_sources, 10),
    unique_event_types: parseInt(row.unique_event_types, 10),
    avg_retries: parseFloat(row.avg_retries || '0'),
    success_rate: row.total_events > 0 
      ? ((parseInt(row.successful, 10) / parseInt(row.total_events, 10)) * 100).toFixed(2) + '%'
      : '0%',
  };
}

export default router;

