import { pool } from '../db/connection';
import { ClickData } from '../types';
import { v4 as uuidv4 } from 'uuid';

export class ClickService {
  /**
   * Creates a new click record with UTM parameters
   */
  async createClick(data: Omit<ClickData, 'id' | 'click_id' | 'created_at' | 'matched'>): Promise<ClickData> {
    const clickId = uuidv4();
    
    const query = `
      INSERT INTO clicks (
        click_id, redirect_id, landing_page_url,
        utm_source, utm_medium, utm_campaign, utm_term, utm_content,
        referrer, user_agent, ip_address
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *
    `;
    
    const values = [
      clickId,
      data.redirect_id,
      data.landing_page_url,
      data.utm_source || null,
      data.utm_medium || null,
      data.utm_campaign || null,
      data.utm_term || null,
      data.utm_content || null,
      data.referrer || null,
      data.user_agent || null,
      data.ip_address || null,
    ];
    
    const result = await pool.query(query, values);
    return result.rows[0] as ClickData;
  }

  /**
   * Finds a click by click_id
   */
  async getClickByClickId(clickId: string): Promise<ClickData | null> {
    const query = 'SELECT * FROM clicks WHERE click_id = $1';
    const result = await pool.query(query, [clickId]);
    return result.rows[0] as ClickData || null;
  }

  /**
   * Marks a click as matched with a lead
   */
  async markClickAsMatched(clickId: string, leadId: string): Promise<void> {
    const query = `
      UPDATE clicks
      SET matched = TRUE, matched_lead_id = $1
      WHERE click_id = $2
    `;
    await pool.query(query, [leadId, clickId]);
  }
}

