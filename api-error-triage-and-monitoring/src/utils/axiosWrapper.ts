import { AxiosInstance, AxiosRequestConfig } from 'axios';
import { ErrorTriageService } from '../services/errorTriageService';
import { RetryConfig } from '../types';

/**
 * Creates a monitored axios instance
 * This is the main entry point for wrapping API calls
 */
export function createMonitoredAxios(
  service?: string,
  retryConfig?: Partial<RetryConfig>
): AxiosInstance {
  const errorTriageService = new ErrorTriageService();
  return errorTriageService.createMonitoredAxios(service, retryConfig);
}

/**
 * Wraps an existing axios instance with monitoring
 */
export function wrapAxiosInstance(
  axiosInstance: AxiosInstance,
  service?: string,
  retryConfig?: Partial<RetryConfig>
): AxiosInstance {
  const errorTriageService = new ErrorTriageService();
  return errorTriageService.createMonitoredAxios(service, retryConfig);
}

