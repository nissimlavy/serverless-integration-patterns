import { Router, Request, Response } from 'express';
import { SignatureValidator } from '../services/signatureValidator';
import { PayloadNormalizer } from '../services/payloadNormalizer';
import { WebhookEventService } from '../services/webhookEventService';
import { RetryService } from '../services/retryService';
import { WebhookConfig } from '../types';
import axios, { AxiosError } from 'axios';

const router = Router();
const eventService = new WebhookEventService();
const retryService = new RetryService();

// In-memory config store (in production, use a database or config service)
const webhookConfigs: Map<string, WebhookConfig> = new Map();

/**
 * POST /webhooks/:source
 * Universal webhook endpoint that accepts webhooks from any service
 */
router.post('/:source', async (req: Request, res: Response) => {
  const sourceService = req.params.source;
  const rawPayload = req.body;
  const rawBody = JSON.stringify(rawPayload);
  
  // Get or create config for this source
  let config = webhookConfigs.get(sourceService);
  if (!config) {
    // Default config
    config = {
      source_service: sourceService,
      signature_algorithm: 'none',
      max_retries: parseInt(process.env.DEFAULT_MAX_RETRIES || '3', 10),
      normalize_payload: true,
    };
  }

  try {
    // Extract event ID for idempotency check
    const incomingEventId = rawPayload.id || rawPayload.event_id || rawPayload.eventId;
    
    // Idempotency check - prevent duplicate processing
    if (incomingEventId) {
      const existingEvent = await eventService.checkIdempotency(incomingEventId, sourceService);
      if (existingEvent) {
        console.log(`[Idempotency] Duplicate event detected: ${incomingEventId} for ${sourceService}`);
        return res.status(200).json({
          success: true,
          event_id: existingEvent.id,
          status: existingEvent.status,
          signature_valid: existingEvent.signature_valid,
          duplicate: true,
          message: 'Event already processed (idempotency check)',
        });
      }
    }

    // Extract and validate signature
    const signature = SignatureValidator.extractSignature(
      req.headers,
      config.signature_header
    );
    
    let signatureValid = true;
    if (config.signature_secret && signature && config.signature_algorithm !== 'none') {
      // Get raw body for signature validation
      const rawBodyBuffer = Buffer.from(rawBody);
      signatureValid = SignatureValidator.validate(
        rawBodyBuffer,
        signature,
        config.signature_secret,
        config.signature_algorithm || 'hmac-sha256'
      );
    }

    // Normalize payload if enabled
    let normalizedPayload;
    if (config.normalize_payload) {
      normalizedPayload = PayloadNormalizer.normalize(rawPayload, sourceService, config);
    }

    // Create event record
    const event = await eventService.createEvent({
      event_id: normalizedPayload?.event_id || rawPayload.id || rawPayload.event_id,
      source_service: sourceService,
      event_type: normalizedPayload?.event_type || rawPayload.type || rawPayload.event_type,
      signature: signature || undefined,
      signature_valid: signatureValid,
      raw_payload: rawPayload,
      normalized_payload: normalizedPayload,
      status: 'pending',
      max_retries: config.max_retries || 3,
      downstream_url: config.downstream_url,
    });

    // If signature is invalid, log but don't process
    if (!signatureValid && config.signature_secret) {
      await eventService.updateEventStatus(
        event.id!,
        'failed',
        'Invalid signature'
      );
      
      return res.status(401).json({
        success: false,
        error: 'Invalid signature',
        event_id: event.id,
      });
    }

    // Process downstream if URL is configured
    if (config.downstream_url) {
      await processDownstream(event, config, normalizedPayload || rawPayload);
    } else {
      // No downstream URL - just log the event
      await eventService.updateEventStatus(event.id!, 'success');
    }

    // Return success response
    res.status(200).json({
      success: true,
      event_id: event.id,
      status: 'processed',
      signature_valid: signatureValid,
    });

  } catch (error) {
    console.error('Webhook processing error:', error);
    
    res.status(500).json({
      success: false,
      error: 'Failed to process webhook',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Processes webhook to downstream service
 */
async function processDownstream(
  event: any,
  config: WebhookConfig,
  payload: Record<string, any>
): Promise<void> {
  try {
    await eventService.updateEventStatus(event.id, 'processing');

    const response = await axios.post(config.downstream_url!, payload, {
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Universal-Webhook-Handler/1.0',
        'X-Webhook-Source': config.source_service,
        'X-Webhook-Event-Id': event.id,
        'X-Webhook-Processed-At': new Date().toISOString(),
      },
      timeout: 30000,
      validateStatus: (status) => status < 500,
    });

    if (response.status >= 200 && response.status < 300) {
      await eventService.updateEventStatus(
        event.id,
        'success',
        undefined,
        response.status,
        JSON.stringify(response.data)
      );
    } else {
      // Client error - don't retry
      await eventService.updateEventStatus(
        event.id,
        'failed',
        `Client error: ${response.status}`,
        response.status,
        JSON.stringify(response.data)
      );
    }

  } catch (error) {
    const axiosError = error as AxiosError;
    
    // Server error or network error - schedule retry
    const statusCode = axiosError.response?.status;
    if ((statusCode && statusCode >= 500) || !axiosError.response) {
      const retryCount = event.retry_count || 0;
      const delay = calculateRetryDelay(retryCount);
      const nextRetryAt = new Date(Date.now() + delay);

      await eventService.incrementRetry(event.id, nextRetryAt);
      await eventService.updateEventStatus(
        event.id,
        'retrying',
        axiosError.message,
        axiosError.response?.status
      );
    } else {
      // Client error - don't retry
      await eventService.updateEventStatus(
        event.id,
        'failed',
        axiosError.message,
        axiosError.response?.status
      );
    }
  }
}

/**
 * Calculates retry delay
 */
function calculateRetryDelay(attemptNumber: number): number {
  const delays = [1000, 2000, 5000, 10000, 30000];
  if (attemptNumber < delays.length) {
    return delays[attemptNumber];
  }
  return delays[delays.length - 1] * Math.pow(2, attemptNumber - delays.length);
}

/**
 * PUT /webhooks/:source/config
 * Configure webhook settings for a source
 */
router.put('/:source/config', async (req: Request, res: Response) => {
  const sourceService = req.params.source;
  const config: WebhookConfig = {
    source_service: sourceService,
    ...req.body,
  };

  webhookConfigs.set(sourceService, config);

  res.json({
    success: true,
    config,
  });
});

/**
 * GET /webhooks/:source/config
 * Get webhook configuration for a source
 */
router.get('/:source/config', (req: Request, res: Response) => {
  const sourceService = req.params.source;
  const config = webhookConfigs.get(sourceService);

  if (!config) {
    return res.status(404).json({
      success: false,
      error: 'Configuration not found',
    });
  }

  // Don't expose secret
  const { signature_secret, ...safeConfig } = config;
  
  res.json({
    success: true,
    config: safeConfig,
  });
});

export default router;

