import { ApiError } from '../types';
import * as dotenv from 'dotenv';

dotenv.config();

export class ErrorDetector {
  private monitoredStatusCodes: Set<number>;

  constructor() {
    const codes = process.env.MONITOR_STATUS_CODES || '400,401,403,429,500,502,503,504';
    this.monitoredStatusCodes = new Set(
      codes.split(',').map(code => parseInt(code.trim(), 10))
    );
  }

  /**
   * Checks if an error should be monitored
   */
  shouldMonitor(error: ApiError): boolean {
    return this.monitoredStatusCodes.has(error.statusCode);
  }

  /**
   * Categorizes error type
   */
  categorizeError(error: ApiError): string {
    const code = error.statusCode;

    if (code >= 400 && code < 500) {
      if (code === 400) return 'Bad Request';
      if (code === 401) return 'Unauthorized';
      if (code === 403) return 'Forbidden';
      if (code === 404) return 'Not Found';
      if (code === 429) return 'Rate Limited';
      return 'Client Error';
    }

    if (code >= 500) {
      if (code === 500) return 'Internal Server Error';
      if (code === 502) return 'Bad Gateway';
      if (code === 503) return 'Service Unavailable';
      if (code === 504) return 'Gateway Timeout';
      return 'Server Error';
    }

    return 'Unknown Error';
  }

  /**
   * Determines if error is retryable
   */
  isRetryable(error: ApiError): boolean {
    // Retry on server errors and rate limits
    if (error.statusCode >= 500) return true;
    if (error.statusCode === 429) return true; // Rate limit
    if (error.statusCode === 408) return true; // Request timeout
    
    // Don't retry client errors (except 429)
    if (error.statusCode >= 400 && error.statusCode < 500) {
      return false;
    }

    return false;
  }

  /**
   * Gets suggested action for error
   */
  getSuggestedAction(error: ApiError): string {
    const code = error.statusCode;

    if (code === 400) {
      return 'Review request payload and parameters';
    }
    if (code === 401) {
      return 'Check authentication credentials and tokens';
    }
    if (code === 403) {
      return 'Verify API permissions and access rights';
    }
    if (code === 429) {
      return 'Implement rate limiting or back off requests';
    }
    if (code >= 500) {
      return 'Contact API provider or check service status';
    }

    return 'Review error details and API documentation';
  }

  /**
   * Gets severity level
   */
  getSeverity(error: ApiError): 'low' | 'medium' | 'high' | 'critical' {
    const code = error.statusCode;

    if (code === 429) return 'medium'; // Rate limit
    if (code >= 400 && code < 500) return 'high'; // Client errors
    if (code >= 500) return 'critical'; // Server errors

    return 'medium';
  }
}

