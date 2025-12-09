import { Router, Request, Response } from 'express';
import { ErrorTriageService } from '../services/errorTriageService';

export function createDashboardRouter(errorTriageService: ErrorTriageService): Router {
  const router = Router();

  /**
   * GET /dashboard
   * Get dashboard overview with statistics
   */
  router.get('/', (req: Request, res: Response) => {
    try {
      const stats = errorTriageService.getDashboardStats();
      
      res.json({
        success: true,
        data: stats,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Failed to get dashboard stats',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  /**
   * GET /dashboard/stats
   * Get detailed statistics
   */
  router.get('/stats', (req: Request, res: Response) => {
    try {
      const stats = errorTriageService.getDashboardStats();
      
      res.json({
        success: true,
        stats: {
          summary: {
            total: stats.totalErrors,
            lastHour: stats.lastHourErrors,
            last24Hours: stats.last24HourErrors,
            retrySuccessRate: `${stats.retrySuccessRate}%`,
          },
          byService: stats.errorsByService,
          byStatusCode: stats.errorsByStatusCode,
          byCategory: stats.errorsByCategory,
        },
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Failed to get statistics',
      });
    }
  });

  /**
   * GET /dashboard/errors
   * Get error logs with filtering and pagination
   */
  router.get('/errors', (req: Request, res: Response) => {
    try {
      const { service, statusCode, limit, offset } = req.query;
      
      const result = errorTriageService.getErrorLogs({
        service: service as string,
        statusCode: statusCode ? parseInt(statusCode as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : 50,
        offset: offset ? parseInt(offset as string, 10) : 0,
      });

      res.json({
        success: true,
        errors: result.errors.map((log) => ({
          id: log.id,
          service: log.error.service,
          statusCode: log.error.statusCode,
          statusText: log.error.statusText,
          url: log.error.url,
          method: log.error.method,
          message: log.error.message,
          alertType: log.alertType,
          suggestedAction: log.diagnostic.suggestedAction,
          createdAt: log.createdAt,
        })),
        pagination: {
          total: result.total,
          limit: limit ? parseInt(limit as string, 10) : 50,
          offset: offset ? parseInt(offset as string, 10) : 0,
          hasMore: result.total > (parseInt(offset as string, 10) || 0) + result.errors.length,
        },
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Failed to get error logs',
      });
    }
  });

  /**
   * GET /dashboard/errors/:id
   * Get detailed error information
   */
  router.get('/errors/:id', (req: Request, res: Response) => {
    try {
      const errorLog = errorTriageService.getErrorById(req.params.id);
      
      if (!errorLog) {
        return res.status(404).json({
          success: false,
          error: 'Error not found',
        });
      }

      res.json({
        success: true,
        error: {
          id: errorLog.id,
          alertType: errorLog.alertType,
          createdAt: errorLog.createdAt,
          error: {
            statusCode: errorLog.error.statusCode,
            statusText: errorLog.error.statusText,
            message: errorLog.error.message,
            url: errorLog.error.url,
            method: errorLog.error.method,
            service: errorLog.error.service,
            requestId: errorLog.error.requestId,
            responseBody: errorLog.error.responseBody,
            responseHeaders: errorLog.error.responseHeaders,
            retryCount: errorLog.error.retryCount,
          },
          context: {
            url: errorLog.context.url,
            method: errorLog.context.method,
            service: errorLog.context.service,
            requestId: errorLog.context.requestId,
            timestamp: errorLog.context.timestamp,
          },
          diagnostic: {
            suggestedAction: errorLog.diagnostic.suggestedAction,
            retryAttempts: errorLog.diagnostic.retryAttempts,
            totalRetries: errorLog.diagnostic.totalRetries,
          },
        },
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Failed to get error details',
      });
    }
  });

  /**
   * GET /dashboard/services
   * Get list of services with error counts
   */
  router.get('/services', (req: Request, res: Response) => {
    try {
      const stats = errorTriageService.getDashboardStats();
      
      const services = Object.entries(stats.errorsByService).map(([name, count]) => ({
        name,
        errorCount: count,
      })).sort((a, b) => b.errorCount - a.errorCount);

      res.json({
        success: true,
        services,
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Failed to get services',
      });
    }
  });

  /**
   * DELETE /dashboard/errors
   * Clear all error logs
   */
  router.delete('/errors', (req: Request, res: Response) => {
    try {
      errorTriageService.clearLogs();
      
      res.json({
        success: true,
        message: 'All error logs cleared',
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Failed to clear logs',
      });
    }
  });

  return router;
}

