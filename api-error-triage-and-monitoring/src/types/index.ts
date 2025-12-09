export interface ApiCallContext {
  url: string;
  method: string;
  service?: string;
  requestId?: string;
  timestamp?: Date;
  headers?: Record<string, string>;
  body?: any;
}

export interface ApiError {
  statusCode: number;
  statusText: string;
  message: string;
  url: string;
  method: string;
  service?: string;
  requestId?: string;
  responseBody?: any;
  responseHeaders?: Record<string, string>;
  timestamp: Date;
  retryCount?: number;
  maxRetries?: number;
}

export interface RetryConfig {
  maxRetries: number;
  initialDelayMs: number;
  exponentialBase: number;
  maxDelayMs?: number;
  retryableStatusCodes?: number[];
}

export interface NotificationConfig {
  slack?: {
    webhookUrl: string;
    channel?: string;
    enabled: boolean;
  };
  email?: {
    enabled: boolean;
    from: string;
    to: string | string[];
    smtp: {
      host: string;
      port: number;
      secure: boolean;
      auth: {
        user: string;
        pass: string;
      };
    };
  };
  alertOnFirstFailure: boolean;
  alertOnMaxRetries: boolean;
}

export interface DiagnosticInfo {
  error: ApiError;
  context: ApiCallContext;
  retryAttempts?: number;
  totalRetries?: number;
  timeSinceFirstError?: number;
  suggestedAction?: string;
}

