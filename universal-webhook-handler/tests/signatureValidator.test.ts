/**
 * Tests for SignatureValidator service
 */

import * as crypto from 'crypto';
import { SignatureValidator } from '../src/services/signatureValidator';

describe('SignatureValidator', () => {
  describe('validate', () => {
    describe('HMAC-SHA256 validation', () => {
      const secret = 'test-secret-key';
      const payload = '{"test": "data"}';

      test('should validate correct HMAC-SHA256 signature', () => {
        const hmac = crypto.createHmac('sha256', secret);
        hmac.update(payload);
        const signature = hmac.digest('hex');

        const result = SignatureValidator.validate(payload, signature, secret, 'hmac-sha256');
        expect(result).toBe(true);
      });

      test('should reject incorrect signature', () => {
        const wrongSignature = 'invalid-signature-here';

        const result = SignatureValidator.validate(payload, wrongSignature, secret, 'hmac-sha256');
        expect(result).toBe(false);
      });

      test('should validate signature with sha256= prefix', () => {
        const hmac = crypto.createHmac('sha256', secret);
        hmac.update(payload);
        const signature = `sha256=${hmac.digest('hex')}`;

        const result = SignatureValidator.validate(payload, signature, secret, 'hmac-sha256');
        expect(result).toBe(true);
      });

      test('should return false for empty signature', () => {
        const result = SignatureValidator.validate(payload, '', secret, 'hmac-sha256');
        expect(result).toBe(false);
      });

      test('should return false for empty secret', () => {
        const result = SignatureValidator.validate(payload, 'some-sig', '', 'hmac-sha256');
        expect(result).toBe(false);
      });
    });

    describe('Stripe-style validation', () => {
      const secret = 'whsec_test_secret';
      const payload = '{"id": "evt_123"}';

      test('should validate correct Stripe signature', () => {
        const timestamp = Math.floor(Date.now() / 1000);
        const signedPayload = `${timestamp}.${payload}`;
        
        const hmac = crypto.createHmac('sha256', secret);
        hmac.update(signedPayload);
        const sig = hmac.digest('hex');
        
        const signature = `t=${timestamp},v1=${sig}`;

        const result = SignatureValidator.validate(payload, signature, secret, 'stripe');
        expect(result).toBe(true);
      });

      test('should reject expired Stripe signature (> 5 minutes)', () => {
        const timestamp = Math.floor(Date.now() / 1000) - 400; // 6+ minutes ago
        const signedPayload = `${timestamp}.${payload}`;
        
        const hmac = crypto.createHmac('sha256', secret);
        hmac.update(signedPayload);
        const sig = hmac.digest('hex');
        
        const signature = `t=${timestamp},v1=${sig}`;

        const result = SignatureValidator.validate(payload, signature, secret, 'stripe');
        expect(result).toBe(false);
      });

      test('should reject malformed Stripe signature', () => {
        const result = SignatureValidator.validate(payload, 'invalid-format', secret, 'stripe');
        expect(result).toBe(false);
      });

      test('should reject signature without v1= component', () => {
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = `t=${timestamp}`;

        const result = SignatureValidator.validate(payload, signature, secret, 'stripe');
        expect(result).toBe(false);
      });
    });

    describe('No validation (none)', () => {
      test('should always return true when algorithm is none', () => {
        const result = SignatureValidator.validate('any payload', 'any sig', 'any secret', 'none');
        expect(result).toBe(true);
      });
    });
  });

  describe('extractSignature', () => {
    test('should extract signature from custom header', () => {
      const headers = {
        'x-custom-sig': 'signature123',
      };

      const result = SignatureValidator.extractSignature(headers, 'x-custom-sig');
      expect(result).toBe('signature123');
    });

    test('should extract signature from x-signature header', () => {
      const headers = {
        'x-signature': 'signature456',
      };

      const result = SignatureValidator.extractSignature(headers);
      expect(result).toBe('signature456');
    });

    test('should extract signature from stripe-signature header', () => {
      const headers = {
        'stripe-signature': 't=123,v1=abc123',
      };

      const result = SignatureValidator.extractSignature(headers);
      expect(result).toBe('t=123,v1=abc123');
    });

    test('should extract signature from x-hub-signature-256 header', () => {
      const headers = {
        'x-hub-signature-256': 'sha256=abc123',
      };

      const result = SignatureValidator.extractSignature(headers);
      expect(result).toBe('sha256=abc123');
    });

    test('should return null when no signature header found', () => {
      const headers = {
        'content-type': 'application/json',
      };

      const result = SignatureValidator.extractSignature(headers);
      expect(result).toBeNull();
    });

    test('should handle array header values', () => {
      const headers = {
        'x-signature': ['sig1', 'sig2'],
      };

      const result = SignatureValidator.extractSignature(headers);
      expect(result).toBe('sig1');
    });

    test('should handle lowercase header lookup (Express normalizes headers)', () => {
      // Express normalizes headers to lowercase
      const headers = {
        'x-signature': 'signature789',
      };

      const result = SignatureValidator.extractSignature(headers, 'x-signature');
      expect(result).toBe('signature789');
    });
  });
});

