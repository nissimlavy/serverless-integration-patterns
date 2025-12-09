import * as crypto from 'crypto';
import { WebhookConfig } from '../types';

export class SignatureValidator {
  /**
   * Validates webhook signature based on algorithm type
   */
  static validate(
    payload: string | Buffer,
    signature: string,
    secret: string,
    algorithm: 'hmac-sha256' | 'stripe' | 'none' = 'hmac-sha256'
  ): boolean {
    if (algorithm === 'none') {
      return true; // Skip validation
    }

    if (!signature || !secret) {
      return false;
    }

    try {
      if (algorithm === 'stripe') {
        return this.validateStripeSignature(payload, signature, secret);
      } else {
        return this.validateHmacSignature(payload, signature, secret);
      }
    } catch (error) {
      console.error('Signature validation error:', error);
      return false;
    }
  }

  /**
   * Validates HMAC-SHA256 signature
   * Format: signature header contains the hex digest
   */
  private static validateHmacSignature(
    payload: string | Buffer,
    signature: string,
    secret: string
  ): boolean {
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(payload);
    const expectedSignature = hmac.digest('hex');
    
    // Support both hex and base64 signatures
    const providedSignature = signature.replace(/^sha256=/, ''); // Remove prefix if present
    
    // Try hex comparison first
    if (crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'hex'),
      Buffer.from(providedSignature, 'hex')
    )) {
      return true;
    }
    
    // Try base64 comparison
    const expectedBase64 = hmac.digest('base64');
    return crypto.timingSafeEqual(
      Buffer.from(expectedBase64),
      Buffer.from(providedSignature, 'base64')
    );
  }

  /**
   * Validates Stripe-style signature
   * Format: timestamp,signature (where signature is HMAC of timestamp.payload)
   */
  private static validateStripeSignature(
    payload: string | Buffer,
    signature: string,
    secret: string
  ): boolean {
    const elements = signature.split(',');
    const signatureHash = elements.find((el) => el.startsWith('v1='));
    
    if (!signatureHash) {
      return false;
    }
    
    const sig = signatureHash.split('=')[1];
    const timestamp = elements.find((el) => el.startsWith('t='))?.split('=')[1];
    
    if (!timestamp || !sig) {
      return false;
    }
    
    // Check timestamp (optional: reject if too old)
    const timestampInt = parseInt(timestamp, 10);
    const currentTime = Math.floor(Date.now() / 1000);
    const fiveMinutes = 300;
    
    if (Math.abs(currentTime - timestampInt) > fiveMinutes) {
      return false; // Signature too old
    }
    
    // Reconstruct signed payload
    const signedPayload = `${timestamp}.${payload}`;
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(signedPayload);
    const expectedSignature = hmac.digest('hex');
    
    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature),
      Buffer.from(sig)
    );
  }

  /**
   * Extracts signature from request headers
   */
  static extractSignature(
    headers: Record<string, string | string[] | undefined>,
    signatureHeader: string = 'x-signature'
  ): string | null {
    const headerValue = headers[signatureHeader.toLowerCase()] || 
                       headers['x-signature'] ||
                       headers['stripe-signature'] ||
                       headers['x-hub-signature-256'];
    
    if (!headerValue) {
      return null;
    }
    
    if (Array.isArray(headerValue)) {
      return headerValue[0];
    }
    
    return headerValue;
  }
}

