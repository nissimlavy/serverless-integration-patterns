import { Router, Request, Response } from 'express';
import { ClickService } from '../services/clickService';

const router = Router();
const clickService = new ClickService();

/**
 * GET /r/:id
 * Redirect endpoint that logs UTM parameters and generates click_id
 */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const redirectId = req.params.id;
    const landingPageUrl = req.query.url as string || process.env.DEFAULT_LANDING_PAGE || 'https://example.com';
    
    // Extract UTM parameters
    const utmSource = req.query.utm_source as string;
    const utmMedium = req.query.utm_medium as string;
    const utmCampaign = req.query.utm_campaign as string;
    const utmTerm = req.query.utm_term as string;
    const utmContent = req.query.utm_content as string;
    
    // Extract other tracking data
    const referrer = req.get('referer') || req.get('referrer') || undefined;
    const userAgent = req.get('user-agent') || undefined;
    const ipAddress = req.ip || req.connection.remoteAddress || undefined;
    
    // Create click record
    const click = await clickService.createClick({
      redirect_id: redirectId,
      landing_page_url: landingPageUrl,
      utm_source: utmSource,
      utm_medium: utmMedium,
      utm_campaign: utmCampaign,
      utm_term: utmTerm,
      utm_content: utmContent,
      referrer,
      user_agent: userAgent,
      ip_address: ipAddress,
    });
    
    // Store click_id in cookie for later matching
    res.cookie('click_id', click.click_id, {
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      httpOnly: false, // Allow JavaScript access for form providers
      sameSite: 'lax',
    });
    
    // Redirect to landing page with click_id as query parameter
    const redirectUrl = new URL(landingPageUrl);
    redirectUrl.searchParams.set('click_id', click.click_id);
    
    res.redirect(302, redirectUrl.toString());
  } catch (error) {
    console.error('Redirect error:', error);
    // Still redirect even if logging fails
    const landingPageUrl = req.query.url as string || process.env.DEFAULT_LANDING_PAGE || 'https://example.com';
    res.redirect(302, landingPageUrl);
  }
});

export default router;

