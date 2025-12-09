import { pool } from '../db/connection';
import { LeadData, EnrichedLeadData, ClickData } from '../types';
import { ClickService } from './clickService';

export class LeadService {
  private clickService: ClickService;

  constructor() {
    this.clickService = new ClickService();
  }

  /**
   * Creates a new lead record from webhook data
   */
  async createLead(data: Omit<LeadData, 'id' | 'created_at' | 'matched' | 'matched_click_id'>): Promise<LeadData> {
    const query = `
      INSERT INTO leads (
        click_id, form_provider, email, phone,
        first_name, last_name, company, form_data, raw_webhook_data
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `;
    
    const values = [
      data.click_id || null,
      data.form_provider,
      data.email || null,
      data.phone || null,
      data.first_name || null,
      data.last_name || null,
      data.company || null,
      data.form_data ? JSON.stringify(data.form_data) : null,
      data.raw_webhook_data ? JSON.stringify(data.raw_webhook_data) : null,
    ];
    
    const result = await pool.query(query, values);
    return result.rows[0] as LeadData;
  }

  /**
   * Attempts to match a lead to a click using various strategies
   */
  async matchLeadToClick(leadId: string, leadData: LeadData): Promise<ClickData | null> {
    // Strategy 1: Match by explicit click_id if provided
    if (leadData.click_id) {
      const click = await this.clickService.getClickByClickId(leadData.click_id);
      if (click && !click.matched) {
        await this.markAsMatched(leadId, leadData.click_id, click);
        return click;
      }
    }

    // Strategy 2: Match by email (if click was stored with email in cookie/localStorage)
    // This would require additional implementation - for now, we'll focus on click_id matching
    
    // Strategy 3: Match by phone number (similar to email)
    
    // For now, return null if no match found
    // In production, you might want to implement fuzzy matching or session-based tracking
    return null;
  }

  /**
   * Marks both lead and click as matched
   */
  private async markAsMatched(leadId: string, clickId: string, click: ClickData): Promise<void> {
    // Mark click as matched
    await this.clickService.markClickAsMatched(clickId, leadId);
    
    // Mark lead as matched
    const query = `
      UPDATE leads
      SET matched = TRUE, matched_click_id = $1
      WHERE id = $2
    `;
    await pool.query(query, [clickId, leadId]);
  }

  /**
   * Directly match a lead to a click by ID (used by rules engine)
   */
  async matchLeadToClickDirect(leadId: string, clickId: string): Promise<void> {
    const click = await this.clickService.getClickByClickId(clickId);
    if (click) {
      await this.markAsMatched(leadId, clickId, click);
    }
  }

  /**
   * Gets enriched lead data with attribution information
   */
  async getEnrichedLead(leadId: string): Promise<EnrichedLeadData | null> {
    const query = 'SELECT * FROM leads WHERE id = $1';
    const result = await pool.query(query, [leadId]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    const lead = result.rows[0] as LeadData;
    let enrichedLead: EnrichedLeadData = {
      ...lead,
      form_data: typeof lead.form_data === 'string' ? JSON.parse(lead.form_data) : lead.form_data,
      raw_webhook_data: typeof lead.raw_webhook_data === 'string' ? JSON.parse(lead.raw_webhook_data) : lead.raw_webhook_data,
    };
    
    // If lead is matched, fetch click data
    if (lead.matched && lead.matched_click_id) {
      const click = await this.clickService.getClickByClickId(lead.matched_click_id);
      if (click) {
        enrichedLead.click_data = click;
        enrichedLead.attribution = {
          source: click.utm_source,
          medium: click.utm_medium,
          campaign: click.utm_campaign,
          term: click.utm_term,
          content: click.utm_content,
          referrer: click.referrer,
          click_timestamp: click.created_at,
        };
      }
    }
    
    return enrichedLead;
  }
}

