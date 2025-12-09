import axios, { AxiosError } from 'axios';
import { WebhookEventService } from './webhookEventService';
import { WebhookEvent } from '../types';

export class RetryService {
  private eventService: WebhookEventService;
  private defaultRetryDelays: number[] = [1000, 2000, 5000, 10000, 30000]; // milliseconds

  constructor() {
    this.eventService = new WebhookEventService();
  }

  /**
   * Processes retry queue
   */
  async processRetryQueue(limit: number = 10): Promise<void> {
    const events = await this.eventService.getEventsForRetry(limit);
    
    for (const event of events) {
      await this.retryEvent(event);
    }
  }

  /**
   * Retries a failed webhook event
   */
  async retryEvent(event: WebhookEvent): Promise<void> {
    if (!event.downstream_url) {
      await this.eventService.updateEventStatus(
        event.id!,
        'failed',
        'No downstream URL configured'
      );
      return;
    }

    const retryCount = event.retry_count || 0;
    const delay = this.calculateRetryDelay(retryCount);
    const nextRetryAt = new Date(Date.now() + delay);

    try {
      // Update event status to retrying
      await this.eventService.incrementRetry(event.id!, nextRetryAt);

      // Make the request
      const response = await this.makeDownstreamRequest(
        event.downstream_url,
        event.normalized_payload || event.raw_payload,
        event.source_service
      );

      // Success
      await this.eventService.updateEventStatus(
        event.id!,
        'success',
        undefined,
        response.status,
        JSON.stringify(response.data)
      );

      // Log retry success
      await this.eventService.createRetry({
        webhook_event_id: event.id!,
        attempt_number: retryCount + 1,
        status: 'success',
        response_status: response.status,
        response_body: JSON.stringify(response.data),
        retry_at: new Date(),
      });

    } catch (error) {
      const axiosError = error as AxiosError;
      const errorMessage = axiosError.message || 'Unknown error';
      const responseStatus = axiosError.response?.status;
      const responseBody = axiosError.response?.data 
        ? JSON.stringify(axiosError.response.data) 
        : undefined;

      // Check if we should retry again
      if (retryCount + 1 >= (event.max_retries || 3)) {
        // Max retries reached - mark as failed
        await this.eventService.updateEventStatus(
          event.id!,
          'failed',
          `Max retries reached: ${errorMessage}`,
          responseStatus,
          responseBody
        );
      } else {
        // Schedule next retry
        await this.eventService.updateEventStatus(
          event.id!,
          'retrying',
          errorMessage,
          responseStatus,
          responseBody
        );
      }

      // Log retry failure
      await this.eventService.createRetry({
        webhook_event_id: event.id!,
        attempt_number: retryCount + 1,
        status: 'failed',
        response_status: responseStatus,
        response_body: responseBody,
        error_message: errorMessage,
        retry_at: new Date(),
      });
    }
  }

  /**
   * Makes HTTP request to downstream service
   */
  private async makeDownstreamRequest(
    url: string,
    payload: Record<string, any>,
    sourceService: string
  ): Promise<any> {
    const response = await axios.post(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Universal-Webhook-Handler/1.0',
        'X-Webhook-Source': sourceService,
        'X-Webhook-Processed-At': new Date().toISOString(),
      },
      timeout: 30000, // 30 seconds
      validateStatus: (status) => status < 500, // Don't throw on 4xx errors
    });

    // Treat 4xx as failures (client errors)
    if (response.status >= 400 && response.status < 500) {
      throw new Error(`Client error: ${response.status} ${response.statusText}`);
    }

    return response;
  }

  /**
   * Calculates retry delay with exponential backoff
   */
  private calculateRetryDelay(attemptNumber: number): number {
    if (attemptNumber < this.defaultRetryDelays.length) {
      return this.defaultRetryDelays[attemptNumber];
    }
    
    // Exponential backoff for attempts beyond default delays
    const baseDelay = this.defaultRetryDelays[this.defaultRetryDelays.length - 1];
    return baseDelay * Math.pow(2, attemptNumber - this.defaultRetryDelays.length);
  }

  /**
   * Starts background retry processor
   */
  startRetryProcessor(intervalMs: number = 60000): NodeJS.Timeout {
    return setInterval(async () => {
      try {
        await this.processRetryQueue();
      } catch (error) {
        console.error('Retry processor error:', error);
      }
    }, intervalMs);
  }
}

