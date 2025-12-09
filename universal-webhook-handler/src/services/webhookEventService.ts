import { pool } from '../db/connection';
import { WebhookEvent, WebhookRetry, DashboardQuery } from '../types';

export class WebhookEventService {
  /**
   * Checks if an event has already been processed (idempotency check)
   * Returns the existing event if found, null otherwise
   */
  async checkIdempotency(eventId: string, sourceService: string): Promise<WebhookEvent | null> {
    if (!eventId) {
      return null;
    }

    const query = `
      SELECT *
      FROM webhook_events
      WHERE event_id = $1 AND source_service = $2
      LIMIT 1
    `;
    
    const result = await pool.query(query, [eventId, sourceService]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    return this.mapRowToEvent(result.rows[0]);
  }

  /**
   * Creates a new webhook event record
   */
  async createEvent(event: Omit<WebhookEvent, 'id' | 'created_at'>): Promise<WebhookEvent> {
    const query = `
      INSERT INTO webhook_events (
        event_id, source_service, event_type, signature, signature_valid,
        raw_payload, normalized_payload, status, max_retries, downstream_url
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `;
    
    const values = [
      event.event_id || null,
      event.source_service,
      event.event_type || null,
      event.signature || null,
      event.signature_valid ?? null,
      JSON.stringify(event.raw_payload),
      event.normalized_payload ? JSON.stringify(event.normalized_payload) : null,
      event.status || 'pending',
      event.max_retries || 3,
      event.downstream_url || null,
    ];
    
    const result = await pool.query(query, values);
    return this.mapRowToEvent(result.rows[0]);
  }

  /**
   * Updates event status
   */
  async updateEventStatus(
    eventId: string,
    status: WebhookEvent['status'],
    errorMessage?: string,
    responseStatus?: number,
    responseBody?: string
  ): Promise<void> {
    const query = `
      UPDATE webhook_events
      SET status = $1,
          error_message = COALESCE($2, error_message),
          downstream_response_status = COALESCE($3, downstream_response_status),
          downstream_response_body = COALESCE($4, downstream_response_body),
          processed_at = CASE WHEN $1 IN ('success', 'failed') THEN NOW() ELSE processed_at END
      WHERE id = $5
    `;
    
    await pool.query(query, [status, errorMessage || null, responseStatus || null, responseBody || null, eventId]);
  }

  /**
   * Increments retry count and sets next retry time
   */
  async incrementRetry(
    eventId: string,
    nextRetryAt: Date
  ): Promise<void> {
    const query = `
      UPDATE webhook_events
      SET retry_count = retry_count + 1,
          last_retry_at = NOW(),
          next_retry_at = $1,
          status = 'retrying'
      WHERE id = $2
    `;
    
    await pool.query(query, [nextRetryAt, eventId]);
  }

  /**
   * Gets events ready for retry
   */
  async getEventsForRetry(limit: number = 10): Promise<WebhookEvent[]> {
    const query = `
      SELECT *
      FROM webhook_events
      WHERE status IN ('failed', 'retrying')
        AND retry_count < max_retries
        AND next_retry_at <= NOW()
      ORDER BY next_retry_at ASC
      LIMIT $1
    `;
    
    const result = await pool.query(query, [limit]);
    return result.rows.map(row => this.mapRowToEvent(row));
  }

  /**
   * Gets events for dashboard
   */
  async getEventsForDashboard(query: DashboardQuery): Promise<{ events: WebhookEvent[]; total: number }> {
    const limit = query.limit || 50;
    const offset = query.offset || 0;
    
    let whereClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;
    
    if (query.source_service) {
      whereClauses.push(`source_service = $${paramIndex++}`);
      params.push(query.source_service);
    }
    
    if (query.status) {
      whereClauses.push(`status = $${paramIndex++}`);
      params.push(query.status);
    }
    
    if (query.start_date) {
      whereClauses.push(`created_at >= $${paramIndex++}`);
      params.push(query.start_date);
    }
    
    if (query.end_date) {
      whereClauses.push(`created_at <= $${paramIndex++}`);
      params.push(query.end_date);
    }
    
    const whereClause = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    
    // Get total count
    const countQuery = `SELECT COUNT(*) as total FROM webhook_events ${whereClause}`;
    const countResult = await pool.query(countQuery, params);
    const total = parseInt(countResult.rows[0].total, 10);
    
    // Get events
    const eventsQuery = `
      SELECT *
      FROM webhook_events
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT $${paramIndex++} OFFSET $${paramIndex++}
    `;
    params.push(limit, offset);
    
    const eventsResult = await pool.query(eventsQuery, params);
    const events = eventsResult.rows.map(row => this.mapRowToEvent(row));
    
    return { events, total };
  }

  /**
   * Gets event by ID
   */
  async getEventById(eventId: string): Promise<WebhookEvent | null> {
    const query = 'SELECT * FROM webhook_events WHERE id = $1';
    const result = await pool.query(query, [eventId]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    return this.mapRowToEvent(result.rows[0]);
  }

  /**
   * Creates a retry record
   */
  async createRetry(retry: Omit<WebhookRetry, 'id' | 'created_at'>): Promise<WebhookRetry> {
    const query = `
      INSERT INTO webhook_retries (
        webhook_event_id, attempt_number, status, response_status,
        response_body, error_message, retry_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `;
    
    const values = [
      retry.webhook_event_id,
      retry.attempt_number,
      retry.status,
      retry.response_status || null,
      retry.response_body || null,
      retry.error_message || null,
      retry.retry_at,
    ];
    
    const result = await pool.query(query, values);
    return this.mapRowToRetry(result.rows[0]);
  }

  /**
   * Gets retries for an event
   */
  async getRetriesForEvent(eventId: string): Promise<WebhookRetry[]> {
    const query = `
      SELECT *
      FROM webhook_retries
      WHERE webhook_event_id = $1
      ORDER BY attempt_number ASC
    `;
    
    const result = await pool.query(query, [eventId]);
    return result.rows.map(row => this.mapRowToRetry(row));
  }

  /**
   * Maps database row to WebhookEvent
   */
  private mapRowToEvent(row: any): WebhookEvent {
    return {
      id: row.id,
      event_id: row.event_id,
      source_service: row.source_service,
      event_type: row.event_type,
      signature: row.signature,
      signature_valid: row.signature_valid,
      raw_payload: typeof row.raw_payload === 'string' ? JSON.parse(row.raw_payload) : row.raw_payload,
      normalized_payload: row.normalized_payload ? (typeof row.normalized_payload === 'string' ? JSON.parse(row.normalized_payload) : row.normalized_payload) : undefined,
      status: row.status,
      retry_count: row.retry_count,
      max_retries: row.max_retries,
      last_retry_at: row.last_retry_at,
      next_retry_at: row.next_retry_at,
      downstream_url: row.downstream_url,
      downstream_response_status: row.downstream_response_status,
      downstream_response_body: row.downstream_response_body,
      error_message: row.error_message,
      processed_at: row.processed_at,
      created_at: row.created_at,
    };
  }

  /**
   * Maps database row to WebhookRetry
   */
  private mapRowToRetry(row: any): WebhookRetry {
    return {
      id: row.id,
      webhook_event_id: row.webhook_event_id,
      attempt_number: row.attempt_number,
      status: row.status,
      response_status: row.response_status,
      response_body: row.response_body,
      error_message: row.error_message,
      retry_at: row.retry_at,
      created_at: row.created_at,
    };
  }
}

