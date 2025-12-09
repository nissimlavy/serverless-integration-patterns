/**
 * Tests for ErrorTriageService - Dashboard functionality
 */

import { ErrorTriageService } from '../src/services/errorTriageService';
import { ApiError, ApiCallContext, DiagnosticInfo } from '../src/types';

describe('ErrorTriageService', () => {
  let service: ErrorTriageService;

  beforeEach(() => {
    service = new ErrorTriageService();
  });

  describe('Dashboard Stats', () => {
    test('should return empty stats initially', () => {
      const stats = service.getDashboardStats();

      expect(stats.totalErrors).toBe(0);
      expect(stats.errorsByService).toEqual({});
      expect(stats.errorsByStatusCode).toEqual({});
      expect(stats.errorsByCategory).toEqual({});
      expect(stats.recentErrors).toEqual([]);
      expect(stats.lastHourErrors).toBe(0);
      expect(stats.last24HourErrors).toBe(0);
      expect(stats.retrySuccessRate).toBe(0);
    });

    test('should track retry attempts and success rate', () => {
      service.trackRetryAttempt(true);
      service.trackRetryAttempt(true);
      service.trackRetryAttempt(false);

      const stats = service.getDashboardStats();
      expect(stats.retrySuccessRate).toBe(67); // 2/3 = 67%
    });

    test('should return 0 retry success rate when no attempts', () => {
      const stats = service.getDashboardStats();
      expect(stats.retrySuccessRate).toBe(0);
    });
  });

  describe('Error Logs', () => {
    test('should return empty error logs initially', () => {
      const result = service.getErrorLogs();

      expect(result.errors).toEqual([]);
      expect(result.total).toBe(0);
    });

    test('should support pagination options', () => {
      const result = service.getErrorLogs({ limit: 10, offset: 0 });

      expect(result.errors).toEqual([]);
      expect(result.total).toBe(0);
    });

    test('should support service filter', () => {
      const result = service.getErrorLogs({ service: 'test-service' });

      expect(result.errors).toEqual([]);
      expect(result.total).toBe(0);
    });

    test('should support status code filter', () => {
      const result = service.getErrorLogs({ statusCode: 500 });

      expect(result.errors).toEqual([]);
      expect(result.total).toBe(0);
    });
  });

  describe('Error by ID', () => {
    test('should return undefined for non-existent error', () => {
      const result = service.getErrorById('non-existent-id');
      expect(result).toBeUndefined();
    });
  });

  describe('Clear Logs', () => {
    test('should clear all logs and reset counters', () => {
      // Track some retry attempts
      service.trackRetryAttempt(true);
      service.trackRetryAttempt(false);

      // Clear logs
      service.clearLogs();

      const stats = service.getDashboardStats();
      expect(stats.totalErrors).toBe(0);
      expect(stats.retrySuccessRate).toBe(0);
    });
  });

  describe('createMonitoredAxios', () => {
    test('should create axios instance with service name', () => {
      const axios = service.createMonitoredAxios('test-service');
      expect(axios).toBeDefined();
      expect(typeof axios.get).toBe('function');
      expect(typeof axios.post).toBe('function');
    });

    test('should create axios instance with custom retry config', () => {
      const axios = service.createMonitoredAxios('test-service', {
        maxRetries: 5,
        initialDelayMs: 2000,
      });
      expect(axios).toBeDefined();
    });

    test('should create axios instance without service name', () => {
      const axios = service.createMonitoredAxios();
      expect(axios).toBeDefined();
    });
  });
});

