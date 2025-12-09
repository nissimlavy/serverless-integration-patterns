import { Request, Response, NextFunction } from 'express';
import { ErrorTriageService } from '../services/errorTriageService';
import { ApiError, ApiCallContext } from '../types';

export function createRequestMonitor(errorTriageService: ErrorTriageService) {
  return (req: Request, res: Response, next: NextFunction) => {
    const startTime = Date.now();
    const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Store request ID for logging
    (req as any).requestId = requestId;

    // Capture response
    const originalSend = res.send;
    res.send = function(body: any) {
      const duration = Date.now() - startTime;

      // Check for error status codes
      if (res.statusCode >= 400) {
        const context: ApiCallContext = {
          url: req.originalUrl || req.url,
          method: req.method,
          service: (req as any).service || 'express',
          requestId,
          headers: req.headers as Record<string, string>,
          body: req.body,
          timestamp: new Date(),
        };

        const apiError: ApiError = {
          statusCode: res.statusCode,
          statusText: res.statusMessage || 'Error',
          message: `HTTP ${res.statusCode} ${res.statusMessage}`,
          url: context.url,
          method: context.method,
          service: context.service,
          requestId,
          responseBody: body,
          responseHeaders: res.getHeaders() as Record<string, string>,
          timestamp: new Date(),
        };

        // Handle error asynchronously
        errorTriageService.handleError(apiError, context).catch(err => {
          console.error('Error in request monitor:', err);
        });
      }

      return originalSend.call(this, body);
    };

    next();
  };
}

/**
 * Express middleware to monitor outgoing API calls
 */
export function apiCallMonitor(errorTriageService: ErrorTriageService) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Mark this as an API call endpoint
    (req as any).service = req.headers['x-service-name'] || 'api';
    next();
  };
}

