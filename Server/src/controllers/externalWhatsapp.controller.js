const axios = require('axios');
const apiClients = require('../services/apiClient.service');
const { recordOutgoingMessage } = require('../services/externalMessageLog.service');

/**
 * External WhatsApp proxy (/api/v1/whatsapp/...).
 * The caller is authenticated by apiClientAuth (HMAC). This server attaches the stored, decrypted
 * access token and calls the Meta Graph API. The token is never returned to the caller.
 */

const GRAPH = 'https://graph.facebook.com/v24.0';
const TIMEOUT_MS = 20000;

// Allowed Graph calls. ROOT is the config's own phone number or WABA. Everything else is refused
// (e.g. subscribed_apps / register / request_code / verify_code / two_step_verification / debug_token).
const ROUTES = [
    { root: 'phone', sub: '', methods: ['GET'] },
    { root: 'phone', sub: 'messages', methods: ['POST'] },
    { root: 'phone', sub: 'whatsapp_business_profile', methods: ['GET', 'POST'] },
    { root: 'waba', sub: '', methods: ['GET'] },
    { root: 'waba', sub: 'phone_numbers', methods: ['GET'] },
    { root: 'waba', sub: 'message_templates', methods: ['GET', 'POST'] }
];

const ALLOWED_QUERY = new Set([
    'fields', 'limit', 'after', 'before', 'since', 'until', 'name', 'status', 'category', 'language',
    'content', 'name_or_content', 'granularity', 'start', 'end', 'metric_types', 'template_ids', 'summary'
]);

// Optional body field `wf_tracking` (never sent to Meta) lets the caller tag a message for the White Force logs.
const SOURCE_APP_PATTERN = /^[A-Za-z0-9_.-]{1,50}$/;
const defaultSourceApp = (clientName) => `api_${String(clientName || 'client').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`.slice(0, 50);
const readTracking = (raw, clientName) => {
    const t = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : null);
    const sourceApp = str(t.source_app);
    return {
        sourceApp: sourceApp && SOURCE_APP_PATTERN.test(sourceApp) ? sourceApp : defaultSourceApp(clientName),
        sourceUserId: str(t.source_user_id),
        sourceUserName: str(t.source_user_name),
        sourceReferenceId: str(t.reference_id ?? t.source_reference_id),
        recipientName: str(t.recipient_name)
    };
};

const saveSentMessage = async (req, config, message, metaData) => {
    const messageId = metaData?.messages?.[0]?.id;
    if (!messageId) return;
    const tracking = readTracking(req.body?.wf_tracking, req.apiClient.name);
    const type = typeof message.type === 'string' ? message.type : 'text';
    const isTemplate = type === 'template';
    await recordOutgoingMessage({
        phoneNumberId: config.phoneNumberId,
        recipient: metaData?.contacts?.[0]?.wa_id || message.to,
        messageId,
        type,
        templateName: isTemplate ? message.template?.name : (type === 'text' ? 'Free-Text Chat' : `API ${type}`),
        templateLanguage: isTemplate ? message.template?.language?.code : null,
        templateParams: isTemplate ? (message.template?.components || null) : (type === 'text' ? { text: message.text?.body ?? null } : null),
        metaResponse: metaData,
        ...tracking
    });
};

const send = (req, res, status, payload, note) => {
    apiClients.writeLog({
        clientId: req.apiClient?.id, keyId: req.apiClient?.keyId, method: req.method,
        path: req.originalUrl, status, ip: req.apiClient?.ip, note
    });
    return res.status(status).json(payload);
};

const errorBody = (code, message) => ({ success: false, error: { code, message } });

const loadConfig = async (req, res) => {
    const configId = parseInt(req.params.configId, 10);
    if (!Number.isInteger(configId) || !req.apiClient.configIds.includes(configId)) {
        send(req, res, 403, errorBody('config_not_allowed', 'This API key is not allowed to use this WhatsApp number.'), 'config_not_allowed');
        return null;
    }
    const config = await apiClients.getWhatsAppConfigForProxy(configId);
    if (!config) {
        send(req, res, 404, errorBody('config_not_found', 'This WhatsApp number is no longer configured.'), 'config_not_found');
        return null;
    }
    if (!config.isActive) {
        send(req, res, 403, errorBody('config_inactive', 'This WhatsApp number is currently deactivated by the admin.'), 'config_inactive');
        return null;
    }
    return config;
};

const cleanQuery = (query) => {
    const out = {};
    for (const [k, v] of Object.entries(query || {})) {
        if (!ALLOWED_QUERY.has(k)) return { error: `Query parameter "${k}" is not allowed.` };
        if (typeof v !== 'string' || v.length > 2000) return { error: `Query parameter "${k}" is invalid.` };
        out[k] = v;
    }
    return { params: out };
};

const relayMetaError = (req, res, err) => {
    if (err.response) {
        const metaErr = err.response.data?.error || {};
        return send(req, res, err.response.status, {
            success: false,
            error: { code: 'meta_error', message: metaErr.message || 'Meta API error', meta_code: metaErr.code, meta_subcode: metaErr.error_subcode, type: metaErr.type }
        }, `meta_${metaErr.code || err.response.status}`);
    }
    console.error('[External API] Meta request failed:', err.message);
    return send(req, res, 502, errorBody('meta_unreachable', 'Could not reach the Meta API. Please retry.'), 'meta_unreachable');
};

// GET /api/v1/whatsapp/numbers
exports.listNumbers = async (req, res) => {
    try {
        const list = [];
        for (const id of req.apiClient.configIds) {
            const c = await apiClients.getWhatsAppConfigForProxy(id);
            if (c && c.isActive) list.push({ config_id: c.id, name: c.name, phone_number_id: c.phoneNumberId, waba_id: c.wabaId });
        }
        return send(req, res, 200, { success: true, numbers: list, can_write: req.apiClient.allowWrite });
    } catch (err) {
        console.error('[External API] listNumbers error:', err.message);
        return send(req, res, 500, errorBody('server_error', 'Internal server error.'), 'server_error');
    }
};

// GET|POST /api/v1/whatsapp/:configId/graph/<phone|waba|{id}>[/<edge>]
exports.graphProxy = async (req, res) => {
    try {
        const config = await loadConfig(req, res);
        if (!config) return undefined;

        // Express 5 named wildcard (*path) gives an array of segments
        const raw = req.params.path;
        const segments = (Array.isArray(raw) ? raw : String(raw || '').split('/')).filter(Boolean);
        if (!segments.length || segments.length > 2 || segments.some((s) => !/^[A-Za-z0-9_]+$/.test(s))) {
            return send(req, res, 400, errorBody('path_not_allowed', 'Invalid path.'), 'path_not_allowed');
        }
        let [root, sub = ''] = segments;
        if (root === config.phoneNumberId) root = 'phone';
        else if (root === config.wabaId) root = 'waba';

        const route = ROUTES.find((r) => r.root === root && r.sub === sub);
        if (!route || !route.methods.includes(req.method)) {
            return send(req, res, 403, errorBody('path_not_allowed', `${req.method} ${segments.join('/')} is not allowed through this API.`), 'path_not_allowed');
        }
        if (req.method !== 'GET' && !req.apiClient.allowWrite) {
            return send(req, res, 403, errorBody('read_only_key', 'This API key is read-only.'), 'read_only_key');
        }

        const { params, error } = cleanQuery(req.query);
        if (error) return send(req, res, 400, errorBody('query_not_allowed', error), 'query_not_allowed');

        let data;
        if (req.method === 'POST') {
            if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
                return send(req, res, 400, errorBody('invalid_body', 'Request body must be a JSON object.'), 'invalid_body');
            }
            // wf_tracking is for White Force logs only and is never forwarded to Meta
            const { wf_tracking: _tracking, ...metaBody } = req.body;
            data = metaBody;
        }

        const graphPath = `${root === 'phone' ? config.phoneNumberId : config.wabaId}${sub ? `/${sub}` : ''}`;
        try {
            const response = await axios({
                method: req.method,
                url: `${GRAPH}/${graphPath}`,
                params,
                data,
                headers: { Authorization: `Bearer ${config.token}` },
                timeout: TIMEOUT_MS
            });
            if (req.method === 'POST' && root === 'phone' && sub === 'messages') {
                // Save to whatsapp_message_logs + CRM, like the legacy track-external-message endpoint
                await saveSentMessage(req, config, data, response.data)
                    .catch((e) => console.error('[External API] Saving sent message failed:', e.message));
            }
            return send(req, res, response.status, { success: true, data: response.data });
        } catch (err) {
            return relayMetaError(req, res, err);
        }
    } catch (err) {
        console.error('[External API] graphProxy error:', err.message);
        return send(req, res, 500, errorBody('server_error', 'Internal server error.'), 'server_error');
    }
};

const fetchMediaInfo = (config, mediaId) => axios.get(`${GRAPH}/${mediaId}`, {
    // phone_number_id makes Meta check that the media belongs to this number
    params: { phone_number_id: config.phoneNumberId },
    headers: { Authorization: `Bearer ${config.token}` },
    timeout: TIMEOUT_MS
});

const validMediaId = (id) => /^\d{5,30}$/.test(String(id || ''));

// GET /api/v1/whatsapp/:configId/media/:mediaId
exports.mediaInfo = async (req, res) => {
    try {
        const config = await loadConfig(req, res);
        if (!config) return undefined;
        if (!validMediaId(req.params.mediaId)) return send(req, res, 400, errorBody('invalid_media_id', 'Invalid media id.'), 'invalid_media_id');
        try {
            const { data } = await fetchMediaInfo(config, req.params.mediaId);
            // The Meta URL only works with the access token, so it is not exposed; use /download instead.
            const { url, ...rest } = data || {};
            return send(req, res, 200, { success: true, data: { ...rest, download_path: `${req.baseUrl}/${config.id}/media/${req.params.mediaId}/download` } });
        } catch (err) {
            return relayMetaError(req, res, err);
        }
    } catch (err) {
        console.error('[External API] mediaInfo error:', err.message);
        return send(req, res, 500, errorBody('server_error', 'Internal server error.'), 'server_error');
    }
};

// GET /api/v1/whatsapp/:configId/media/:mediaId/download
exports.mediaDownload = async (req, res) => {
    try {
        const config = await loadConfig(req, res);
        if (!config) return undefined;
        if (!validMediaId(req.params.mediaId)) return send(req, res, 400, errorBody('invalid_media_id', 'Invalid media id.'), 'invalid_media_id');
        let info;
        try {
            ({ data: info } = await fetchMediaInfo(config, req.params.mediaId));
        } catch (err) {
            return relayMetaError(req, res, err);
        }
        let host;
        try { host = new URL(info?.url).hostname; } catch { host = ''; }
        if (!/(^|\.)(fbsbx\.com|facebook\.com|fbcdn\.net|whatsapp\.net)$/i.test(host)) {
            return send(req, res, 502, errorBody('media_unavailable', 'Media URL is not available.'), 'media_bad_host');
        }
        try {
            const file = await axios.get(info.url, {
                headers: { Authorization: `Bearer ${config.token}` },
                responseType: 'stream', timeout: 60000, maxRedirects: 0
            });
            apiClients.writeLog({ clientId: req.apiClient.id, keyId: req.apiClient.keyId, method: req.method, path: req.originalUrl, status: 200, ip: req.apiClient.ip });
            res.status(200);
            res.setHeader('Content-Type', info.mime_type || file.headers['content-type'] || 'application/octet-stream');
            if (file.headers['content-length']) res.setHeader('Content-Length', file.headers['content-length']);
            res.setHeader('Content-Disposition', `attachment; filename="media_${req.params.mediaId}"`);
            res.setHeader('Cache-Control', 'no-store');
            return file.data.pipe(res);
        } catch (err) {
            return relayMetaError(req, res, err);
        }
    } catch (err) {
        console.error('[External API] mediaDownload error:', err.message);
        return send(req, res, 500, errorBody('server_error', 'Internal server error.'), 'server_error');
    }
};
