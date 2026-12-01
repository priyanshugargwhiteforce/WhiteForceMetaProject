const express = require('express');
const router = express.Router();
const whatsappController = require('../../controllers/whatsapp/whatsapp.controller');
const whatsappChannelsController = require('../../controllers/whatsapp/whatsapp-channels.controller');
const whatsappTemplatesController = require('../../controllers/whatsapp/whatsapp-templates.controller');
const whatsappContactsController = require('../../controllers/whatsapp/whatsapp-contacts.controller');
const whatsappCampaignsController = require('../../controllers/whatsapp/whatsapp-campaigns.controller');
const whatsappCallsController = require('../../controllers/whatsapp/whatsapp-calls.controller');
const { protect, authorize, authorizeWhatsapp } = require('../../middlewares/auth.middleware');

// Public Webhook endpoints (No protect middleware) - Handled by Webhook Dispatcher
// OLD webhook (previous Meta account) - disabled, replaced by Webhook v2 below.
// const whatsappWebhookController = require('../../controllers/whatsapp/whatsapp-webhook.controller');
// router.get('/webhook', whatsappWebhookController.verifyWebhook);
// router.post('/webhook', whatsappWebhookController.receiveWebhook);

// Webhook v2 (new Meta account): Callback URL = https://<your-domain>/api/whatsapp/webhook-v2
const whatsappWebhookV2Controller = require('../../controllers/whatsapp/whatsapp-webhook-v2.controller');
router.get('/webhook-v2', whatsappWebhookV2Controller.verifyWebhookV2);
router.post('/webhook-v2', whatsappWebhookV2Controller.receiveWebhookV2);

// --- External In-House App Tracking APIs (x-internal-api-key) ---
const whatsappExternalController = require('../../controllers/whatsapp/whatsapp-external.controller');

// The key comes only from INTERNAL_API_KEY in .env (no hardcoded fallback: the repo is public).
// Repeated wrong keys from one IP are blocked for 10 minutes (brute-force protection).
const crypto = require('crypto');
const { getClientIp } = require('../../middlewares/apiClientAuth.middleware');
const EXTERNAL_KEY_FAIL_LIMIT = 20;
const EXTERNAL_KEY_FAIL_WINDOW_MS = 10 * 60 * 1000;
const externalKeyFailures = new Map(); // ip -> { windowStart, count }
setInterval(() => {
    const now = Date.now();
    for (const [ip, v] of externalKeyFailures) if (now - v.windowStart > EXTERNAL_KEY_FAIL_WINDOW_MS) externalKeyFailures.delete(ip);
}, 60000).unref();

const keyMatches = (provided, expected) => {
    if (typeof provided !== 'string' || !provided || !expected) return false;
    const a = crypto.createHash('sha256').update(provided).digest();
    const b = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(a, b);
};

const validateExternalApiKey = (req, res, next) => {
    const expectedKey = (process.env.INTERNAL_API_KEY || '').trim();
    if (!expectedKey) {
        console.error('[External API] INTERNAL_API_KEY is not set in .env - legacy external endpoints are disabled.');
        return res.status(503).json({ success: false, message: 'External API is not configured.' });
    }

    const ip = getClientIp(req);
    const now = Date.now();
    const failures = externalKeyFailures.get(ip);
    if (failures && failures.count >= EXTERNAL_KEY_FAIL_LIMIT && now - failures.windowStart <= EXTERNAL_KEY_FAIL_WINDOW_MS) {
        return res.status(429).json({ success: false, message: 'Too many failed attempts. Try again later.' });
    }

    if (!keyMatches(req.headers['x-internal-api-key'], expectedKey)) {
        if (!failures || now - failures.windowStart > EXTERNAL_KEY_FAIL_WINDOW_MS) externalKeyFailures.set(ip, { windowStart: now, count: 1 });
        else failures.count += 1;
        return res.status(401).json({ success: false, message: 'Unauthorized: Invalid API Key.' });
    }
    externalKeyFailures.delete(ip);

    const sourceApp = req.body?.source_app || req.query?.source_app;
    if (!sourceApp) {
        return res.status(400).json({ success: false, message: 'Invalid or missing source_app.' });
    }
    
    next();
};

router.post('/track-external-message', validateExternalApiKey, whatsappExternalController.trackExternalMessage);
router.get('/external/messages', validateExternalApiKey, whatsappExternalController.getExternalMessages);
router.get('/external/conversation/:phone', validateExternalApiKey, whatsappExternalController.getExternalConversation);

// --- External In-House Payment Reminder APIs (x-internal-api-key) ---
const whatsappPaymentReminderController = require('../../controllers/whatsapp/whatsapp-payment-reminder.controller');
router.post('/send-payment-reminder', validateExternalApiKey, whatsappPaymentReminderController.sendPaymentReminder);
router.post('/send-overdue-payment-reminder', validateExternalApiKey, whatsappPaymentReminderController.sendOverduePaymentReminder);


// Apply protection & authorization to all subsequent routes

router.use(protect);
router.use(authorizeWhatsapp);

// WhatsApp configurations management routes
// Read: anyone with WhatsApp access (dropdowns). Changes: Admin only (Settings > WhatsApp).
router.get('/configs', whatsappController.getWhatsAppConfigs);
router.post('/configs', authorize('admin'), whatsappController.createWhatsAppConfig);
router.put('/configs/:id', authorize('admin'), whatsappController.updateWhatsAppConfig);
router.patch('/configs/:id/status', authorize('admin'), whatsappController.setWhatsAppConfigStatus);
router.post('/configs/:id/test', authorize('admin'), whatsappController.testWhatsAppConfig);
router.delete('/configs/:id', authorize('admin'), whatsappController.deleteWhatsAppConfig);

// Protected WhatsApp Account and Sender endpoints
router.get('/details', whatsappController.getWhatsAppDetails);
router.get('/templates', whatsappController.getTemplates);
router.get('/templates/:id/variables', whatsappTemplatesController.getTemplateVariables);
router.get('/templates/:templateId/mappings', whatsappTemplatesController.getTemplateMappings);
router.post('/templates/:templateId/mappings', whatsappTemplatesController.saveTemplateMappings);
router.delete('/templates/:templateId/mappings/:mappingId', whatsappTemplatesController.deleteTemplateMapping);
router.post('/templates/:templateId/mappings/:mappingId/use', whatsappTemplatesController.useTemplateMapping);
router.post('/send-template', whatsappController.sendTemplateMessage);

// Protected Template Builder, Deletion & Analytics endpoints
router.post('/templates', whatsappTemplatesController.createTemplate);
router.delete('/templates/:name', whatsappTemplatesController.deleteTemplate);
router.get('/analytics', whatsappTemplatesController.getAnalytics);

// Manual WhatsApp Channel Membership Tracking Routes
router.get('/channels', whatsappChannelsController.getChannels);
router.post('/channels', whatsappChannelsController.createChannel);
router.delete('/channels/:id', whatsappChannelsController.deleteChannel);
router.get('/channels/:id/history', whatsappChannelsController.getChannelHistory);
router.post('/channels/:id/updates', whatsappChannelsController.addOrUpdateDailyCount);
router.delete('/channels/updates/:updateId', whatsappChannelsController.deleteDailyCount);

// Contact Management & Lists CRUD Routes
router.get('/contacts', whatsappContactsController.getContacts);
router.get('/contacts/attribute-keys', whatsappContactsController.getAttributeKeys);


// Chat / Message Window Routes
router.get('/chats/events', whatsappContactsController.getChatEvents);
router.get('/chats', whatsappContactsController.getChatThreads);
router.get('/chats/:contactId/messages', whatsappContactsController.getChatMessages);
router.post('/chats/:contactId/send', whatsappContactsController.sendFreeTextChat);
router.get('/media/:mediaId/stream', whatsappController.streamWhatsAppMedia);

// WhatsApp Call Logs Routes
router.get('/calls', whatsappCallsController.getCallLogs);
router.get('/calls/:id', whatsappCallsController.getCallDetails);
router.delete('/calls/:id', whatsappCallsController.deleteCallLog);

// Sprint 9: Contact Intelligence Routes — MUST be before /:id param routes
router.get('/contacts/segments', whatsappContactsController.getEngagementSegments);

router.post('/contacts/import', whatsappContactsController.importContacts);
router.get('/lists', whatsappContactsController.getLists);
router.post('/lists', whatsappContactsController.createList);
router.delete('/lists/:id', whatsappContactsController.deleteList);

// Sprint 9: Contact-level intelligence endpoints (parameterised, after static routes)
router.get('/contacts/:id/profile', whatsappContactsController.getContactProfile);
router.get('/contacts/:id/activity', whatsappContactsController.getContactActivity);
router.patch('/contacts/:id/opt-in', whatsappContactsController.toggleOptIn);
router.patch('/contacts/:id/archive', whatsappContactsController.archiveContact);
router.patch('/contacts/:id/restore', whatsappContactsController.restoreContact);


// Campaign Management Routes
router.get('/campaigns', whatsappCampaignsController.getCampaigns);
router.get('/campaigns/schedules', whatsappCampaignsController.getSchedules);
router.post('/campaigns', whatsappCampaignsController.createCampaign);
router.get('/campaigns/:id', whatsappCampaignsController.getCampaignById);
router.post('/campaigns/:id/clone', whatsappCampaignsController.cloneCampaign);
router.post('/campaigns/:id/pause', whatsappCampaignsController.pauseCampaign);
router.post('/campaigns/:id/resume', whatsappCampaignsController.resumeCampaign);

// Bull Board & Queue Health Monitoring routes (Sprint 5)
const { createBullBoard } = require('@bull-board/api');
const { BullMQAdapter } = require('@bull-board/api/bullMQAdapter');
const { ExpressAdapter } = require('@bull-board/express');
const { whatsappQueue } = require('../../services/whatsapp-queue.service');
const redisConnection = require('../../config/redis');

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/api/whatsapp/admin/queues');

createBullBoard({
    queues: [new BullMQAdapter(whatsappQueue)],
    serverAdapter: serverAdapter
});

// Secured Bull Board router mount
router.use('/admin/queues', (req, res, next) => {
    if (req.user?.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    next();
}, serverAdapter.getRouter());

// Secured Queue Health metrics endpoint
router.get('/admin/queue-health', async (req, res) => {
    try {
        if (req.user?.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Forbidden' });
        }
        const counts = await whatsappQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed');
        res.json({
            success: true,
            counts,
            redisConnected: redisConnection.status
        });
    } catch (error) {
        console.error('Queue Health Endpoint Error:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
});

// --- Sprint 8: Analytics Dashboard & Reporting Routes ---
const whatsappAnalyticsController = require('../../controllers/whatsapp/whatsapp-analytics.controller');

router.get('/analytics/executive', whatsappAnalyticsController.getExecutiveDashboard);
router.get('/analytics/campaigns', whatsappAnalyticsController.getCampaignsPerformance);
router.get('/analytics/templates', whatsappAnalyticsController.getTemplatesPerformance);
router.get('/analytics/schedules', whatsappAnalyticsController.getSchedulesPerformance);
router.get('/analytics/trends', whatsappAnalyticsController.getTrendsData);
router.get('/analytics/compare', whatsappAnalyticsController.getCampaignsComparison);
router.get('/analytics/export/campaigns', whatsappAnalyticsController.exportCampaigns);
router.get('/analytics/export/templates', whatsappAnalyticsController.exportTemplates);
router.get('/analytics/live', whatsappAnalyticsController.getLiveWabaAnalytics);
router.get('/analytics/pricing', whatsappAnalyticsController.getWabaPricingAnalytics);
router.post('/analytics/pricing/sync', whatsappAnalyticsController.syncWabaPricingAnalytics);

// --- Manual Billing & Payments History Routes ---
router.get('/analytics/payments', whatsappAnalyticsController.getWabaPayments);
router.post('/analytics/payments', whatsappAnalyticsController.addWabaPayment);
router.delete('/analytics/payments/:id', whatsappAnalyticsController.deleteWabaPayment);

// --- Dashboard UI External Tracker routes (Requires JWT Auth protect) ---
router.get('/dashboard/external-messages', whatsappExternalController.getDashboardExternalMessages);
router.get('/dashboard/external-conversation/:phone', whatsappExternalController.getDashboardExternalConversation);
router.get('/dashboard/external-apps', whatsappExternalController.getDashboardExternalApps);
router.get('/dashboard/external-templates', whatsappExternalController.getDashboardExternalTemplates);
router.get('/dashboard/external-users', whatsappExternalController.getDashboardExternalUsers);

// --- Weekly Business Report Routes ---
const { sendWeeklyBusinessReport, getWeeklyReportMetrics } = require('../../services/weeklyBusinessReport.service');

router.get('/weekly-report/preview', async (req, res) => {
    try {
        const metrics = await getWeeklyReportMetrics();
        res.json({ success: true, metrics });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/weekly-report/trigger', async (req, res) => {
    try {
        const { phone } = req.body;
        const result = await sendWeeklyBusinessReport(phone);
        res.json({ success: true, message: 'Weekly business report triggered successfully', data: result });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;


