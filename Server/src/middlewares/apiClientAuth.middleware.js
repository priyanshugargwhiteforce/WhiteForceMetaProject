const crypto = require('crypto');
const apiClients = require('../services/apiClient.service');

/**
 * HMAC request signing for the external API (/api/v1/...).
 *
 * Required headers:
 *   X-WF-Key        public key id          (wfk_...)
 *   X-WF-Timestamp  unix time in seconds   (must be within ±5 minutes of server time)
 *   X-WF-Nonce      random string, 16-64 chars [A-Za-z0-9_-], never reused
 *   X-WF-Signature  hex HMAC-SHA256(secret, stringToSign)
 *
 * stringToSign = TIMESTAMP + "\n" + NONCE + "\n" + METHOD + "\n" + PATH_WITH_QUERY + "\n" + SHA256_HEX(raw body or "")
 *
 * The secret itself is never sent. Replays are rejected (timestamp window + one-time nonce).
 */

const TIMESTAMP_WINDOW_SEC = 300;
const NONCE_TTL_MS = 10 * 60 * 1000;
const RATE_LIMIT_PER_MIN = parseInt(process.env.EXTERNAL_API_RATE_LIMIT_PER_MIN || '120', 10);
const AUTH_FAIL_LIMIT = 20;            // failed auth attempts per IP ...
const AUTH_FAIL_WINDOW_MS = 10 * 60 * 1000; // ... per 10 minutes, then blocked for the rest of the window

const usedNonces = new Map();   // `${keyId}:${nonce}` -> expiresAt
const rateBuckets = new Map();  // clientId -> { windowStart, count }
const authFailures = new Map(); // ip -> { windowStart, count }

setInterval(() => {
    const now = Date.now();
    for (const [k, exp] of usedNonces) if (exp < now) usedNonces.delete(k);
    for (const [k, v] of authFailures) if (now - v.windowStart > AUTH_FAIL_WINDOW_MS) authFailures.delete(k);
    for (const [k, v] of rateBuckets) if (now - v.windowStart > 60000) rateBuckets.delete(k);
}, 60000).unref();

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** Real client IP: trust X-Real-IP / X-Forwarded-For only when the request came through the local nginx proxy. */
const getClientIp = (req) => {
    const socketIp = req.socket?.remoteAddress || '';
    if (LOOPBACK.has(socketIp)) {
        const fwd = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0];
        if (fwd && String(fwd).trim()) return String(fwd).trim().replace(/^::ffff:/, '');
    }
    return socketIp.replace(/^::ffff:/, '');
};

const safeEqualHex = (a, b) => {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !/^[0-9a-f]+$/i.test(a)) return false;
    return crypto.timingSafeEqual(Buffer.from(a.toLowerCase(), 'hex'), Buffer.from(b.toLowerCase(), 'hex'));
};

const buildStringToSign = ({ timestamp, nonce, method, pathWithQuery, rawBody }) => {
    const bodyHash = crypto.createHash('sha256').update(rawBody && rawBody.length ? rawBody : '').digest('hex');
    return `${timestamp}\n${nonce}\n${method.toUpperCase()}\n${pathWithQuery}\n${bodyHash}`;
};

const fail = async (req, res, status, code, message, extra = {}) => {
    const ip = getClientIp(req);
    if (status === 401) {
        const now = Date.now();
        const entry = authFailures.get(ip);
        if (!entry || now - entry.windowStart > AUTH_FAIL_WINDOW_MS) authFailures.set(ip, { windowStart: now, count: 1 });
        else entry.count += 1;
    }
    await apiClients.writeLog({
        clientId: extra.clientId || null, keyId: req.get('x-wf-key') || null,
        method: req.method, path: req.originalUrl, status, ip, note: code
    });
    return res.status(status).json({ success: false, error: { code, message } });
};

const apiClientAuth = async (req, res, next) => {
    try {
        const ip = getClientIp(req);
        const failures = authFailures.get(ip);
        if (failures && failures.count >= AUTH_FAIL_LIMIT && Date.now() - failures.windowStart <= AUTH_FAIL_WINDOW_MS) {
            return res.status(429).json({ success: false, error: { code: 'too_many_failed_attempts', message: 'Too many failed authentication attempts. Try again later.' } });
        }

        const keyId = req.get('x-wf-key');
        const timestamp = req.get('x-wf-timestamp');
        const nonce = req.get('x-wf-nonce');
        const signature = req.get('x-wf-signature');

        if (!keyId || !timestamp || !nonce || !signature) {
            return fail(req, res, 401, 'missing_auth_headers', 'X-WF-Key, X-WF-Timestamp, X-WF-Nonce and X-WF-Signature headers are required.');
        }
        if (!/^\d{10}$/.test(timestamp) || Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > TIMESTAMP_WINDOW_SEC) {
            return fail(req, res, 401, 'timestamp_out_of_range', 'X-WF-Timestamp must be the current unix time in seconds (±5 minutes).');
        }
        if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce)) {
            return fail(req, res, 401, 'invalid_nonce', 'X-WF-Nonce must be 16-64 characters of A-Z, a-z, 0-9, _ or -.');
        }

        const client = await apiClients.findActiveClientForAuth(keyId);
        // Unknown key and bad signature return the same answer (no key enumeration)
        const expected = client ? crypto.createHmac('sha256', client.secret).update(buildStringToSign({
            timestamp, nonce, method: req.method, pathWithQuery: req.originalUrl, rawBody: req.rawBody
        })).digest('hex') : null;
        if (!client || !safeEqualHex(signature, expected)) {
            return fail(req, res, 401, 'invalid_credentials', 'Invalid API key or signature.', { clientId: client?.id });
        }

        if (client.status !== 'active') {
            return fail(req, res, 403, 'key_revoked', 'This API key has been revoked.', { clientId: client.id });
        }
        if (client.expires_at && new Date(client.expires_at).getTime() < Date.now()) {
            return fail(req, res, 403, 'key_expired', 'This API key has expired.', { clientId: client.id });
        }
        if (client.allowedIps.length && !client.allowedIps.includes(ip)) {
            return fail(req, res, 403, 'ip_not_allowed', 'Requests from this IP address are not allowed for this API key.', { clientId: client.id });
        }

        const nonceKey = `${client.key_id}:${nonce}`;
        if (usedNonces.has(nonceKey)) {
            return fail(req, res, 401, 'replayed_request', 'This nonce was already used. Send a new nonce with every request.', { clientId: client.id });
        }
        usedNonces.set(nonceKey, Date.now() + NONCE_TTL_MS);

        const now = Date.now();
        const bucket = rateBuckets.get(client.id);
        if (!bucket || now - bucket.windowStart > 60000) rateBuckets.set(client.id, { windowStart: now, count: 1 });
        else if (++bucket.count > RATE_LIMIT_PER_MIN) {
            res.set('Retry-After', String(Math.ceil((bucket.windowStart + 60000 - now) / 1000)));
            return fail(req, res, 429, 'rate_limited', `Rate limit of ${RATE_LIMIT_PER_MIN} requests per minute exceeded.`, { clientId: client.id });
        }

        authFailures.delete(ip);
        apiClients.markUsed(client.id, ip).catch(() => {});
        req.apiClient = {
            id: client.id, keyId: client.key_id, name: client.name,
            configIds: client.configIds, allowWrite: client.allow_write === 1, ip
        };
        return next();
    } catch (err) {
        console.error('[External API] Auth error:', err.message);
        return res.status(500).json({ success: false, error: { code: 'server_error', message: 'Internal server error.' } });
    }
};

module.exports = { apiClientAuth, buildStringToSign, getClientIp };
