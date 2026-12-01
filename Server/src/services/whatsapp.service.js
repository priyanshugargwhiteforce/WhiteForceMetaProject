const { pool } = require('../config/db');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { formatMetaError } = require('../utils/meta-error');
const { decrypt } = require('../utils/crypto');

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes TTL

const isStale = (syncedAt) => {
    if (!syncedAt) return true;
    return (Date.now() - new Date(syncedAt).getTime()) > CACHE_TTL_MS;
};

const resolveWhatsAppConfig = async (configId) => {
    const configIdVal = configId ? parseInt(configId) : 0;
    if (configIdVal > 0) {
        const [[config]] = await pool.query('SELECT name, phone_number_id, waba_id, access_token, is_active FROM whatsapp_configs WHERE id = ?', [configIdVal]);
        if (config && config.is_active !== 1) {
            const err = new Error(`WhatsApp configuration "${config.name}" is deactivated. Activate it in Settings > WhatsApp or select another number.`);
            err.statusCode = 403;
            throw err;
        }
        if (config) {
            return {
                token: decrypt(config.access_token),
                phoneId: config.phone_number_id,
                wabaId: config.waba_id,
                configId: configIdVal
            };
        }
    }

    // Fallback: If no configId is provided or not found, check if process.env has credentials.
    // If process.env is missing META_ACCESS_TOKEN, fall back to the matching DB config or the first configuration in the database.
    if (!process.env.META_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN.trim() === '') {
        if (process.env.WABA_ID) {
            const [[matchedConfig]] = await pool.query(
                'SELECT id, phone_number_id, waba_id, access_token FROM whatsapp_configs WHERE waba_id = ? AND is_active = 1',
                [process.env.WABA_ID]
            );
            if (matchedConfig) {
                return {
                    token: decrypt(matchedConfig.access_token),
                    phoneId: matchedConfig.phone_number_id,
                    wabaId: matchedConfig.waba_id,
                    configId: matchedConfig.id
                };
            }
        }

        const [[firstConfig]] = await pool.query('SELECT id, phone_number_id, waba_id, access_token FROM whatsapp_configs WHERE is_active = 1 ORDER BY id ASC LIMIT 1');
        if (firstConfig) {
            return {
                token: decrypt(firstConfig.access_token),
                phoneId: firstConfig.phone_number_id,
                wabaId: firstConfig.waba_id,
                configId: firstConfig.id
            };
        }
    }

    // // Fallback: If no configId is provided or not found, check if process.env has credentials.
    // // If process.env is missing META_ACCESS_TOKEN, fall back to the first configuration in the database.
    // if (!process.env.META_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN.trim() === '') {
    //     const [[firstConfig]] = await pool.query('SELECT id, phone_number_id, waba_id, access_token FROM whatsapp_configs ORDER BY id ASC LIMIT 1');
    //     if (firstConfig) {
    //         return {
    //             token: firstConfig.access_token,
    //             phoneId: firstConfig.phone_number_id,
    //             wabaId: firstConfig.waba_id,
    //             configId: firstConfig.id
    //         };
    //     }
    // }

    return {
        token: process.env.META_ACCESS_TOKEN,
        phoneId: process.env.PHONE_NUMBER_ID,
        wabaId: process.env.WABA_ID,
        configId: 0
    };
};


// Fetch WhatsApp Business Phone details and cache in DB
const syncWabaDetails = async (configId = null) => {
    const { token, phoneId, wabaId, configId: configIdVal } = await resolveWhatsAppConfig(configId);

    if (!token || !phoneId || !wabaId) {
        throw new Error('WhatsApp integration keys (Access Token, Phone ID, WABA ID) are missing.');
    }

    try {
        console.log(`Syncing WABA Details for Phone ID: ${phoneId} and config: ${configIdVal}...`);
        const url = `https://graph.facebook.com/v24.0/${phoneId}?fields=display_phone_number,verified_name,quality_rating,name_status,code_verification_status,platform_type,throughput&access_token=${token}`;
        const response = await axios.get(url);
        const data = response.data;

        await pool.query(
            `INSERT INTO whatsapp_phone_details (phone_number_id, config_id, waba_id, display_phone_number, verified_name, quality_rating, name_status, raw_data)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                display_phone_number = VALUES(display_phone_number),
                verified_name = VALUES(verified_name),
                quality_rating = VALUES(quality_rating),
                name_status = VALUES(name_status),
                raw_data = VALUES(raw_data),
                synced_at = CURRENT_TIMESTAMP`,
            [
                phoneId,
                configIdVal,
                wabaId,
                data.display_phone_number || 'N/A',
                data.verified_name || 'N/A',
                data.quality_rating || 'N/A',
                data.name_status || 'NONE',
                JSON.stringify(data)
            ]
        );

        return data;
    } catch (error) {
        console.error('Error syncing WABA Details:', error.response?.data || error.message);
        throw formatMetaError(error);
    }
};

const getWabaDetails = async (forceSync = false, configId = null) => {
    const { phoneId, configId: configIdVal } = await resolveWhatsAppConfig(configId);
    if (!phoneId) throw new Error('WhatsApp Phone Number ID is missing.');

    const [[details]] = await pool.query('SELECT *, synced_at FROM whatsapp_phone_details WHERE phone_number_id = ? AND config_id = ?', [phoneId, configIdVal]);

    if (!details || forceSync || isStale(details.synced_at)) {
        return await syncWabaDetails(configIdVal);
    }

    return typeof details.raw_data === 'string' ? JSON.parse(details.raw_data) : details.raw_data;
};

// Fetch message templates and cache in DB
const syncTemplates = async (configId = null) => {
    const { token, wabaId, configId: configIdVal } = await resolveWhatsAppConfig(configId);

    if (!token || !wabaId) {
        throw new Error('WhatsApp integration keys (Access Token, WABA ID) are missing.');
    }

    try {
        console.log(`Syncing WhatsApp templates for WABA ID: ${wabaId} and config: ${configIdVal}...`);
        const response = await axios.get(
            `https://graph.facebook.com/v24.0/${wabaId}/message_templates?access_token=${token}`
        );

        const data = response.data.data || [];

        for (const tmpl of data) {
            await pool.query(
                `INSERT INTO whatsapp_templates (id, waba_id, name, status, language, category, components)
                 VALUES (?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    name = VALUES(name),
                    status = VALUES(status),
                    language = VALUES(language),
                    category = VALUES(category),
                    components = VALUES(components),
                    synced_at = CURRENT_TIMESTAMP`,
                [
                    tmpl.id,
                    wabaId,
                    tmpl.name,
                    tmpl.status,
                    tmpl.language,
                    tmpl.category,
                    JSON.stringify(tmpl.components || [])
                ]
            );
            await processAndSaveTemplateVariables(tmpl.id, tmpl.components || []);
        }

        return data;
    } catch (error) {
        console.error('Error syncing WhatsApp templates:', error.response?.data || error.message);
        throw formatMetaError(error);
    }
};

const getTemplates = async (forceSync = false, configId = null) => {
    const { wabaId, configId: configIdVal } = await resolveWhatsAppConfig(configId);
    if (!wabaId) throw new Error('WhatsApp WABA ID is missing.');

    const [rows] = await pool.query('SELECT *, synced_at FROM whatsapp_templates WHERE waba_id = ?', [wabaId]);

    if (rows.length === 0 || forceSync || rows.some(row => isStale(row.synced_at))) {
        await syncTemplates(configIdVal);
        const [updatedRows] = await pool.query('SELECT * FROM whatsapp_templates WHERE waba_id = ?', [wabaId]);
        return updatedRows.map(r => ({
            ...r,
            components: typeof r.components === 'string' ? JSON.parse(r.components) : r.components,
            variables: typeof r.variables === 'string' ? JSON.parse(r.variables) : r.variables
        }));
    }

    return rows.map(r => ({
        ...r,
        components: typeof r.components === 'string' ? JSON.parse(r.components) : r.components,
        variables: typeof r.variables === 'string' ? JSON.parse(r.variables) : r.variables
    }));
};

// Log a sent template message in the database for audits/logs
const logSentMessage = async (phoneId, recipient, templateName, status, messageId, sentBy, errorMessage = null) => {
    try {
        await pool.query(
            `INSERT INTO whatsapp_message_logs (phone_number_id, recipient_number, template_name, status, message_id, sent_by, error_message, source_app, message_type, direction)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'campaign', 'template', 'outgoing')`,
            [phoneId, recipient, templateName, status, messageId, sentBy, errorMessage]
        );
    } catch (error) {
        console.error('Error logging sent WhatsApp message:', error.message);
    }
};

// Parse template components and save dynamic variables to dedicated database tables
async function processAndSaveTemplateVariables(templateId, components, originalComponents = null) {
    try {
        // Check if we already have custom non-numeric variables saved in DB for this template (e.g. from template builder)
        // If they exist, we skip overwriting them during bulk/auto template sync so that names are preserved.
        const [existingVars] = await pool.query(
            'SELECT variable_name FROM whatsapp_template_variables WHERE template_id = ?',
            [templateId]
        );
        const hasCustomNames = existingVars.some(v => isNaN(v.variable_name));
        if (hasCustomNames && !originalComponents) {
            console.log(`Template ${templateId} already has custom name variables. Skipping override during sync.`);
            return;
        }

        const comps = typeof components === 'string' ? JSON.parse(components) : (components || []);
        const origComps = originalComponents 
            ? (typeof originalComponents === 'string' ? JSON.parse(originalComponents) : originalComponents) 
            : comps;
        const extracted = [];

        origComps.forEach((comp, compIdx) => {
            const compType = String(comp.type).toLowerCase();
            if (compType === 'body' && comp.text) {
                const matches = [...comp.text.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)];
                matches.forEach((match, index) => {
                    extracted.push({
                        name: match[1],
                        componentType: 'body',
                        position: index + 1
                    });
                });
            } else if (compType === 'header') {
                const format = String(comp.format).toUpperCase();
                if (format === 'TEXT' && comp.text) {
                    const matches = [...comp.text.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)];
                    matches.forEach((match, index) => {
                        extracted.push({
                            name: match[1],
                            componentType: 'header',
                            position: index + 1
                        });
                    });
                } else if (format === 'IMAGE') {
                    extracted.push({
                        name: 'header_image_url',
                        componentType: 'header',
                        position: 1
                    });
                } else if (format === 'DOCUMENT') {
                    extracted.push({
                        name: 'header_document_url',
                        componentType: 'header',
                        position: 1
                    });
                } else if (format === 'VIDEO') {
                    extracted.push({
                        name: 'header_video_url',
                        componentType: 'header',
                        position: 1
                    });
                }
            } else if (compType === 'buttons' && Array.isArray(comp.buttons)) {
                comp.buttons.forEach((btn, btnIdx) => {
                    if (btn.type === 'URL' && btn.url) {
                        const matches = [...btn.url.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)];
                        matches.forEach((match, index) => {
                            extracted.push({
                                name: match[1],
                                componentType: 'button',
                                position: btnIdx + 1
                            });
                        });
                    }
                });
            }
        });

        // 1. Delete existing variables
        await pool.query('DELETE FROM whatsapp_template_variables WHERE template_id = ?', [templateId]);

        // 2. Save variables to variables table
        if (extracted.length > 0) {
            const insertValues = extracted.map(v => [
                templateId,
                v.name,
                v.componentType,
                v.position
            ]);
            await pool.query(
                'INSERT INTO whatsapp_template_variables (template_id, variable_name, component_type, variable_position) VALUES ?',
                [insertValues]
            );
        }

        // 3. Cache variables JSON array inside whatsapp_templates
        const varNames = [...new Set(extracted.map(v => v.name))];
        await pool.query(
            'UPDATE whatsapp_templates SET variables = ? WHERE id = ?',
            [JSON.stringify(varNames), templateId]
        );
    } catch (err) {
        console.error(`Error processing variables for template ${templateId}:`, err.message);
    }
}

const isKnownWfadmPhoneNumber = async (phoneId) => {
    if (!phoneId) return false;
    if (phoneId === process.env.PHONE_NUMBER_ID) return true;
    
    try {
        const [configs] = await pool.query('SELECT 1 FROM whatsapp_configs WHERE phone_number_id = ? LIMIT 1', [phoneId]);
        if (configs.length > 0) return true;

        const [details] = await pool.query('SELECT 1 FROM whatsapp_phone_details WHERE phone_number_id = ? LIMIT 1', [phoneId]);
        return details.length > 0;
    } catch (err) {
        console.error('[WhatsApp Service] Phone ID lookup failed:', err.message);
        throw err; // Propagate connection/query errors
    }
};

const downloadAndSaveWhatsAppAudio = async (mediaId, phoneId) => {
    if (!mediaId) return null;

    try {
        let token = process.env.META_ACCESS_TOKEN;
        if (phoneId) {
            const [[config]] = await pool.query(
                'SELECT access_token FROM whatsapp_configs WHERE phone_number_id = ? AND is_active = 1 LIMIT 1',
                [phoneId]
            );
            if (config?.access_token) {
                token = decrypt(config.access_token);
            }
        }
        if (!token) {
            const resolved = await resolveWhatsAppConfig(null);
            token = resolved.token;
        }

        if (!token) {
            console.warn('[WhatsApp Media] Missing access token for downloading audio media ID:', mediaId);
            return null;
        }

        // Step 1: Get media URL from Meta Graph API
        const mediaRes = await axios.get(`https://graph.facebook.com/v21.0/${mediaId}`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const downloadUrl = mediaRes.data?.url;
        const mimeType = mediaRes.data?.mime_type || 'audio/ogg';

        if (!downloadUrl) {
            console.warn(`[WhatsApp Media] Could not retrieve download URL for mediaId: ${mediaId}`);
            return null;
        }

        let ext = 'ogg';
        if (mimeType.includes('mp3') || mimeType.includes('mpeg')) ext = 'mp3';
        else if (mimeType.includes('mp4') || mimeType.includes('m4a')) ext = 'm4a';
        else if (mimeType.includes('wav')) ext = 'wav';

        const uploadDir = path.join(__dirname, '..', '..', 'uploads', 'whatsapp_media');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        const fileName = `audio_${mediaId}.${ext}`;
        const filePath = path.join(uploadDir, fileName);
        const relativeUrl = `/uploads/whatsapp_media/${fileName}`;

        if (fs.existsSync(filePath)) {
            return relativeUrl;
        }

        // Step 2: Download binary stream from Meta CDN
        const fileRes = await axios.get(downloadUrl, {
            headers: {
                Authorization: `Bearer ${token}`,
                'User-Agent': 'curl/7.64.1'
            },
            responseType: 'arraybuffer'
        });

        fs.writeFileSync(filePath, Buffer.from(fileRes.data));
        console.log(`[WhatsApp Media] Successfully downloaded and saved audio file to ${filePath} (${fileRes.data.length} bytes)`);

        return relativeUrl;
    } catch (err) {
        console.error(`[WhatsApp Media] Failed to download audio media ID ${mediaId}:`, err.message);
        return null;
    }
};

module.exports = {
    resolveWhatsAppConfig,
    getWabaDetails,
    getTemplates,
    logSentMessage,
    processAndSaveTemplateVariables,
    isKnownWfadmPhoneNumber,
    downloadAndSaveWhatsAppAudio
};
