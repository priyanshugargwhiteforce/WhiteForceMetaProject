const axios = require('axios');
const whatsappService = require('../../services/whatsapp.service');
const { pool } = require('../../config/db');
const campaignsService = require('../../services/whatsapp-campaigns.service');
const { encrypt, decrypt } = require('../../utils/crypto');

// WhatsApp Configs CRUD
const { checkWhatsAppToken } = require('../../utils/metaTokenCheck');
const ID_PATTERN = /^\d{5,30}$/;

// ?all=1 (admin only, used by Settings) also returns deactivated configs; everyone else gets active ones only.
exports.getWhatsAppConfigs = async (req, res) => {
    try {
        const includeInactive = req.query.all === '1' && req.user?.role === 'admin';
        const [rows] = await pool.query(
            `SELECT id, name, phone_number_id, waba_id, is_active, token_updated_at, created_at, updated_at FROM whatsapp_configs
             ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY created_at DESC`
        );
        res.json({ success: true, configs: rows.map((r) => ({ ...r, is_active: r.is_active === 1 })) });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const readConfigBody = (body = {}) => ({
    name: String(body.name || '').trim(),
    phoneId: String(body.phoneId || '').trim(),
    wabaId: String(body.wabaId || '').trim(),
    accessToken: String(body.accessToken || '').trim()
});

exports.createWhatsAppConfig = async (req, res) => {
    try {
        const { name, phoneId, wabaId, accessToken } = readConfigBody(req.body);
        if (!name || !phoneId || !wabaId || !accessToken) {
            return res.status(400).json({ success: false, message: 'Name, Phone Number ID, WABA ID, and Access Token are required.' });
        }
        if (!ID_PATTERN.test(phoneId) || !ID_PATTERN.test(wabaId)) {
            return res.status(400).json({ success: false, message: 'Phone Number ID and WABA ID must be numeric IDs from Meta.' });
        }
        const check = await checkWhatsAppToken(accessToken, phoneId, wabaId);
        if (!check.ok) return res.status(check.status).json({ success: false, message: check.message });

        const encryptedToken = encrypt(accessToken);
        const [result] = await pool.query(
            'INSERT INTO whatsapp_configs (name, phone_number_id, waba_id, access_token, is_active, token_updated_at) VALUES (?, ?, ?, ?, 1, NOW())',
            [name, phoneId, wabaId, encryptedToken]
        );
        res.status(201).json({ success: true, message: 'WhatsApp Account Config created.', configId: result.insertId });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.updateWhatsAppConfig = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, phoneId, wabaId, accessToken } = readConfigBody(req.body);
        if (!name || !phoneId || !wabaId) {
            return res.status(400).json({ success: false, message: 'Name, Phone Number ID and WABA ID are required.' });
        }
        if (!ID_PATTERN.test(phoneId) || !ID_PATTERN.test(wabaId)) {
            return res.status(400).json({ success: false, message: 'Phone Number ID and WABA ID must be numeric IDs from Meta.' });
        }
        const [[existing]] = await pool.query('SELECT phone_number_id, waba_id, access_token FROM whatsapp_configs WHERE id = ?', [id]);
        if (!existing) return res.status(404).json({ success: false, message: 'WhatsApp configuration not found.' });

        const idsChanged = String(existing.phone_number_id) !== phoneId || String(existing.waba_id) !== wabaId;
        if (accessToken || idsChanged) {
            // Verify with Meta before saving: a new token must work for this number/WABA (an expired/wrong token is never saved)
            const check = await checkWhatsAppToken(accessToken || decrypt(existing.access_token), phoneId, wabaId);
            if (!check.ok) return res.status(check.status).json({ success: false, message: check.message });
        }

        if (accessToken) {
            const encryptedToken = encrypt(accessToken);
            await pool.query('UPDATE whatsapp_configs SET name = ?, phone_number_id = ?, waba_id = ?, access_token = ?, token_updated_at = NOW() WHERE id = ?', [name, phoneId, wabaId, encryptedToken, id]);
        } else {
            // No new token supplied: keep the existing (encrypted) token as-is
            await pool.query('UPDATE whatsapp_configs SET name = ?, phone_number_id = ?, waba_id = ? WHERE id = ?', [name, phoneId, wabaId, id]);
        }
        res.json({ success: true, message: accessToken ? 'WhatsApp Account Config and token updated.' : 'WhatsApp Account Config updated.' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// PATCH /api/whatsapp/configs/:id/status  { is_active: true|false }
exports.setWhatsAppConfigStatus = async (req, res) => {
    try {
        const { id } = req.params;
        if (typeof req.body.is_active !== 'boolean') {
            return res.status(400).json({ success: false, message: 'is_active (true/false) is required.' });
        }
        const [result] = await pool.query('UPDATE whatsapp_configs SET is_active = ? WHERE id = ?', [req.body.is_active ? 1 : 0, id]);
        if (!result.affectedRows) return res.status(404).json({ success: false, message: 'WhatsApp configuration not found.' });
        res.json({ success: true, message: req.body.is_active ? 'WhatsApp configuration activated.' : 'WhatsApp configuration deactivated.' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/whatsapp/configs/:id/test  - checks whether the stored token still works (token is never returned)
exports.testWhatsAppConfig = async (req, res) => {
    try {
        const [[row]] = await pool.query('SELECT phone_number_id, waba_id, access_token FROM whatsapp_configs WHERE id = ?', [req.params.id]);
        if (!row) return res.status(404).json({ success: false, message: 'WhatsApp configuration not found.' });
        const check = await checkWhatsAppToken(decrypt(row.access_token), row.phone_number_id, row.waba_id);
        if (!check.ok) return res.json({ success: true, valid: false, expired: !!check.expired, message: check.message });
        res.json({ success: true, valid: true, message: `Token is working (${check.info.display_phone_number || row.phone_number_id}).` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.deleteWhatsAppConfig = async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query('DELETE FROM whatsapp_configs WHERE id = ?', [id]);
        await pool.query('DELETE FROM whatsapp_phone_details WHERE config_id = ?', [id]);
        res.json({ success: true, message: 'WhatsApp Account Config deleted.' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Get WhatsApp Phone and Account details
// @route   GET /api/whatsapp/details
// @access  Private
exports.getWhatsAppDetails = async (req, res) => {
    try {
        const forceSync = req.query.force === 'true';
        const configId = req.headers['x-whatsapp-config-id'] || req.query.configId;
        const details = await whatsappService.getWabaDetails(forceSync, configId);

        // Fetch WABA Details as a secondary spec to match previous response contract
        const configIdVal = configId ? parseInt(configId) : 0;
        let accessToken = process.env.META_ACCESS_TOKEN;
        let wabaId = process.env.WABA_ID;
        if (configIdVal > 0) {
            const [[config]] = await pool.query('SELECT waba_id, access_token FROM whatsapp_configs WHERE id = ? AND is_active = 1', [configIdVal]);
            if (config) {
                accessToken = decrypt(config.access_token);
                wabaId = config.waba_id;
            }
        }

        // Token goes in the Authorization header, never in the URL (URLs end up in logs/errors)
        const wabaResponse = await axios.get(`https://graph.facebook.com/v24.0/${wabaId}`, {
            params: { fields: 'id,name,currency,timezone_id,message_template_namespace,account_review_status,business_verification_status' },
            headers: { Authorization: `Bearer ${accessToken}` }
        });

        res.json({
            success: true,
            data: {
                phoneNumber: details,
                waba: wabaResponse.data
            }
        });
    } catch (error) {
        console.error("WhatsApp Controller Details Error:", error.message);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// @desc    Get all WhatsApp Templates list
// @route   GET /api/whatsapp/templates
// @access  Private
exports.getTemplates = async (req, res) => {
    try {
        const forceSync = req.query.force === 'true';
        const configId = req.headers['x-whatsapp-config-id'] || req.query.configId;
        const templates = await whatsappService.getTemplates(forceSync, configId);
        console.log("Templates:", templates);


        res.json({
            success: true,
            templates
        });
    } catch (error) {
        console.error("WhatsApp Controller Templates Error:", error.message);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// @desc    Send Template message to list of recipients & Log in DB
// @route   POST /api/whatsapp/send
// @access  Private
exports.sendTemplateMessage = async (req, res) => {
    try {
        const configId = req.headers['x-whatsapp-config-id'] || req.query.configId;
        const { numbers, recipients, templateName, languageCode } = req.body;
        const sentByUserId = req.user ? req.user.id : null;

        let recipientsList = [];
        if (recipients && Array.isArray(recipients) && recipients.length > 0) {
            recipientsList = recipients;
        } else if (numbers && Array.isArray(numbers) && numbers.length > 0) {
            recipientsList = numbers.map(num => ({ number: num, parameters: [] }));
        }

        if (recipientsList.length === 0) {
            return res.status(400).json({ success: false, message: "Recipient list is required." });
        }

        // Resolve config keys
        const configIdVal = configId ? parseInt(configId) : 0;
        let wabaId = process.env.WABA_ID;
        if (configIdVal > 0) {
            const [[config]] = await pool.query('SELECT waba_id FROM whatsapp_configs WHERE id = ?', [configIdVal]);
            if (config) {
                wabaId = config.waba_id;
            }
        }

        // Fetch template
        let templateObj;
        if (wabaId) {
            const [[resTmpl]] = await pool.query('SELECT id FROM whatsapp_templates WHERE name = ? AND waba_id = ?', [templateName, wabaId]);
            templateObj = resTmpl;
        }
        if (!templateObj) {
            const [[resTmpl]] = await pool.query('SELECT id FROM whatsapp_templates WHERE name = ?', [templateName]);
            templateObj = resTmpl;
        }

        if (!templateObj) {
            return res.status(400).json({ success: false, message: `Template "${templateName}" not found.` });
        }

        // Check/Create Default Contact List
        let [[defaultList]] = await pool.query('SELECT id FROM whatsapp_contact_lists WHERE name = "Default Direct Send List"');
        let defaultListId;
        if (!defaultList) {
            const [insertRes] = await pool.query('INSERT INTO whatsapp_contact_lists (name) VALUES ("Default Direct Send List")');
            defaultListId = insertRes.insertId;
        } else {
            defaultListId = defaultList.id;
        }

        // Create Campaign with status = 'queued' (this enqueues jobs to BullMQ queue automatically)
        const result = await campaignsService.createCampaign({
            configId: configIdVal,
            name: `Direct Send - ${templateName} - ${new Date().toISOString()}`,
            templateId: templateObj.id,
            contactListId: defaultListId,
            campaignType: 'broadcast',
            status: 'queued',
            recipients: recipientsList
        });

        res.json({
            success: true,
            campaignId: result.campaignId,
            results: recipientsList.map(r => ({
                number: r.number || r.phone,
                success: true,
                status: 'queued'
            }))
        });
    } catch (error) {
        console.error("WhatsApp Controller Send Template Message Error:", error.message);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

exports.streamWhatsAppMedia = async (req, res) => {
    try {
        const { mediaId } = req.params;
        const configId = req.headers['x-whatsapp-config-id'] || req.query.configId;

        const { token } = await whatsappService.resolveWhatsAppConfig(configId);
        if (!token) {
            return res.status(401).json({ success: false, message: 'Access token not available for WhatsApp media streaming.' });
        }

        // 1. Get download URL from Meta Graph API
        const metaRes = await axios.get(`https://graph.facebook.com/v21.0/${mediaId}`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const downloadUrl = metaRes.data?.url;
        const mimeType = metaRes.data?.mime_type || 'audio/ogg';

        if (!downloadUrl) {
            return res.status(404).json({ success: false, message: 'Media download URL not found from Meta.' });
        }

        // 2. Stream binary audio to client with proper headers
        const streamRes = await axios.get(downloadUrl, {
            headers: {
                Authorization: `Bearer ${token}`,
                'User-Agent': 'curl/7.64.1'
            },
            responseType: 'stream'
        });

        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        streamRes.data.pipe(res);
    } catch (error) {
        console.error('[WhatsApp Media Stream] Error streaming media:', error.message);
        return res.status(500).json({ success: false, message: 'Failed to stream WhatsApp audio media.' });
    }
};
