import * as nodemailer from 'nodemailer';
import { DiagnosticInfo } from '../types';
import { ErrorDetector } from './errorDetector';
import * as dotenv from 'dotenv';

dotenv.config();

export class EmailNotifier {
  private transporter: nodemailer.Transporter | null;
  private from: string;
  private to: string | string[];
  private enabled: boolean;
  private errorDetector: ErrorDetector;

  constructor() {
    this.enabled = process.env.EMAIL_ENABLED === 'true';

    if (this.enabled) {
      const smtpConfig = {
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER || '',
          pass: process.env.SMTP_PASS || '',
        },
      };

      this.transporter = nodemailer.createTransport(smtpConfig);
      this.from = process.env.EMAIL_FROM || 'alerts@yourapp.com';
      this.to = process.env.EMAIL_TO?.split(',') || 'team@yourapp.com';
    } else {
      this.transporter = null;
      this.from = '';
      this.to = '';
    }

    this.errorDetector = new ErrorDetector();
  }

  /**
   * Sends alert via email
   */
  async sendAlert(diagnostic: DiagnosticInfo): Promise<void> {
    if (!this.enabled || !this.transporter) {
      console.log('Email notifications disabled');
      return;
    }

    try {
      const { subject, html, text } = this.buildEmailContent(diagnostic);

      await this.transporter.sendMail({
        from: this.from,
        to: Array.isArray(this.to) ? this.to.join(', ') : this.to,
        subject,
        html,
        text,
      });
    } catch (error) {
      console.error('Failed to send email notification:', error);
    }
  }

  /**
   * Builds email content
   */
  private buildEmailContent(diagnostic: DiagnosticInfo): { subject: string; html: string; text: string } {
    const { error, context, retryAttempts, totalRetries, suggestedAction } = diagnostic;
    const severity = this.errorDetector.getSeverity(error);
    const category = this.errorDetector.categorizeError(error);
    const severityEmoji = this.getSeverityEmoji(severity);

    const subject = `${severityEmoji} API Error: ${category} - ${error.statusCode} ${error.statusText}`;

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: ${this.getSeverityColor(severity)}; color: white; padding: 15px; border-radius: 5px 5px 0 0; }
            .content { background-color: #f9f9f9; padding: 20px; border: 1px solid #ddd; }
            .field { margin: 10px 0; }
            .label { font-weight: bold; color: #555; }
            .value { color: #333; }
            .code { background-color: #f4f4f4; padding: 10px; border-radius: 3px; font-family: monospace; font-size: 12px; overflow-x: auto; }
            .footer { margin-top: 20px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #777; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h2>${severityEmoji} API Error Alert</h2>
            </div>
            <div class="content">
              <div class="field">
                <span class="label">Error Type:</span>
                <span class="value">${category}</span>
              </div>
              <div class="field">
                <span class="label">Status Code:</span>
                <span class="value">${error.statusCode} ${error.statusText}</span>
              </div>
              <div class="field">
                <span class="label">Method:</span>
                <span class="value">${error.method}</span>
              </div>
              <div class="field">
                <span class="label">URL:</span>
                <span class="value">${error.url}</span>
              </div>
              ${error.service ? `
              <div class="field">
                <span class="label">Service:</span>
                <span class="value">${error.service}</span>
              </div>
              ` : ''}
              ${error.requestId ? `
              <div class="field">
                <span class="label">Request ID:</span>
                <span class="value">${error.requestId}</span>
              </div>
              ` : ''}
              ${retryAttempts !== undefined && totalRetries !== undefined ? `
              <div class="field">
                <span class="label">Retry Status:</span>
                <span class="value">Attempt ${retryAttempts} of ${totalRetries}</span>
              </div>
              ` : ''}
              ${suggestedAction ? `
              <div class="field">
                <span class="label">Suggested Action:</span>
                <span class="value">${suggestedAction}</span>
              </div>
              ` : ''}
              ${error.responseBody ? `
              <div class="field">
                <span class="label">Response Body:</span>
                <div class="code">${JSON.stringify(error.responseBody, null, 2).substring(0, 1000)}</div>
              </div>
              ` : ''}
              <div class="footer">
                <p>Timestamp: ${error.timestamp.toISOString()}</p>
                <p>This is an automated alert from API Error Triage and Monitoring</p>
              </div>
            </div>
          </div>
        </body>
      </html>
    `;

    const text = `
API Error Alert

Error Type: ${category}
Status Code: ${error.statusCode} ${error.statusText}
Method: ${error.method}
URL: ${error.url}
${error.service ? `Service: ${error.service}\n` : ''}
${error.requestId ? `Request ID: ${error.requestId}\n` : ''}
${retryAttempts !== undefined && totalRetries !== undefined ? `Retry Status: Attempt ${retryAttempts} of ${totalRetries}\n` : ''}
${suggestedAction ? `Suggested Action: ${suggestedAction}\n` : ''}
${error.responseBody ? `Response Body: ${JSON.stringify(error.responseBody)}\n` : ''}
Timestamp: ${error.timestamp.toISOString()}
    `.trim();

    return { subject, html, text };
  }

  /**
   * Gets emoji for severity
   */
  private getSeverityEmoji(severity: string): string {
    switch (severity) {
      case 'critical': return '🔴';
      case 'high': return '🟠';
      case 'medium': return '🟡';
      case 'low': return '🟢';
      default: return '⚠️';
    }
  }

  /**
   * Gets color for severity
   */
  private getSeverityColor(severity: string): string {
    switch (severity) {
      case 'critical': return '#dc3545';
      case 'high': return '#ff6b6b';
      case 'medium': return '#ffa500';
      case 'low': return '#51cf66';
      default: return '#868e96';
    }
  }
}

