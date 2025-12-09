/**
 * Tests for safeRequest module
 * 
 * Tests retry behavior, exponential backoff, and error handling
 */

import { jest } from '@jest/globals';

// Mock axios before importing safeRequest
const mockAxios = jest.fn();
jest.unstable_mockModule('axios', () => ({
  default: mockAxios,
}));

// Import after mocking
const { safeRequest, isRetryableError, calculateDelay, SafeRequestError } = await import('../src/safeRequest.js');

describe('safeRequest', () => {
  beforeEach(() => {
    mockAxios.mockReset();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('successful requests', () => {
    test('should return response on successful request', async () => {
      const mockResponse = { data: { id: 1, name: 'Test' }, status: 200 };
      mockAxios.mockResolvedValueOnce(mockResponse);

      const result = await safeRequest({ url: 'https://api.example.com/test' });

      expect(result).toEqual(mockResponse);
      expect(mockAxios).toHaveBeenCalledTimes(1);
    });

    test('should pass request config to axios', async () => {
      const mockResponse = { data: {}, status: 200 };
      mockAxios.mockResolvedValueOnce(mockResponse);

      const config = {
        url: 'https://api.example.com/test',
        method: 'POST',
        headers: { 'Authorization': 'Bearer token' },
        data: { foo: 'bar' },
      };

      await safeRequest(config);

      expect(mockAxios).toHaveBeenCalledWith(config);
    });
  });

  describe('retry behavior', () => {
    test('should retry on 429 rate limit error', async () => {
      const rateLimitError = {
        response: { status: 429, data: 'Rate limited' },
        message: 'Request failed with status code 429',
      };
      const successResponse = { data: { success: true }, status: 200 };

      mockAxios
        .mockRejectedValueOnce(rateLimitError)
        .mockRejectedValueOnce(rateLimitError)
        .mockResolvedValueOnce(successResponse);

      const promise = safeRequest(
        { url: 'https://api.example.com/test' },
        { maxRetries: 3, initialDelayMs: 100 }
      );

      // Fast-forward through delays
      await jest.runAllTimersAsync();
      
      const result = await promise;
      
      expect(result).toEqual(successResponse);
      expect(mockAxios).toHaveBeenCalledTimes(3);
    });

    test('should retry on 500 server error', async () => {
      const serverError = {
        response: { status: 500, data: 'Internal Server Error' },
        message: 'Request failed with status code 500',
      };
      const successResponse = { data: { success: true }, status: 200 };

      mockAxios
        .mockRejectedValueOnce(serverError)
        .mockResolvedValueOnce(successResponse);

      const promise = safeRequest(
        { url: 'https://api.example.com/test' },
        { maxRetries: 3, initialDelayMs: 100 }
      );

      await jest.runAllTimersAsync();
      
      const result = await promise;

      expect(result).toEqual(successResponse);
      expect(mockAxios).toHaveBeenCalledTimes(2);
    });

    test('should not retry on 400 client error', async () => {
      const clientError = {
        response: { status: 400, data: 'Bad Request' },
        message: 'Request failed with status code 400',
      };

      mockAxios.mockRejectedValueOnce(clientError);

      await expect(
        safeRequest(
          { url: 'https://api.example.com/test' },
          { maxRetries: 3 }
        )
      ).rejects.toThrow(SafeRequestError);

      expect(mockAxios).toHaveBeenCalledTimes(1);
    });

    test('should not retry on 401 unauthorized error', async () => {
      const authError = {
        response: { status: 401, data: 'Unauthorized' },
        message: 'Request failed with status code 401',
      };

      mockAxios.mockRejectedValueOnce(authError);

      await expect(
        safeRequest(
          { url: 'https://api.example.com/test' },
          { maxRetries: 3 }
        )
      ).rejects.toThrow(SafeRequestError);

      expect(mockAxios).toHaveBeenCalledTimes(1);
    });

    test('should throw after max retries exhausted', async () => {
      jest.useRealTimers(); // Use real timers for this test
      
      const serverError = {
        response: { status: 503, data: 'Service Unavailable' },
        message: 'Request failed with status code 503',
      };

      mockAxios.mockRejectedValue(serverError);

      await expect(
        safeRequest(
          { url: 'https://api.example.com/test' },
          { maxRetries: 2, initialDelayMs: 10 } // Use short delay for faster test
        )
      ).rejects.toThrow(/Max retries \(2\) exhausted/);
      
      jest.useFakeTimers(); // Restore fake timers
    });

    test('should retry on network errors when configured', async () => {
      const networkError = new Error('Network Error');
      networkError.code = 'ECONNREFUSED';
      // No response property = network error

      const successResponse = { data: { success: true }, status: 200 };

      mockAxios
        .mockRejectedValueOnce(networkError)
        .mockResolvedValueOnce(successResponse);

      const promise = safeRequest(
        { url: 'https://api.example.com/test' },
        { maxRetries: 3, initialDelayMs: 100, retryOnNetworkError: true }
      );

      await jest.runAllTimersAsync();
      
      const result = await promise;

      expect(result).toEqual(successResponse);
      expect(mockAxios).toHaveBeenCalledTimes(2);
    });
  });

  describe('SafeRequestError', () => {
    test('should include original error details', async () => {
      jest.useRealTimers(); // Use real timers for this test
      
      const serverError = {
        response: { status: 503, data: 'Service Unavailable' },
        message: 'Request failed with status code 503',
      };

      mockAxios.mockRejectedValue(serverError);

      let caughtError;
      try {
        await safeRequest(
          { url: 'https://api.example.com/test' },
          { maxRetries: 1, initialDelayMs: 10 } // Use short delay for faster test
        );
      } catch (error) {
        caughtError = error;
      }

      expect(caughtError).toBeInstanceOf(SafeRequestError);
      expect(caughtError.statusCode).toBe(503);
      expect(caughtError.attemptsMade).toBe(1); // 1 retry attempt made
      expect(caughtError.retriesExhausted).toBe(true);
      
      jest.useFakeTimers(); // Restore fake timers
    });

    test('should serialize to JSON correctly', async () => {
      const error = new SafeRequestError(
        'Test error',
        { response: { status: 500 } },
        3,
        true
      );

      const json = error.toJSON();

      expect(json).toEqual({
        name: 'SafeRequestError',
        message: 'Test error',
        statusCode: 500,
        attemptsMade: 3,
        retriesExhausted: true,
      });
    });
  });
});

describe('isRetryableError', () => {
  test('should return true for 429 status', () => {
    const error = { response: { status: 429 } };
    expect(isRetryableError(error)).toBe(true);
  });

  test('should return true for 500 status', () => {
    const error = { response: { status: 500 } };
    expect(isRetryableError(error)).toBe(true);
  });

  test('should return true for 502 status', () => {
    const error = { response: { status: 502 } };
    expect(isRetryableError(error)).toBe(true);
  });

  test('should return true for 503 status', () => {
    const error = { response: { status: 503 } };
    expect(isRetryableError(error)).toBe(true);
  });

  test('should return true for 504 status', () => {
    const error = { response: { status: 504 } };
    expect(isRetryableError(error)).toBe(true);
  });

  test('should return false for 400 status', () => {
    const error = { response: { status: 400 } };
    expect(isRetryableError(error)).toBe(false);
  });

  test('should return false for 401 status', () => {
    const error = { response: { status: 401 } };
    expect(isRetryableError(error)).toBe(false);
  });

  test('should return false for 404 status', () => {
    const error = { response: { status: 404 } };
    expect(isRetryableError(error)).toBe(false);
  });

  test('should return true for network errors when configured', () => {
    const error = { message: 'Network Error' }; // No response = network error
    expect(isRetryableError(error, { retryOnNetworkError: true })).toBe(true);
  });

  test('should return false for network errors when not configured', () => {
    const error = { message: 'Network Error' };
    expect(isRetryableError(error, { retryOnNetworkError: false })).toBe(false);
  });
});

describe('calculateDelay', () => {
  test('should calculate exponential backoff correctly', () => {
    const config = {
      initialDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 30000,
      jitterFactor: 0, // No jitter for predictable testing
    };

    // Attempt 1: 1000 * 2^0 = 1000ms
    expect(calculateDelay(1, config)).toBe(1000);

    // Attempt 2: 1000 * 2^1 = 2000ms
    expect(calculateDelay(2, config)).toBe(2000);

    // Attempt 3: 1000 * 2^2 = 4000ms
    expect(calculateDelay(3, config)).toBe(4000);

    // Attempt 4: 1000 * 2^3 = 8000ms
    expect(calculateDelay(4, config)).toBe(8000);

    // Attempt 5: 1000 * 2^4 = 16000ms
    expect(calculateDelay(5, config)).toBe(16000);
  });

  test('should cap delay at maxDelayMs', () => {
    const config = {
      initialDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 10000, // Cap at 10 seconds
      jitterFactor: 0,
    };

    // Attempt 5: Would be 16000, but capped at 10000
    expect(calculateDelay(5, config)).toBe(10000);

    // Attempt 10: Would be 512000, but capped at 10000
    expect(calculateDelay(10, config)).toBe(10000);
  });

  test('should add jitter to delay', () => {
    const config = {
      initialDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 30000,
      jitterFactor: 0.3, // 30% jitter
    };

    // Run multiple times to verify jitter varies
    const delays = new Set();
    for (let i = 0; i < 10; i++) {
      delays.add(calculateDelay(1, config));
    }

    // With jitter, we should get different values
    // Base delay is 1000, with 30% jitter: 700-1300
    expect(delays.size).toBeGreaterThan(1);
    
    for (const delay of delays) {
      expect(delay).toBeGreaterThanOrEqual(700);
      expect(delay).toBeLessThanOrEqual(1300);
    }
  });

  test('should handle custom multipliers', () => {
    const config = {
      initialDelayMs: 500,
      backoffMultiplier: 3, // Triple each time
      maxDelayMs: 50000,
      jitterFactor: 0,
    };

    // Attempt 1: 500 * 3^0 = 500ms
    expect(calculateDelay(1, config)).toBe(500);

    // Attempt 2: 500 * 3^1 = 1500ms
    expect(calculateDelay(2, config)).toBe(1500);

    // Attempt 3: 500 * 3^2 = 4500ms
    expect(calculateDelay(3, config)).toBe(4500);
  });
});

