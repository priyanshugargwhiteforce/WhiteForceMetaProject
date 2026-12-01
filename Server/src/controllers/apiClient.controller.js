const apiClients = require('../services/apiClient.service');

/** Admin-only management of external API keys (no Meta token is ever returned). */

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (err) {
        const status = err.status || 500;
        if (status === 500) console.error('[API Clients] Error:', err.message);
        res.status(status).json({ success: false, message: status === 500 ? 'Internal server error.' : err.message });
    }
};

exports.listClients = handle(async (req, res) => {
    res.json({ success: true, clients: await apiClients.listClients() });
});

exports.createClient = handle(async (req, res) => {
    const { name, whatsapp_config_ids, allow_write, allowed_ips, expires_at } = req.body || {};
    const { client, secret } = await apiClients.createClient({
        name, whatsappConfigIds: whatsapp_config_ids, allowWrite: !!allow_write,
        allowedIps: allowed_ips, expiresAt: expires_at || null, createdBy: req.user.id
    });
    console.log(`[API Clients] Admin ${req.user.id} created API key ${client.key_id} (${client.name}).`);
    res.status(201).json({ success: true, client, api_key: client.key_id, api_secret: secret, note: 'Copy the API secret now. It will not be shown again.' });
});

exports.updateClient = handle(async (req, res) => {
    const { name, whatsapp_config_ids, allow_write, allowed_ips, expires_at } = req.body || {};
    const client = await apiClients.updateClient(parseInt(req.params.id, 10), {
        name, whatsappConfigIds: whatsapp_config_ids, allowWrite: allow_write,
        allowedIps: allowed_ips, expiresAt: expires_at
    });
    res.json({ success: true, client });
});

exports.rotateSecret = handle(async (req, res) => {
    const { client, secret } = await apiClients.rotateSecret(parseInt(req.params.id, 10));
    console.log(`[API Clients] Admin ${req.user.id} rotated the secret of ${client.key_id}.`);
    res.json({ success: true, client, api_key: client.key_id, api_secret: secret, note: 'Copy the new API secret now. The old secret has stopped working.' });
});

exports.revokeClient = handle(async (req, res) => {
    const client = await apiClients.revokeClient(parseInt(req.params.id, 10));
    console.log(`[API Clients] Admin ${req.user.id} revoked ${client.key_id}.`);
    res.json({ success: true, client });
});

exports.getLogs = handle(async (req, res) => {
    res.json({ success: true, logs: await apiClients.getLogs(parseInt(req.params.id, 10), req.query.limit) });
});

// WhatsApp numbers the admin can attach to a key (no tokens)
exports.listWhatsAppNumbers = handle(async (req, res) => {
    const { pool } = require('../config/db');
    const [rows] = await pool.query('SELECT id, name, phone_number_id, waba_id, is_active FROM whatsapp_configs ORDER BY id ASC');
    res.json({ success: true, numbers: rows.map((r) => ({ ...r, is_active: r.is_active === 1 })) });
});
