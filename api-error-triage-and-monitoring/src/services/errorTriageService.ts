import { ApiError, ApiCallContext, DiagnosticInfo, RetryConfig } from '../types';
import { ErrorDetector } from './errorDetector';
import { RetryService } from './retryService';
import { SlackNotifier } from './slackNotifier';
import { EmailNotifier } from './emailNotifier';
import * as dotenv from 'dotenv';

dotenv.config();

/**
 * Error log entry for dashboard
 */
export interface ErrorLogEntry {
  id: string;
  error: ApiError;
  context: ApiCallContext;
  diagnostic: DiagnosticInfo;
  alertType: 'first_failure' | 'max_retries' | 'non_retryable';
  createdAt: Date;
}

/**
 * Dashboard statistics
 */
export interface DashboardStats {
  totalErrors: number;
  errorsByService: Record<string, number>;
  errorsByStatusCode: Record<number, number>;
  errorsByCategory: Record<string, number>;
  recentErrors: ErrorLogEntry[];
  lastHourErrors: number;
  last24HourErrors: number;
  retrySuccessRate: number;
}

export class ErrorTriageService {
  private errorDetector: ErrorDetector;
  private retryService: RetryService;
  private slackNotifier: SlackNotifier;
  private emailNotifier: EmailNotifier;
  private alertOnFirstFailure: boolean;
  private alertOnMaxRetries: boolean;
  
  // Error log storage for dashboard
  private errorLogs: ErrorLogEntry[] = [];
  private maxLogSize: number = 1000;
  private retryAttempts: number = 0;
  private retrySuccesses: number = 0;

  constructor() {
    this.errorDetector = new ErrorDetector();
    this.retryService = new RetryService();
    this.slackNotifier = new SlackNotifier();
    this.emailNotifier = new EmailNotifier();
    this.alertOnFirstFailure = process.env.ALERT_ON_FIRST_FAILURE !== 'false';
    this.alertOnMaxRetries = process.env.ALERT_ON_MAX_RETRIES !== 'false';
  }

  /**
   * Handles API error - detects, retries, and notifies
   */
  async handleError(
    error: ApiError,
    context: ApiCallContext,
    retryConfig?: Partial<RetryConfig>
  ): Promise<void> {
    // Check if error should be monitored
    if (!this.errorDetector.shouldMonitor(error)) {
      return;
    }

    const diagnostic: DiagnosticInfo = {
      error,
      context,
      suggestedAction: this.errorDetector.getSuggestedAction(error),
    };

    // Check if error is retryable
    if (this.errorDetector.isRetryable(error)) {
      await this.handleRetryableError(error, context, diagnostic, retryConfig);
    } else {
      // Non-retryable error - log and send alert immediately
      this.logError(error, context, diagnostic, 'non_retryable');
      await this.sendAlerts(diagnostic, 'first_failure');
    }
  }

  /**
   * Handles retryable errors
   */
  private async handleRetryableError(
    error: ApiError,
    context: ApiCallContext,
    diagnostic: DiagnosticInfo,
    retryConfig?: Partial<RetryConfig>
  ): Promise<void> {
    const maxRetries = retryConfig?.maxRetries || 3;
    const retryCount = error.retryCount || 0;

    diagnostic.retryAttempts = retryCount + 1;
    diagnostic.totalRetries = maxRetries;

    // Alert on first failure if enabled
    if (this.alertOnFirstFailure && retryCount === 0) {
      this.logError(error, context, diagnostic, 'first_failure');
      await this.sendAlerts(diagnostic, 'first_failure');
    }

    // If max retries reached, send final alert
    if (retryCount >= maxRetries && this.alertOnMaxRetries) {
      diagnostic.retryAttempts = maxRetries;
      this.logError(error, context, diagnostic, 'max_retries');
      await this.sendAlerts(diagnostic, 'max_retries');
    }
  }

  /**
   * Sends alerts via configured channels
   */
  private async sendAlerts(diagnostic: DiagnosticInfo, alertType: 'first_failure' | 'max_retries'): Promise<void> {
    const promises: Promise<void>[] = [];

    // Send Slack notification
    promises.push(this.slackNotifier.sendAlert(diagnostic));

    // Send email notification
    promises.push(this.emailNotifier.sendAlert(diagnostic));

    // Wait for all notifications (don't fail if one fails)
    await Promise.allSettled(promises);
  }

  /**
   * Creates a wrapped axios instance with error triage
   */
  createMonitoredAxios(service?: string, retryConfig?: Partial<RetryConfig>) {
    const axiosInstance = this.retryService.createWrappedAxios(retryConfig);

    // Add request interceptor to inject metadata
    axiosInstance.interceptors.request.use((config) => {
      if (!(config as any).metadata) {
        (config as any).metadata = {};
      }
      (config as any).metadata.service = service;
      (config as any).metadata.requestId = this.generateRequestId();
      return config;
    });

    // Add response interceptor for error handling
    axiosInstance.interceptors.response.use(
      (response) => response,
      async (error) => {
        const axiosError = error;
        const config = axiosError.config as any;
        
        const context: ApiCallContext = {
          url: config.url || '',
          method: config.method || 'GET',
          service: config.metadata?.service || service,
          requestId: config.metadata?.requestId,
          headers: config.headers as Record<string, string>,
          body: config.data,
          timestamp: new Date(),
        };

        const apiError: ApiError = {
          statusCode: axiosError.response?.status || 0,
          statusText: axiosError.response?.statusText || axiosError.message,
          message: axiosError.message,
          url: context.url,
          method: context.method,
          service: context.service,
          requestId: context.requestId,
          responseBody: axiosError.response?.data,
          responseHeaders: axiosError.response?.headers as Record<string, string>,
          timestamp: new Date(),
          retryCount: config.metadata?.retryCount || 0,
        };

        // Handle error asynchronously (don't block response)
        this.handleError(apiError, context, retryConfig).catch(err => {
          console.error('Error in error triage handler:', err);
        });

        // Re-throw original error
        return Promise.reject(axiosError);
      }
    );

    return axiosInstance;
  }

  /**
   * Generates unique request ID
   */
  private generateRequestId(): string {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Logs an error for dashboard tracking
   */
  private logError(
    error: ApiError,
    context: ApiCallContext,
    diagnostic: DiagnosticInfo,
    alertType: 'first_failure' | 'max_retries' | 'non_retryable'
  ): void {
    const entry: ErrorLogEntry = {
      id: this.generateRequestId(),
      error,
      context,
      diagnostic,
      alertType,
      createdAt: new Date(),
    };

    this.errorLogs.unshift(entry);

    // Keep log size bounded
    if (this.errorLogs.length > this.maxLogSize) {
      this.errorLogs = this.errorLogs.slice(0, this.maxLogSize);
    }
  }

  /**
   * Track retry attempt
   */
  trackRetryAttempt(success: boolean): void {
    this.retryAttempts++;
    if (success) {
      this.retrySuccesses++;
    }
  }

  /**
   * Get dashboard statistics
   */
  getDashboardStats(): DashboardStats {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const errorsByService: Record<string, number> = {};
    const errorsByStatusCode: Record<number, number> = {};
    const errorsByCategory: Record<string, number> = {};
    let lastHourErrors = 0;
    let last24HourErrors = 0;

    for (const log of this.errorLogs) {
      // Count by service
      const service = log.error.service || 'unknown';
      errorsByService[service] = (errorsByService[service] || 0) + 1;

      // Count by status code
      const statusCode = log.error.statusCode;
      errorsByStatusCode[statusCode] = (errorsByStatusCode[statusCode] || 0) + 1;

      // Count by category
      const category = this.errorDetector.categorizeError(log.error);
      errorsByCategory[category] = (errorsByCategory[category] || 0) + 1;

      // Count time-based
      if (log.createdAt >= oneHourAgo) {
        lastHourErrors++;
      }
      if (log.createdAt >= oneDayAgo) {
        last24HourErrors++;
      }
    }

    return {
      totalErrors: this.errorLogs.length,
      errorsByService,
      errorsByStatusCode,
      errorsByCategory,
      recentErrors: this.errorLogs.slice(0, 10),
      lastHourErrors,
      last24HourErrors,
      retrySuccessRate:
        this.retryAttempts > 0
          ? Math.round((this.retrySuccesses / this.retryAttempts) * 100)
          : 0,
    };
  }

  /**
   * Get all error logs with optional filtering
   */
  getErrorLogs(options?: {
    service?: string;
    statusCode?: number;
    limit?: number;
    offset?: number;
  }): { errors: ErrorLogEntry[]; total: number } {
    let filtered = [...this.errorLogs];

    if (options?.service) {
      filtered = filtered.filter((log) => log.error.service === options.service);
    }

    if (options?.statusCode) {
      filtered = filtered.filter((log) => log.error.statusCode === options.statusCode);
    }

    const total = filtered.length;
    const offset = options?.offset || 0;
    const limit = options?.limit || 50;

    return {
      errors: filtered.slice(offset, offset + limit),
      total,
    };
  }

  /**
   * Get a specific error by ID
   */
  getErrorById(errorId: string): ErrorLogEntry | undefined {
    return this.errorLogs.find((log) => log.id === errorId);
  }

  /**
   * Clear all error logs
   */
  clearLogs(): void {
    this.errorLogs = [];
    this.retryAttempts = 0;
    this.retrySuccesses = 0;
  }
}

