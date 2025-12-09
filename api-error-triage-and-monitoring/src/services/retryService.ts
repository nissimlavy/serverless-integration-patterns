import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';
import { RetryConfig, ApiError, ApiCallContext } from '../types';
import { ErrorDetector } from './errorDetector';

export class RetryService {
  private errorDetector: ErrorDetector;
  private defaultConfig: RetryConfig;

  constructor() {
    this.errorDetector = new ErrorDetector();
    this.defaultConfig = {
      maxRetries: parseInt(process.env.DEFAULT_MAX_RETRIES || '3', 10),
      initialDelayMs: parseInt(process.env.DEFAULT_RETRY_DELAY_MS || '1000', 10),
      exponentialBase: parseFloat(process.env.RETRY_EXPONENTIAL_BASE || '2'),
      maxDelayMs: 30000, // 30 seconds max
      retryableStatusCodes: [429, 500, 502, 503, 504],
    };
  }

  /**
   * Executes API call with retry logic
   */
  async executeWithRetry<T = any>(
    config: AxiosRequestConfig,
    context: ApiCallContext,
    retryConfig?: Partial<RetryConfig>
  ): Promise<AxiosResponse<T>> {
    const finalConfig = { ...this.defaultConfig, ...retryConfig };
    const configWithMeta = config as any;
    const currentRetryCount = configWithMeta.metadata?.retryCount || 0;
    let lastError: ApiError | null = null;
    let attempt = currentRetryCount;

    while (attempt <= finalConfig.maxRetries) {
      try {
        const response = await axios(config);
        return response;
      } catch (error) {
        const axiosError = error as AxiosError;
        const apiError = this.createApiError(axiosError, context, attempt);

        // Check if error is retryable
        if (!this.errorDetector.isRetryable(apiError) || attempt >= finalConfig.maxRetries) {
          throw apiError;
        }

        lastError = apiError;
        attempt++;

        // Update retry count in config metadata
        if (configWithMeta.metadata) {
          configWithMeta.metadata.retryCount = attempt;
        }

        // Calculate delay with exponential backoff
        const delay = this.calculateDelay(attempt, finalConfig);
        
        // Wait before retrying
        await this.sleep(delay);
      }
    }

    throw lastError || new Error('Max retries exceeded');
  }

  /**
   * Creates ApiError from AxiosError
   */
  private createApiError(
    axiosError: AxiosError,
    context: ApiCallContext,
    retryCount: number
  ): ApiError {
    const statusCode = axiosError.response?.status || 0;
    const statusText = axiosError.response?.statusText || axiosError.message;

    return {
      statusCode,
      statusText,
      message: axiosError.message,
      url: context.url,
      method: context.method,
      service: context.service,
      requestId: context.requestId,
      responseBody: axiosError.response?.data,
      responseHeaders: axiosError.response?.headers as Record<string, string>,
      timestamp: new Date(),
      retryCount,
    };
  }

  /**
   * Calculates retry delay with exponential backoff
   */
  private calculateDelay(attempt: number, config: RetryConfig): number {
    const exponentialDelay = config.initialDelayMs * Math.pow(config.exponentialBase, attempt - 1);
    const maxDelay = config.maxDelayMs || 30000;
    return Math.min(exponentialDelay, maxDelay);
  }

  /**
   * Sleep utility
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Creates a wrapped axios instance with automatic retry
   */
  createWrappedAxios(retryConfig?: Partial<RetryConfig>) {
    const instance = axios.create();
    const finalConfig = { ...this.defaultConfig, ...retryConfig };

    // Request interceptor to add context
    instance.interceptors.request.use((config) => {
      if (!(config as any).metadata) {
        (config as any).metadata = {};
      }
      if ((config as any).metadata.retryCount === undefined) {
        (config as any).metadata.retryCount = 0;
      }
      return config;
    });

    // Response interceptor for error handling
    instance.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const config = error.config as any;
        
        if (!config) {
          return Promise.reject(error);
        }

        // Skip retry if this is already a retry attempt (prevent infinite loops)
        if (config.__isRetry) {
          config.__isRetry = false;
          return Promise.reject(error);
        }

        // Initialize retry count if not set
        if (!config.metadata) {
          config.metadata = {};
        }
        if (config.metadata.retryCount === undefined) {
          config.metadata.retryCount = 0;
        }
        
        const context: ApiCallContext = {
          url: config.url || '',
          method: config.method || 'GET',
          service: config.metadata?.service,
          requestId: config.metadata?.requestId,
          headers: config.headers as Record<string, string>,
          body: config.data,
        };

        const axiosError = error as AxiosError;
        const apiError = this.createApiError(axiosError, context, config.metadata.retryCount);

        // Check if error is retryable
        if (!this.errorDetector.isRetryable(apiError) || config.metadata.retryCount >= finalConfig.maxRetries) {
          return Promise.reject(error);
        }

        // Increment retry count
        config.metadata.retryCount++;

        // Calculate delay with exponential backoff
        const delay = this.calculateDelay(config.metadata.retryCount, finalConfig);
        
        // Wait before retrying
        await this.sleep(delay);

        // Mark as retry to prevent interceptor loop
        config.__isRetry = true;

        // Retry the request
        try {
          return await instance.request(config);
        } catch (retryError) {
          return Promise.reject(retryError);
        }
      }
    );

    return instance;
  }
}

