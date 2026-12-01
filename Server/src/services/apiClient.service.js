const crypto = require('crypto');
const { pool } = require('../config/db');
const { encrypt, decrypt } = require('../utils/crypto');

/**
 * External API clients (API Key + API Secret) for the WhatsApp proxy.
 *
 * - The partner never receives a Meta/WhatsApp access token. They call /api/v1/whatsapp/...,
 *   this server decrypts the stored token and calls Meta for them.
 * - key_id is public; the secret is shown ONCE at creation/rotation and stored AES-encrypted
 *   (needed to verify HMAC request signatures; the secret itself never travels over the network).
 * - Each client is limited to specific whatsapp_configs, read-only or read+write, optional IP allowlist / expiry.
 */

let tableReady = null;
const ensureTables = () => {
    if (!tableReady) {
        tableReady = (async () => {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS api_clients (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    name VARCHAR(120) NOT NULL,
                    key_id VARCHAR(64) NOT NULL UNIQUE,
                    secret_enc TEXT NOT NULL,
                    secret_last4 VARCHAR(8) NOT NULL,
                    whatsapp_config_ids TEXT NOT NULL,
                    allow_write TINYINT(1) NOT NULL DEFAULT 0,
                    allowed_ips TEXT NULL,
                    status ENUM('active','revoked') NOT NULL DEFAULT 'active',
                    expires_at DATETIME NULL,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    rotated_at DATETIME NULL,
                    revoked_at DATETIME NULL,
                    last_used_at DATETIME NULL,
                    last_used_ip VARCHAR(64) NULL,
                    request_count INT NOT NULL DEFAULT 0
                )
            `);
            await pool.query(`
                CREATE TABLE IF NOT EXISTS api_client_logs (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    client_id INT NULL,
                    key_id VARCHAR(64) NULL,
                    method VARCHAR(10) NOT NULL,
                    path VARCHAR(500) NOT NULL,
                    status INT NOT NULL,
                    ip VARCHAR(64) NULL,
                    note VARCHAR(255) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_api_client_logs_client (client_id, created_at)
                )
            `);
        })().catch((err) => { tableReady = null; throw err; });
    }
    return tableReady;
};

const newKeyId = () => `wfk_${crypto.randomBytes(16).toString('hex')}`;
const newSecret = () => `wfs_${crypto.randomBytes(32).toString('base64url')}`;

const parseIdList = (value) => {
    let list = value;
    if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch { list = list.split(','); }
    }
    if (!Array.isArray(list)) return [];
    return [...new Set(list.map((v) => parseInt(v, 10)).filter((v) => Number.isInteger(v) && v > 0))];
};

const parseIpList = (value) => String(value || '')
    .split(/[\s,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50);

const publicView = (row) => row && ({
    id: row.id,
    name: row.name,
    key_id: row.key_id,
    secret_hint: `••••${row.secret_last4}`,
    whatsapp_config_ids: parseIdList(row.whatsapp_config_ids),
    allow_write: row.allow_write === 1,
    allowed_ips: parseIpList(row.allowed_ips),
    status: row.status,
    expires_at: row.expires_at,
    created_by: row.created_by,
    created_by_name: row.created_by_name || null,
    created_at: row.created_at,
    rotated_at: row.rotated_at,
    revoked_at: row.revoked_at,
    last_used_at: row.last_used_at,
    last_used_ip: row.last_used_ip,
    request_count: row.request_count
});

const validateConfigIds = async (ids) => {
    if (!ids.length) throw Object.assign(new Error('Select at least one WhatsApp number.'), { status: 400 });
    const [rows] = await pool.query('SELECT id FROM whatsapp_configs WHERE id IN (?)', [ids]);
    if (rows.length !== ids.length) throw Object.assign(new Error('One or more selected WhatsApp numbers do not exist.'), { status: 400 });
};

const createClient = async ({ name, whatsappConfigIds, allowWrite, allowedIps, expiresAt, createdBy }) => {
    await ensureTables();
    const cleanName = String(name || '').trim().slice(0, 120);
    if (!cleanName) throw Object.assign(new Error('Name is required.'), { status: 400 });
    const ids = parseIdList(whatsappConfigIds);
    await validateConfigIds(ids);

    const keyId = newKeyId();
    const secret = newSecret();
    const [result] = await pool.query(
        `INSERT INTO api_clients (name, key_id, secret_enc, secret_last4, whatsapp_config_ids, allow_write, allowed_ips, expires_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [cleanName, keyId, encrypt(secret), secret.slice(-4), JSON.stringify(ids), allowWrite ? 1 : 0,
            parseIpList(allowedIps).join(',') || null, expiresAt ? new Date(expiresAt) : null, createdBy || null]
    );
    return { client: publicView(await getClientById(result.insertId)), secret };
};

const getClientById = async (id) => {
    await ensureTables();
    const [[row]] = await pool.query(
        `SELECT c.*, u.username AS created_by_name FROM api_clients c LEFT JOIN users u ON c.created_by = u.id WHERE c.id = ?`, [id]);
    return row;
};

const listClients = async () => {
    await ensureTables();
    const [rows] = await pool.query(
        `SELECT c.*, u.username AS created_by_name FROM api_clients c LEFT JOIN users u ON c.created_by = u.id
         ORDER BY (c.status = 'active') DESC, c.created_at DESC`);
    return rows.map(publicView);
};

const updateClient = async (id, { name, whatsappConfigIds, allowWrite, allowedIps, expiresAt }) => {
    const row = await getClientById(id);
    if (!row) throw Object.assign(new Error('API key not found.'), { status: 404 });
    const fields = {};
    if (name !== undefined) {
        const clean = String(name).trim().slice(0, 120);
        if (!clean) throw Object.assign(new Error('Name is required.'), { status: 400 });
        fields.name = clean;
    }
    if (whatsappConfigIds !== undefined) {
        const ids = parseIdList(whatsappConfigIds);
        await validateConfigIds(ids);
        fields.whatsapp_config_ids = JSON.stringify(ids);
    }
    if (allowWrite !== undefined) fields.allow_write = allowWrite ? 1 : 0;
    if (allowedIps !== undefined) fields.allowed_ips = parseIpList(allowedIps).join(',') || null;
    if (expiresAt !== undefined) fields.expires_at = expiresAt ? new Date(expiresAt) : null;
    if (Object.keys(fields).length) await pool.query('UPDATE api_clients SET ? WHERE id = ?', [fields, id]);
    return publicView(await getClientById(id));
};

const rotateSecret = async (id) => {
    const row = await getClientById(id);
    if (!row) throw Object.assign(new Error('API key not found.'), { status: 404 });
    if (row.status !== 'active') throw Object.assign(new Error('This API key is revoked.'), { status: 400 });
    const secret = newSecret();
    await pool.query('UPDATE api_clients SET secret_enc = ?, secret_last4 = ?, rotated_at = NOW() WHERE id = ?',
        [encrypt(secret), secret.slice(-4), id]);
    return { client: publicView(await getClientById(id)), secret };
};

const revokeClient = async (id) => {
    await ensureTables();
    const [r] = await pool.query("UPDATE api_clients SET status = 'revoked', revoked_at = NOW() WHERE id = ? AND status = 'active'", [id]);
    if (!r.affectedRows) throw Object.assign(new Error('API key not found or already revoked.'), { status: 404 });
    return publicView(await getClientById(id));
};

const getLogs = async (id, limit = 100) => {
    await ensureTables();
    const [rows] = await pool.query(
        'SELECT method, path, status, ip, note, created_at FROM api_client_logs WHERE client_id = ? ORDER BY id DESC LIMIT ?',
        [id, Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500)]);
    return rows;
};

/** Used by the auth middleware. Returns the full row with the decrypted secret, or null. */
const findActiveClientForAuth = async (keyId) => {
    await ensureTables();
    if (!/^wfk_[0-9a-f]{32}$/.test(String(keyId || ''))) return null;
    const [[row]] = await pool.query('SELECT * FROM api_clients WHERE key_id = ?', [keyId]);
    if (!row) return null;
    let secret;
    try { secret = decrypt(row.secret_enc); } catch { return null; }
    return { ...row, secret, configIds: parseIdList(row.whatsapp_config_ids), allowedIps: parseIpList(row.allowed_ips) };
};

const markUsed = async (clientId, ip) => {
    await pool.query('UPDATE api_clients SET last_used_at = NOW(), last_used_ip = ?, request_count = request_count + 1 WHERE id = ?', [ip, clientId]);
};

const writeLog = async ({ clientId = null, keyId = null, method, path, status, ip, note = null }) => {
    try {
        await ensureTables();
        await pool.query(
            'INSERT INTO api_client_logs (client_id, key_id, method, path, status, ip, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [clientId, keyId ? String(keyId).slice(0, 64) : null, String(method).slice(0, 10), String(path).split('?')[0].slice(0, 500), status, ip, note ? String(note).slice(0, 255) : null]);
    } catch (err) {
        console.error('[API Clients] Could not write audit log:', err.message);
    }
};

/** Decrypted token for one config, looked up strictly by id (no fallback to any other config). */
const getWhatsAppConfigForProxy = async (configId) => {
    const [[row]] = await pool.query('SELECT id, name, phone_number_id, waba_id, access_token, is_active FROM whatsapp_configs WHERE id = ?', [configId]);
    if (!row) return null;
    // A deactivated config never hands out its token
    if (row.is_active !== 1) return { id: row.id, name: row.name, isActive: false };
    return { id: row.id, name: row.name, isActive: true, phoneNumberId: String(row.phone_number_id), wabaId: String(row.waba_id), token: decrypt(row.access_token) };
};

module.exports = {
    ensureTables,
    createClient,
    listClients,
    getClientById,
    updateClient,
    rotateSecret,
    revokeClient,
    getLogs,
    findActiveClientForAuth,
    markUsed,
    writeLog,
    getWhatsAppConfigForProxy,
    publicView
};
