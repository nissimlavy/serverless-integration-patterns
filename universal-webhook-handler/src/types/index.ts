export interface WebhookEvent {
  id?: string;
  event_id?: string;
  source_service: string;
  event_type?: string;
  signature?: string;
  signature_valid?: boolean;
  raw_payload: Record<string, any>;
  normalized_payload?: Record<string, any>;
  status?: 'pending' | 'processing' | 'success' | 'failed' | 'retrying';
  retry_count?: number;
  max_retries?: number;
  last_retry_at?: Date;
  next_retry_at?: Date;
  downstream_url?: string;
  downstream_response_status?: number;
  downstream_response_body?: string;
  error_message?: string;
  processed_at?: Date;
  created_at?: Date;
}

export interface WebhookRetry {
  id?: string;
  webhook_event_id: string;
  attempt_number: number;
  status: 'pending' | 'success' | 'failed';
  response_status?: number;
  response_body?: string;
  error_message?: string;
  retry_at: Date;
  created_at?: Date;
}

export interface WebhookConfig {
  source_service: string;
  signature_secret?: string;
  signature_header?: string;
  signature_algorithm?: 'hmac-sha256' | 'stripe' | 'none';
  downstream_url?: string;
  max_retries?: number;
  retry_delays?: number[]; // milliseconds
  normalize_payload?: boolean;
}

export interface NormalizedWebhookPayload {
  event_id: string;
  event_type: string;
  source_service: string;
  timestamp: string;
  data: Record<string, any>;
  metadata?: Record<string, any>;
}

export interface DashboardQuery {
  source_service?: string;
  status?: string;
  limit?: number;
  offset?: number;
  start_date?: string;
  end_date?: string;
}

