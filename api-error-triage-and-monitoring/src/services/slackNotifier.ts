import axios from 'axios';
import { DiagnosticInfo } from '../types';
import { ErrorDetector } from './errorDetector';
import * as dotenv from 'dotenv';

dotenv.config();

export class SlackNotifier {
  private webhookUrl: string | null;
  private channel: string;
  private enabled: boolean;
  private errorDetector: ErrorDetector;

  constructor() {
    this.webhookUrl = process.env.SLACK_WEBHOOK_URL || null;
    this.channel = process.env.SLACK_CHANNEL || '#alerts';
    this.enabled = process.env.SLACK_ENABLED === 'true' && !!this.webhookUrl;
    this.errorDetector = new ErrorDetector();
  }

  /**
   * Sends alert to Slack
   */
  async sendAlert(diagnostic: DiagnosticInfo): Promise<void> {
    if (!this.enabled) {
      console.log('Slack notifications disabled');
      return;
    }

    if (!this.webhookUrl) {
      console.warn('Slack webhook URL not configured');
      return;
    }

    try {
      const payload = this.buildSlackPayload(diagnostic);
      await axios.post(this.webhookUrl, payload);
    } catch (error) {
      console.error('Failed to send Slack notification:', error);
    }
  }

  /**
   * Builds Slack message payload
   */
  private buildSlackPayload(diagnostic: DiagnosticInfo): any {
    const { error, context, retryAttempts, totalRetries, suggestedAction } = diagnostic;
    const severity = this.errorDetector.getSeverity(error);
    const category = this.errorDetector.categorizeError(error);
    const severityEmoji = this.getSeverityEmoji(severity);

    const color = this.getSeverityColor(severity);
    const title = `${severityEmoji} API Error: ${category}`;

    const fields = [
      {
        title: 'Status Code',
        value: `${error.statusCode} ${error.statusText}`,
        short: true,
      },
      {
        title: 'Method',
        value: error.method,
        short: true,
      },
      {
        title: 'URL',
        value: error.url,
        short: false,
      },
    ];

    if (error.service) {
      fields.push({
        title: 'Service',
        value: error.service,
        short: true,
      });
    }

    if (error.requestId) {
      fields.push({
        title: 'Request ID',
        value: error.requestId,
        short: true,
      });
    }

    if (retryAttempts !== undefined && totalRetries !== undefined) {
      fields.push({
        title: 'Retry Status',
        value: `Attempt ${retryAttempts} of ${totalRetries}`,
        short: true,
      });
    }

    if (suggestedAction) {
      fields.push({
        title: 'Suggested Action',
        value: suggestedAction,
        short: false,
      });
    }

    const blocks: Array<Record<string, any>> = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: title,
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: fields.map(field => ({
          type: 'mrkdwn',
          text: `*${field.title}*\n${field.value}`,
        })),
      },
    ];

    if (error.responseBody) {
      const responsePreview = JSON.stringify(error.responseBody).substring(0, 500);
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Response Body:*\n\`\`\`${responsePreview}${responsePreview.length >= 500 ? '...' : ''}\`\`\``,
        },
      });
    }

    blocks.push({
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `Timestamp: ${error.timestamp.toISOString()}`,
        },
      ],
    });

    return {
      channel: this.channel,
      username: 'API Error Monitor',
      icon_emoji: ':warning:',
      attachments: [
        {
          color,
          blocks,
        },
      ],
    };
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
      case 'critical': return 'danger';
      case 'high': return '#ff6b6b';
      case 'medium': return '#ffa500';
      case 'low': return '#51cf66';
      default: return '#868e96';
    }
  }
}

