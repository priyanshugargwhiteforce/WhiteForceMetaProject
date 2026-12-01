const { pool } = require('../config/db');
const { recalculateContactEngagement } = require('./whatsapp-contacts-intelligence.service');

/**
 * Saves a message sent through the external API (/api/v1) the same way the legacy
 * /api/whatsapp/track-external-message endpoint does: message log + CRM contact + activity + engagement.
 * Delivery/read statuses and customer replies are then linked automatically by the webhook (by message_id).
 * Never throws: a logging problem must not turn a sent message into an error for the caller.
 */

const clip = (v, max) => (v === undefined || v === null || v === '' ? null : String(v).slice(0, max));
const normalizePhone = (phone) => String(phone || '').replace(/[^0-9]/g, '');

const recordOutgoingMessage = async ({
    phoneNumberId, recipient, messageId, type, templateName, templateLanguage, templateParams,
    metaResponse, sourceApp, sourceUserId, sourceUserName, sourceReferenceId, recipientName
}) => {
    try {
        const phone = normalizePhone(recipient);
        if (!messageId || !phone) return { saved: false, reason: 'missing_message_id_or_phone' };

        const [[existing]] = await pool.query('SELECT id FROM whatsapp_message_logs WHERE message_id = ? LIMIT 1', [messageId]);
        if (existing) return { saved: false, reason: 'duplicate' };

        // CRM contact (same rules as the legacy tracking endpoint)
        let contactId = null;
        if (phone.length >= 10) {
            const [[contact]] = await pool.query('SELECT id FROM whatsapp_contacts WHERE phone = ?', [phone]);
            if (contact) {
                contactId = contact.id;
                await pool.query(
                    `UPDATE whatsapp_contacts
                     SET last_message_at = NOW(), status = 'active', opt_in_status = TRUE,
                         opt_in_date = COALESCE(opt_in_date, NOW()), name = COALESCE(?, name)
                     WHERE id = ?`,
                    [clip(recipientName, 255), contactId]
                );
            } else {
                const [ins] = await pool.query(
                    `INSERT INTO whatsapp_contacts (phone, name, opt_in_status, opt_in_date, last_message_at, status)
                     VALUES (?, ?, TRUE, NOW(), NOW(), 'active')`,
                    [phone, clip(recipientName, 255)]
                );
                contactId = ins.insertId;
            }
        }

        await pool.query(
            `INSERT INTO whatsapp_message_logs
                (phone_number_id, recipient_number, template_name, status, message_id, sent_by, error_message,
                 source_app, source_user_id, source_user_name, source_reference_id, message_type, direction,
                 template_language, template_params_json, meta_response_json)
             VALUES (?, ?, ?, 'sent', ?, NULL, NULL, ?, ?, ?, ?, ?, 'outgoing', ?, ?, ?)`,
            [
                String(phoneNumberId), phone, clip(templateName, 255) || 'API Message', messageId,
                clip(sourceApp, 50), clip(sourceUserId, 100), clip(sourceUserName, 255), clip(sourceReferenceId, 255),
                clip(type, 50) || 'template', clip(templateLanguage, 50),
                templateParams ? JSON.stringify(templateParams) : null,
                metaResponse ? JSON.stringify(metaResponse) : null
            ]
        );

        if (contactId) {
            await pool.query(
                `INSERT INTO whatsapp_contact_activity (contact_id, campaign_id, message_id, event_type, metadata, event_timestamp)
                 VALUES (?, NULL, ?, 'sent', ?, NOW())`,
                [contactId, messageId, JSON.stringify({
                    template_name: templateName || null, source_app: sourceApp || null, source_user_id: sourceUserId || null,
                    source_reference_id: sourceReferenceId || null, template_params: templateParams || null, type: type || null
                })]
            );
            await recalculateContactEngagement(contactId);
        }
        return { saved: true };
    } catch (err) {
        console.error('[External API] Could not save sent message to logs:', err.message);
        return { saved: false, reason: 'db_error' };
    }
};

module.exports = { recordOutgoingMessage, normalizePhone };
