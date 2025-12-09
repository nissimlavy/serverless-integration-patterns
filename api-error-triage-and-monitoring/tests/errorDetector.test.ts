/**
 * Tests for ErrorDetector service
 */

import { ErrorDetector } from '../src/services/errorDetector';
import { ApiError } from '../src/types';

describe('ErrorDetector', () => {
  let errorDetector: ErrorDetector;

  beforeEach(() => {
    // Reset environment variables
    delete process.env.MONITOR_STATUS_CODES;
    errorDetector = new ErrorDetector();
  });

  describe('shouldMonitor', () => {
    test('should monitor 400 Bad Request', () => {
      const error: ApiError = { statusCode: 400, statusText: 'Bad Request', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should monitor 401 Unauthorized', () => {
      const error: ApiError = { statusCode: 401, statusText: 'Unauthorized', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should monitor 403 Forbidden', () => {
      const error: ApiError = { statusCode: 403, statusText: 'Forbidden', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should monitor 429 Rate Limited', () => {
      const error: ApiError = { statusCode: 429, statusText: 'Too Many Requests', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should monitor 500 Internal Server Error', () => {
      const error: ApiError = { statusCode: 500, statusText: 'Internal Server Error', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should monitor 502 Bad Gateway', () => {
      const error: ApiError = { statusCode: 502, statusText: 'Bad Gateway', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should monitor 503 Service Unavailable', () => {
      const error: ApiError = { statusCode: 503, statusText: 'Service Unavailable', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should monitor 504 Gateway Timeout', () => {
      const error: ApiError = { statusCode: 504, statusText: 'Gateway Timeout', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(true);
    });

    test('should NOT monitor 200 OK', () => {
      const error: ApiError = { statusCode: 200, statusText: 'OK', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(false);
    });

    test('should NOT monitor 404 Not Found by default', () => {
      const error: ApiError = { statusCode: 404, statusText: 'Not Found', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.shouldMonitor(error)).toBe(false);
    });
  });

  describe('categorizeError', () => {
    test('should categorize 400 as Bad Request', () => {
      const error: ApiError = { statusCode: 400, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Bad Request');
    });

    test('should categorize 401 as Unauthorized', () => {
      const error: ApiError = { statusCode: 401, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Unauthorized');
    });

    test('should categorize 403 as Forbidden', () => {
      const error: ApiError = { statusCode: 403, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Forbidden');
    });

    test('should categorize 404 as Not Found', () => {
      const error: ApiError = { statusCode: 404, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Not Found');
    });

    test('should categorize 429 as Rate Limited', () => {
      const error: ApiError = { statusCode: 429, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Rate Limited');
    });

    test('should categorize 500 as Internal Server Error', () => {
      const error: ApiError = { statusCode: 500, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Internal Server Error');
    });

    test('should categorize 502 as Bad Gateway', () => {
      const error: ApiError = { statusCode: 502, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Bad Gateway');
    });

    test('should categorize 503 as Service Unavailable', () => {
      const error: ApiError = { statusCode: 503, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Service Unavailable');
    });

    test('should categorize 504 as Gateway Timeout', () => {
      const error: ApiError = { statusCode: 504, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Gateway Timeout');
    });

    test('should categorize unknown 4xx as Client Error', () => {
      const error: ApiError = { statusCode: 418, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Client Error');
    });

    test('should categorize unknown 5xx as Server Error', () => {
      const error: ApiError = { statusCode: 599, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.categorizeError(error)).toBe('Server Error');
    });
  });

  describe('isRetryable', () => {
    test('should return true for 429 rate limit', () => {
      const error: ApiError = { statusCode: 429, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(true);
    });

    test('should return true for 500 server error', () => {
      const error: ApiError = { statusCode: 500, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(true);
    });

    test('should return true for 502 bad gateway', () => {
      const error: ApiError = { statusCode: 502, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(true);
    });

    test('should return true for 503 service unavailable', () => {
      const error: ApiError = { statusCode: 503, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(true);
    });

    test('should return true for 504 gateway timeout', () => {
      const error: ApiError = { statusCode: 504, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(true);
    });

    test('should return true for 408 request timeout', () => {
      const error: ApiError = { statusCode: 408, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(true);
    });

    test('should return false for 400 bad request', () => {
      const error: ApiError = { statusCode: 400, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(false);
    });

    test('should return false for 401 unauthorized', () => {
      const error: ApiError = { statusCode: 401, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(false);
    });

    test('should return false for 403 forbidden', () => {
      const error: ApiError = { statusCode: 403, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(false);
    });

    test('should return false for 404 not found', () => {
      const error: ApiError = { statusCode: 404, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.isRetryable(error)).toBe(false);
    });
  });

  describe('getSuggestedAction', () => {
    test('should suggest reviewing payload for 400', () => {
      const error: ApiError = { statusCode: 400, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSuggestedAction(error)).toContain('payload');
    });

    test('should suggest checking auth for 401', () => {
      const error: ApiError = { statusCode: 401, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSuggestedAction(error)).toContain('auth');
    });

    test('should suggest verifying permissions for 403', () => {
      const error: ApiError = { statusCode: 403, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSuggestedAction(error)).toContain('permission');
    });

    test('should suggest rate limiting for 429', () => {
      const error: ApiError = { statusCode: 429, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSuggestedAction(error)).toContain('rate');
    });

    test('should suggest contacting provider for 500', () => {
      const error: ApiError = { statusCode: 500, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSuggestedAction(error)).toContain('provider');
    });
  });

  describe('getSeverity', () => {
    test('should return medium for 429 rate limit', () => {
      const error: ApiError = { statusCode: 429, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSeverity(error)).toBe('medium');
    });

    test('should return high for 4xx client errors', () => {
      const error: ApiError = { statusCode: 400, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSeverity(error)).toBe('high');
    });

    test('should return critical for 5xx server errors', () => {
      const error: ApiError = { statusCode: 500, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSeverity(error)).toBe('critical');
    });

    test('should return medium for unknown status codes', () => {
      const error: ApiError = { statusCode: 200, statusText: '', message: '', url: '', method: 'GET', timestamp: new Date() };
      expect(errorDetector.getSeverity(error)).toBe('medium');
    });
  });
});

