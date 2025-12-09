import { Router, Request, Response } from 'express';
import { MatchingService } from '../services/matchingService';
import { WebhookPayload } from '../types';

const router = Router();
const matchingService = new MatchingService();

/**
 * POST /webhooks/form-provider
 * Webhook endpoint that receives form submissions and matches them to clicks
 */
router.post('/form-provider', async (req: Request, res: Response) => {
  try {
    const webhookData: WebhookPayload = req.body;
    
    // Extract form provider name (could be from header, query param, or body)
    const formProvider = req.headers['x-form-provider'] as string || 
                        req.query.provider as string || 
                        webhookData.provider as string || 
                        'unknown';
    
    // Extract click_id from various possible locations
    let clickId: string | undefined;
    
    // Try to get click_id from:
    // 1. Webhook payload
    if (webhookData.click_id) {
      clickId = webhookData.click_id;
    } else if (webhookData.data?.click_id) {
      clickId = webhookData.data.click_id;
    } else if (webhookData.form?.click_id) {
      clickId = webhookData.form.click_id;
    }
    
    // 2. Cookie (if webhook includes cookies)
    if (!clickId && req.cookies?.click_id) {
      clickId = req.cookies.click_id;
    }
    
    // 3. Query parameter (some providers pass it this way)
    if (!clickId && req.query.click_id) {
      clickId = req.query.click_id as string;
    }
    
    // Extract lead information from webhook
    // This is flexible to handle different form provider formats
    const email = webhookData.email || 
                  webhookData.data?.email || 
                  webhookData.form?.email ||
                  webhookData.contact?.email;
    
    const phone = webhookData.phone || 
                  webhookData.data?.phone || 
                  webhookData.form?.phone ||
                  webhookData.contact?.phone;
    
    const firstName = webhookData.first_name || 
                      webhookData.firstName ||
                      webhookData.data?.first_name ||
                      webhookData.data?.firstName ||
                      webhookData.form?.first_name ||
                      webhookData.form?.firstName ||
                      webhookData.contact?.first_name ||
                      webhookData.contact?.firstName;
    
    const lastName = webhookData.last_name || 
                     webhookData.lastName ||
                     webhookData.data?.last_name ||
                     webhookData.data?.lastName ||
                     webhookData.form?.last_name ||
                     webhookData.form?.lastName ||
                     webhookData.contact?.last_name ||
                     webhookData.contact?.lastName;
    
    const company = webhookData.company || 
                    webhookData.data?.company || 
                    webhookData.form?.company ||
                    webhookData.contact?.company;
    
    // Process and match the lead
    const enrichedLead = await matchingService.processAndMatchLead({
      click_id: clickId,
      form_provider: formProvider,
      email,
      phone,
      first_name: firstName,
      last_name: lastName,
      company,
      form_data: webhookData.form || webhookData.data || {},
      raw_webhook_data: webhookData,
    });
    
    // Return enriched lead data
    res.status(200).json({
      success: true,
      lead: enrichedLead,
      matched: enrichedLead.matched,
      attribution: enrichedLead.attribution,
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

export default router;

