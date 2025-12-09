import { safeRequest } from './safeRequest.js';
import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

/**
 * Fetch Leads Module
 * 
 * Handles fetching leads from an external API with:
 * - Automatic pagination
 * - Rate limit handling via safeRequest
 * - Mock API support for development/testing
 */

// Get current directory for loading sample data
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Configuration for the leads API
 */
const API_CONFIG = {
  baseUrl: process.env.LEADS_API_URL || 'https://api.example.com',
  apiKey: process.env.LEADS_API_KEY || 'mock-api-key',
  pageSize: 100,
  useMockData: process.env.USE_MOCK_DATA !== 'false', // Default to mock
};

/**
 * Fetches all leads from the external API with pagination
 * 
 * @param {FetchOptions} [options] - Fetch options
 * @returns {Promise<FetchResult>} All leads and metadata
 */
export async function fetchAllLeads(options = {}) {
  const config = { ...API_CONFIG, ...options };
  const allLeads = [];
  const metrics = {
    pagesProcessed: 0,
    totalRecords: 0,
    startTime: Date.now(),
    errors: [],
  };

  let currentPage = 1;
  let hasMorePages = true;

  console.log(`[FetchLeads] Starting lead fetch from ${config.useMockData ? 'MOCK DATA' : config.baseUrl}`);

  while (hasMorePages) {
    try {
      console.log(`[FetchLeads] Fetching page ${currentPage}...`);
      
      const pageResult = await fetchPage(currentPage, config);
      
      allLeads.push(...pageResult.leads);
      metrics.pagesProcessed++;
      metrics.totalRecords += pageResult.leads.length;

      console.log(`[FetchLeads] Page ${currentPage}: ${pageResult.leads.length} leads (total: ${metrics.totalRecords})`);

      // Check for more pages
      hasMorePages = pageResult.hasNextPage;
      currentPage++;

      // Optional: Add delay between pages to be respectful to API
      if (hasMorePages && config.pageDelayMs) {
        await sleep(config.pageDelayMs);
      }

    } catch (error) {
      console.error(`[FetchLeads] Error fetching page ${currentPage}:`, error.message);
      metrics.errors.push({
        page: currentPage,
        error: error.message,
        timestamp: new Date().toISOString(),
      });

      // Decide whether to continue or abort
      if (options.continueOnError !== false) {
        console.log(`[FetchLeads] Continuing to next page despite error...`);
        currentPage++;
        hasMorePages = currentPage <= (options.maxPages || 100);
      } else {
        throw error;
      }
    }
  }

  metrics.endTime = Date.now();
  metrics.durationMs = metrics.endTime - metrics.startTime;

  console.log(`[FetchLeads] Completed: ${metrics.totalRecords} leads from ${metrics.pagesProcessed} pages in ${metrics.durationMs}ms`);

  return {
    leads: allLeads,
    metrics,
  };
}

/**
 * Fetches a single page of leads
 * 
 * @param {number} page - Page number to fetch
 * @param {Object} config - API configuration
 * @returns {Promise<PageResult>} Page result with leads and pagination info
 */
async function fetchPage(page, config) {
  // Use mock data in development/testing
  if (config.useMockData) {
    return fetchMockPage(page);
  }

  // Real API call with retry logic
  const response = await safeRequest({
    method: 'GET',
    url: `${config.baseUrl}/api/leads`,
    params: {
      page,
      pageSize: config.pageSize,
    },
    headers: {
      'Authorization': `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
  });

  return {
    leads: response.data.leads || response.data.data || [],
    hasNextPage: response.data.hasNextPage ?? (response.data.leads?.length === config.pageSize),
    totalPages: response.data.totalPages,
    currentPage: page,
  };
}

/**
 * Fetches mock data from sample files
 * 
 * @param {number} page - Page number
 * @returns {Promise<PageResult>} Mock page result
 */
async function fetchMockPage(page) {
  try {
    const filePath = join(__dirname, '..', 'sampleData', `leadsPage${page}.json`);
    const data = await readFile(filePath, 'utf-8');
    const pageData = JSON.parse(data);

    // Simulate API delay
    await sleep(100 + Math.random() * 200);

    return {
      leads: pageData.leads || pageData,
      hasNextPage: pageData.hasNextPage ?? false,
      totalPages: pageData.totalPages ?? page,
      currentPage: page,
    };
  } catch (error) {
    // No more pages
    if (error.code === 'ENOENT') {
      return {
        leads: [],
        hasNextPage: false,
        totalPages: page - 1,
        currentPage: page,
      };
    }
    throw error;
  }
}

/**
 * Fetches leads with a date range filter
 * 
 * @param {Date} startDate - Start of date range
 * @param {Date} endDate - End of date range
 * @param {FetchOptions} [options] - Fetch options
 * @returns {Promise<FetchResult>} Filtered leads
 */
export async function fetchLeadsByDateRange(startDate, endDate, options = {}) {
  const result = await fetchAllLeads(options);
  
  const filteredLeads = result.leads.filter(lead => {
    const createdAt = new Date(lead.createdAt || lead.created_at);
    return createdAt >= startDate && createdAt <= endDate;
  });

  return {
    leads: filteredLeads,
    metrics: {
      ...result.metrics,
      filteredCount: filteredLeads.length,
      filterApplied: `${startDate.toISOString()} - ${endDate.toISOString()}`,
    },
  };
}

/**
 * Fetches a single lead by ID
 * 
 * @param {string} leadId - Lead ID
 * @param {Object} [config] - API configuration
 * @returns {Promise<Object>} Lead object
 */
export async function fetchLeadById(leadId, config = API_CONFIG) {
  if (config.useMockData) {
    // Search through all mock pages
    const allLeads = await fetchAllLeads({ useMockData: true });
    return allLeads.leads.find(lead => lead.id === leadId) || null;
  }

  const response = await safeRequest({
    method: 'GET',
    url: `${config.baseUrl}/api/leads/${leadId}`,
    headers: {
      'Authorization': `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
  });

  return response.data;
}

/**
 * Sleep utility
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * @typedef {Object} FetchOptions
 * @property {string} [baseUrl] - API base URL
 * @property {string} [apiKey] - API key
 * @property {number} [pageSize] - Number of records per page
 * @property {boolean} [useMockData] - Whether to use mock data
 * @property {number} [pageDelayMs] - Delay between pages in ms
 * @property {boolean} [continueOnError] - Continue fetching on error
 * @property {number} [maxPages] - Maximum pages to fetch
 */

/**
 * @typedef {Object} FetchResult
 * @property {Object[]} leads - Array of lead objects
 * @property {Object} metrics - Fetch metrics
 */

/**
 * @typedef {Object} PageResult
 * @property {Object[]} leads - Leads in this page
 * @property {boolean} hasNextPage - Whether more pages exist
 * @property {number} [totalPages] - Total page count
 * @property {number} currentPage - Current page number
 */

