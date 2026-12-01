const express = require('express');
const router = express.Router();
const { apiClientAuth } = require('../middlewares/apiClientAuth.middleware');
const ext = require('../controllers/externalWhatsapp.controller');

/**
 * External API v1 - authenticated ONLY with API Key + HMAC signature (no user login, no Meta token).
 * See Server/docs/EXTERNAL_API.md
 */
router.use(apiClientAuth);

router.get('/whatsapp/numbers', ext.listNumbers);
router.get('/whatsapp/:configId/media/:mediaId', ext.mediaInfo);
router.get('/whatsapp/:configId/media/:mediaId/download', ext.mediaDownload);
router.get('/whatsapp/:configId/graph/*path', ext.graphProxy);
router.post('/whatsapp/:configId/graph/*path', ext.graphProxy);

// Anything else under /api/v1 (after successful auth)
router.use((req, res) => res.status(404).json({ success: false, error: { code: 'not_found', message: 'Endpoint not found.' } }));

module.exports = router;
