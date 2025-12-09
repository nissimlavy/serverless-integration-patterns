export interface ClickData {
  id?: string;
  click_id: string;
  redirect_id: string;
  landing_page_url: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  referrer?: string;
  user_agent?: string;
  ip_address?: string;
  matched?: boolean;
  matched_lead_id?: string;
  created_at?: Date;
}

export interface LeadData {
  id?: string;
  click_id?: string;
  form_provider: string;
  email?: string;
  phone?: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  form_data?: Record<string, any>;
  raw_webhook_data?: Record<string, any>;
  matched?: boolean;
  matched_click_id?: string;
  created_at?: Date;
}

export interface EnrichedLeadData extends LeadData {
  click_data?: ClickData;
  attribution?: {
    source?: string;
    medium?: string;
    campaign?: string;
    term?: string;
    content?: string;
    referrer?: string;
    click_timestamp?: Date;
  };
}

export interface WebhookPayload {
  [key: string]: any;
}

