/**
 * White Force Manager - WhatsApp API client (Node.js 18+, no dependencies)
 *
 * Usage:
 *   const WfWhatsApp = require('./wf-whatsapp-client');
 *   const wa = new WfWhatsApp({
 *     baseUrl: 'https://wfadmanager.astro-buddy.in/api/v1',
 *     apiKey: process.env.WF_API_KEY,        // wfk_...
 *     apiSecret: process.env.WF_API_SECRET   // wfs_...  (keep it secret, never in frontend code)
 *   });
 *   const { numbers } = await wa.listNumbers();
 *   await wa.sendText(numbers[0].config_id, '919876543210', 'Hello!');
 */
const crypto = require('crypto');

class WfWhatsApp {
    constructor({ baseUrl, apiKey, apiSecret }) {
        if (!baseUrl || !apiKey || !apiSecret) throw new Error('baseUrl, apiKey and apiSecret are required');
        const url = new URL(baseUrl);
        this.origin = url.origin;
        this.basePath = url.pathname.replace(/\/+$/, '');
        this.apiKey = apiKey;
        this.apiSecret = apiSecret;
    }

    /** Signs and sends one request. `path` is relative to the base URL, e.g. "/whatsapp/numbers". */
    async request(method, path, { query, body, raw = false } = {}) {
        const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
        const pathWithQuery = `${this.basePath}${path}${qs}`;
        const rawBody = body === undefined ? '' : JSON.stringify(body);
        const timestamp = String(Math.floor(Date.now() / 1000));
        const nonce = crypto.randomBytes(16).toString('hex');
        const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
        const stringToSign = `${timestamp}\n${nonce}\n${method.toUpperCase()}\n${pathWithQuery}\n${bodyHash}`;
        const signature = crypto.createHmac('sha256', this.apiSecret).update(stringToSign).digest('hex');

        const headers = { 'X-WF-Key': this.apiKey, 'X-WF-Timestamp': timestamp, 'X-WF-Nonce': nonce, 'X-WF-Signature': signature };
        if (rawBody) headers['Content-Type'] = 'application/json';

        const res = await fetch(`${this.origin}${pathWithQuery}`, { method, headers, body: rawBody || undefined });
        if (raw && res.ok) return Buffer.from(await res.arrayBuffer());
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
            const err = new Error(json?.error?.message || `HTTP ${res.status}`);
            err.status = res.status;
            err.code = json?.error?.code;
            err.details = json?.error;
            throw err;
        }
        return json;
    }

    listNumbers() { return this.request('GET', '/whatsapp/numbers'); }
    getPhone(configId, fields) { return this.request('GET', `/whatsapp/${configId}/graph/phone`, { query: fields ? { fields } : undefined }); }
    getTemplates(configId, query) { return this.request('GET', `/whatsapp/${configId}/graph/waba/message_templates`, { query }); }
    /** `tracking` (optional): { source_app, source_user_id, source_user_name, reference_id, recipient_name } - saved in White Force logs, never sent to Meta */
    sendMessage(configId, message, tracking) {
        const body = { messaging_product: 'whatsapp', ...message, ...(tracking ? { wf_tracking: tracking } : {}) };
        return this.request('POST', `/whatsapp/${configId}/graph/phone/messages`, { body });
    }
    sendText(configId, to, text, tracking) { return this.sendMessage(configId, { to, type: 'text', text: { body: text } }, tracking); }
    sendTemplate(configId, to, name, languageCode = 'en', components, tracking) {
        return this.sendMessage(configId, { to, type: 'template', template: { name, language: { code: languageCode }, ...(components ? { components } : {}) } }, tracking);
    }
    getMediaInfo(configId, mediaId) { return this.request('GET', `/whatsapp/${configId}/media/${mediaId}`); }
    downloadMedia(configId, mediaId) { return this.request('GET', `/whatsapp/${configId}/media/${mediaId}/download`, { raw: true }); }
}

module.exports = WfWhatsApp;
