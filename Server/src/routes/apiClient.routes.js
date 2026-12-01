const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/apiClient.controller');

// Mounted at /api/api-clients behind protect + authorize('admin') (see app.js)
router.get('/', ctrl.listClients);
router.post('/', ctrl.createClient);
router.get('/whatsapp-numbers', ctrl.listWhatsAppNumbers);
router.put('/:id', ctrl.updateClient);
router.post('/:id/rotate', ctrl.rotateSecret);
router.post('/:id/revoke', ctrl.revokeClient);
router.get('/:id/logs', ctrl.getLogs);

module.exports = router;
