const axios = require('axios');

/**
 * Checks a Meta access token against the Graph API before it is saved (or on demand from Settings).
 * The token is sent only in the Authorization header (never in a URL), and is never logged or returned.
 * Result: { ok: true, info } or { ok: false, status, message }.
 */
const GRAPH = 'https://graph.facebook.com/v24.0';
const TIMEOUT_MS = 15000;

const graphGet = (path, token, fields) => axios.get(`${GRAPH}/${encodeURIComponent(path)}`, {
    params: fields ? { fields } : undefined,
    headers: { Authorization: `Bearer ${token}` },
    timeout: TIMEOUT_MS
});

const toFailure = (err, what) => {
    if (err.response) {
        const metaErr = err.response.data?.error || {};
        // 190 = invalid/expired token, 100/803 = object not found or no permission
        const expired = metaErr.code === 190;
        return {
            ok: false,
            status: 400,
            expired,
            message: expired
                ? `The access token is invalid or has expired (${what}). Please generate a new token.`
                : `Meta rejected the token for ${what}: ${metaErr.message || `HTTP ${err.response.status}`}`
        };
    }
    return { ok: false, status: 502, message: 'Could not reach Meta to verify the token. Please try again.' };
};

/** Meta Ads / Pages token: must be able to read /me. */
const checkMetaAdsToken = async (token) => {
    try {
        const { data } = await graphGet('me', token, 'id,name');
        return { ok: true, info: { id: data.id, name: data.name } };
    } catch (err) {
        return toFailure(err, 'Meta account');
    }
};

/** WhatsApp token: must be able to read the given phone number and WABA. */
const checkWhatsAppToken = async (token, phoneNumberId, wabaId) => {
    let phone;
    try {
        ({ data: phone } = await graphGet(String(phoneNumberId), token, 'id,display_phone_number,verified_name'));
    } catch (err) {
        return toFailure(err, `phone number ID ${phoneNumberId}`);
    }
    try {
        await graphGet(String(wabaId), token, 'id,name');
    } catch (err) {
        return toFailure(err, `WABA ID ${wabaId}`);
    }
    return { ok: true, info: { display_phone_number: phone.display_phone_number, verified_name: phone.verified_name } };
};

module.exports = { checkMetaAdsToken, checkWhatsAppToken };
