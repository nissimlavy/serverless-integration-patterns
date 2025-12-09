import axios from 'axios';

/**
 * Safe Request Module
 * 
 * Provides HTTP request functionality with:
 * - Automatic retry on 429 (rate limit) and 5xx errors
 * - Exponential backoff with jitter
 * - Configurable retry limits
 * - Detailed logging
 */

/**
 * Default configuration for retry behavior
 */
const DEFAULT_CONFIG = {
  maxRetries: 5,
  initialDelayMs: 1000,
  maxDelayMs: 30000,
  backoffMultiplier: 2,
  jitterFactor: 0.3, // 30% jitter
  retryableStatusCodes: [429, 500, 502, 503, 504],
  retryOnNetworkError: true,
};

/**
 * Makes an HTTP request with automatic retry and exponential backoff
 * 
 * @param {import('axios').AxiosRequestConfig} requestConfig - Axios request configuration
 * @param {RetryConfig} [retryConfig] - Optional retry configuration
 * @returns {Promise<import('axios').AxiosResponse>} The response
 * @throws {SafeRequestError} If all retries are exhausted
 */
export async function safeRequest(requestConfig, retryConfig = {}) {
  const config = { ...DEFAULT_CONFIG, ...retryConfig };
  let lastError = null;
  let attempt = 0;

  while (attempt <= config.maxRetries) {
    try {
      const response = await axios(requestConfig);
      
      if (attempt > 0) {
        logRetrySuccess(requestConfig, attempt);
      }
      
      return response;
    } catch (error) {
      lastError = error;
      attempt++;

      // Check if error is retryable
      if (!isRetryableError(error, config)) {
        logNonRetryableError(requestConfig, error);
        throw new SafeRequestError(
          `Non-retryable error: ${error.message}`,
          error,
          attempt - 1,
          false
        );
      }

      // Check if we've exhausted retries
      if (attempt > config.maxRetries) {
        logMaxRetriesExhausted(requestConfig, error, config.maxRetries);
        throw new SafeRequestError(
          `Max retries (${config.maxRetries}) exhausted: ${error.message}`,
          error,
          attempt - 1,
          true
        );
      }

      // Calculate delay with exponential backoff + jitter
      const delay = calculateDelay(attempt, config);
      
      logRetryAttempt(requestConfig, error, attempt, delay, config.maxRetries);

      // Wait before retrying
      await sleep(delay);
    }
  }

  // Should never reach here, but just in case
  throw lastError;
}

/**
 * Checks if an error is retryable based on configuration
 * 
 * @param {Error} error - The error to check
 * @param {Object} config - Retry configuration
 * @returns {boolean} True if error is retryable
 */
export function isRetryableError(error, config = DEFAULT_CONFIG) {
  // Network errors (no response)
  if (!error.response) {
    return config.retryOnNetworkError;
  }

  // Check if status code is retryable
  return config.retryableStatusCodes.includes(error.response.status);
}

/**
 * Calculates retry delay with exponential backoff and jitter
 * 
 * Formula: delay = min(initialDelay * (multiplier ^ attempt), maxDelay) * (1 + random * jitter)
 * 
 * @param {number} attempt - Current attempt number (1-indexed)
 * @param {Object} config - Retry configuration
 * @returns {number} Delay in milliseconds
 */
export function calculateDelay(attempt, config = DEFAULT_CONFIG) {
  // Exponential backoff
  const exponentialDelay = config.initialDelayMs * Math.pow(config.backoffMultiplier, attempt - 1);
  
  // Cap at max delay
  const cappedDelay = Math.min(exponentialDelay, config.maxDelayMs);
  
  // Add jitter to prevent thundering herd
  const jitter = 1 + (Math.random() * 2 - 1) * config.jitterFactor;
  
  return Math.floor(cappedDelay * jitter);
}

/**
 * Sleep utility
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Custom error class for safe request failures
 */
export class SafeRequestError extends Error {
  constructor(message, originalError, attemptsMade, retriesExhausted) {
    super(message);
    this.name = 'SafeRequestError';
    this.originalError = originalError;
    this.attemptsMade = attemptsMade;
    this.retriesExhausted = retriesExhausted;
    this.statusCode = originalError?.response?.status;
    this.isOperational = true;
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      statusCode: this.statusCode,
      attemptsMade: this.attemptsMade,
      retriesExhausted: this.retriesExhausted,
    };
  }
}

/**
 * Extracts Retry-After header from response
 * @param {import('axios').AxiosError} error
 * @returns {number|null} Retry delay in ms, or null if not present
 */
export function getRetryAfterDelay(error) {
  const retryAfter = error.response?.headers?.['retry-after'];
  
  if (!retryAfter) return null;
  
  // If it's a number, it's seconds
  const seconds = parseInt(retryAfter, 10);
  if (!isNaN(seconds)) {
    return seconds * 1000;
  }
  
  // If it's a date string, calculate delay
  const retryDate = new Date(retryAfter);
  if (!isNaN(retryDate.getTime())) {
    return Math.max(0, retryDate.getTime() - Date.now());
  }
  
  return null;
}

// ============================================
// Logging Functions
// ============================================

function logRetryAttempt(requestConfig, error, attempt, delay, maxRetries) {
  const statusCode = error.response?.status || 'NETWORK_ERROR';
  const url = requestConfig.url || requestConfig;
  
  console.log(`[SafeRequest] Retry ${attempt}/${maxRetries} for ${requestConfig.method || 'GET'} ${url}`);
  console.log(`  └─ Status: ${statusCode}, Waiting: ${delay}ms`);
}

function logRetrySuccess(requestConfig, attempts) {
  const url = requestConfig.url || requestConfig;
  console.log(`[SafeRequest] ✓ Success after ${attempts} retries: ${requestConfig.method || 'GET'} ${url}`);
}

function logNonRetryableError(requestConfig, error) {
  const statusCode = error.response?.status || 'NETWORK_ERROR';
  const url = requestConfig.url || requestConfig;
  console.log(`[SafeRequest] ✗ Non-retryable error for ${requestConfig.method || 'GET'} ${url}: ${statusCode}`);
}

function logMaxRetriesExhausted(requestConfig, error, maxRetries) {
  const statusCode = error.response?.status || 'NETWORK_ERROR';
  const url = requestConfig.url || requestConfig;
  console.log(`[SafeRequest] ✗ Max retries (${maxRetries}) exhausted for ${requestConfig.method || 'GET'} ${url}: ${statusCode}`);
}

/**
 * @typedef {Object} RetryConfig
 * @property {number} [maxRetries=5] - Maximum number of retry attempts
 * @property {number} [initialDelayMs=1000] - Initial delay in milliseconds
 * @property {number} [maxDelayMs=30000] - Maximum delay cap in milliseconds
 * @property {number} [backoffMultiplier=2] - Multiplier for exponential backoff
 * @property {number} [jitterFactor=0.3] - Jitter factor (0-1) to randomize delays
 * @property {number[]} [retryableStatusCodes=[429,500,502,503,504]] - HTTP status codes to retry
 * @property {boolean} [retryOnNetworkError=true] - Whether to retry on network errors
 */

