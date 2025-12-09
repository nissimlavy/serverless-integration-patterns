import { pool } from './connection';

const schema = `
-- Clicks table: Stores click events with UTM parameters
CREATE TABLE IF NOT EXISTS clicks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    click_id VARCHAR(255) UNIQUE NOT NULL,
    redirect_id VARCHAR(255) NOT NULL,
    landing_page_url TEXT NOT NULL,
    utm_source VARCHAR(255),
    utm_medium VARCHAR(255),
    utm_campaign VARCHAR(255),
    utm_term VARCHAR(255),
    utm_content VARCHAR(255),
    referrer TEXT,
    user_agent TEXT,
    ip_address INET,
    matched BOOLEAN DEFAULT FALSE,
    matched_lead_id UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Leads table: Stores form submissions from webhooks
CREATE TABLE IF NOT EXISTS leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    click_id VARCHAR(255),
    form_provider VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(255),
    first_name VARCHAR(255),
    last_name VARCHAR(255),
    company VARCHAR(255),
    form_data JSONB,
    raw_webhook_data JSONB,
    matched BOOLEAN DEFAULT FALSE,
    matched_click_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_clicks_click_id ON clicks(click_id);
CREATE INDEX IF NOT EXISTS idx_clicks_redirect_id ON clicks(redirect_id);
CREATE INDEX IF NOT EXISTS idx_clicks_matched ON clicks(matched);
CREATE INDEX IF NOT EXISTS idx_leads_click_id ON leads(click_id);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(phone);
CREATE INDEX IF NOT EXISTS idx_leads_matched ON leads(matched);
`;

export async function runMigrations(): Promise<void> {
  try {
    await pool.query(schema);
    console.log('Database migrations completed successfully');
  } catch (error) {
    console.error('Migration error:', error);
    throw error;
  }
}

