const cron = require('node-cron');
const axios = require('axios');
const { pool } = require('../config/db');
const campaignsService = require('./whatsapp-campaigns.service');
const { cleanPhoneNumber } = require('./dailyTaskReminder.service');
const { decrypt } = require('../utils/crypto');

/**
 * Format a 7-day Date range into compact string (e.g. "02-09 Oct" or "26 Sep - 03 Oct")
 * Keeping it strictly compact (9-13 chars) to stay safely under Meta's 1024-character body limit.
 */
function formatDateRangeCompact(startObj, endObj) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const d1 = String(startObj.getDate()).padStart(2, '0');
    const m1 = months[startObj.getMonth()];
    const d2 = String(endObj.getDate()).padStart(2, '0');
    const m2 = months[endObj.getMonth()];
    if (m1 === m2) {
        return `${d1}-${d2} ${m1}`;
    }
    return `${d1} ${m1} - ${d2} ${m2}`;
}

/**
 * Clean numeric string / number into formatted string.
 * Formats numbers >= 10,000 compactly (e.g. 15k, 1.2M) to conserve character budget.
 */
function formatNum(val, decimals = 0) {
    const num = parseFloat(val || 0);
    if (isNaN(num)) return '0';
    if (num >= 1000000) return (num / 1000000).toFixed(1).replace('.0', '') + 'M';
    if (num >= 10000) return Math.round(num / 1000) + 'k';
    if (decimals > 0) {
        return num.toFixed(decimals);
    }
    return Math.round(num).toString();
}

/**
 * Ensures template parameter string fits within Meta's 1024 character limit.
 * Raw template body text without parameters is exactly 900 characters.
 * Maximum allowable parameter budget is 124 chars (1024 - 900).
 * This function enforces a safety budget of 118 characters (total body <= 1018).
 */
function ensureMetaCharacterBudget(parameters) {
    const FIXED_BODY_LENGTH = 900;
    const MAX_ALLOWED_BODY_LENGTH = 1018; // 6 chars buffer below 1024 limit
    const MAX_PARAM_BUDGET = MAX_ALLOWED_BODY_LENGTH - FIXED_BODY_LENGTH; // 118 chars

    let sanitized = parameters.map(p => (p === null || p === undefined) ? '0' : String(p));
    let totalParamLen = sanitized.reduce((sum, p) => sum + p.length, 0);

    if (totalParamLen <= MAX_PARAM_BUDGET) {
        return sanitized;
    }

    console.warn(`[Weekly Business Report] Parameter length (${totalParamLen}) exceeds safe budget (${MAX_PARAM_BUDGET}). Auto-compacting...`);

    // Pass 1: Compact recipient name (index 0) to max 6 chars
    sanitized[0] = sanitized[0].trim().split(' ')[0].substring(0, 6);

    // Pass 2: Compact account names (index 12, 17, 26) to max 4 chars
    sanitized[12] = sanitized[12].substring(0, 4);
    sanitized[17] = sanitized[17].substring(0, 4);
    sanitized[26] = sanitized[26].substring(0, 4);

    // Pass 3: Compact date range (index 1) to max 9 chars
    if (sanitized[1].length > 9) {
        sanitized[1] = sanitized[1].replace(/\s+/g, '').substring(0, 9);
    }

    totalParamLen = sanitized.reduce((sum, p) => sum + p.length, 0);
    if (totalParamLen <= MAX_PARAM_BUDGET) {
        return sanitized;
    }

    // Pass 4: Compact numbers >= 1000 into 'k' notation
    for (let i = 2; i < sanitized.length; i++) {
        if (i === 12 || i === 17 || i === 26) continue;
        const num = parseFloat(sanitized[i]);
        if (!isNaN(num) && num >= 1000) {
            sanitized[i] = Math.round(num / 1000) + 'k';
        }
    }

    totalParamLen = sanitized.reduce((sum, p) => sum + p.length, 0);
    if (totalParamLen <= MAX_PARAM_BUDGET) {
        return sanitized;
    }

    // Pass 5: Safety trim if extreme numbers persist
    for (let i = sanitized.length - 1; i >= 0 && totalParamLen > MAX_PARAM_BUDGET; i--) {
        if (sanitized[i].length > 3) {
            const diff = totalParamLen - MAX_PARAM_BUDGET;
            const trimAmount = Math.min(sanitized[i].length - 2, diff);
            sanitized[i] = sanitized[i].substring(0, sanitized[i].length - trimAmount);
            totalParamLen -= trimAmount;
        }
    }

    return sanitized;
}

/**
 * Gathers weekly and monthly performance metrics across WhatsApp, Meta Ads, and Google Ads.
 */
async function getWeeklyReportMetrics() {
    const now = new Date();
    
    // 7-day Weekly Period (e.g. 7 days ago to today)
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startWeeklyStr = sevenDaysAgo.toISOString().split('T')[0];
    const endWeeklyStr = now.toISOString().split('T')[0];
    const dateRangeLabel = formatDateRangeCompact(sevenDaysAgo, now);

    // Monthly Period (1st of current month to today)
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const startMonthlyStr = monthStart.toISOString().split('T')[0];

    // ==========================================
    // 1. WHATSAPP METRICS
    // ==========================================
    // Weekly Spend
    const [[waWeeklySpendRow]] = await pool.query(
        `SELECT SUM(cost) AS total_spend 
         FROM whatsapp_waba_pricing_analytics 
         WHERE DATE(FROM_UNIXTIME(start_time)) BETWEEN ? AND ?`,
        [startWeeklyStr, endWeeklyStr]
    );
    const waWeeklySpend = parseFloat(waWeeklySpendRow?.total_spend || 0);

    // Weekly Message Sent, Delivered, Failed, Replies
    const [[waWeeklyMsgRow]] = await pool.query(
        `SELECT 
            COUNT(IF(status IN ('sent', 'delivered', 'read'), 1, NULL)) AS sent_count,
            COUNT(IF(status IN ('delivered', 'read'), 1, NULL)) AS delivered_count,
            COUNT(IF(status = 'failed', 1, NULL)) AS failed_count,
            COUNT(IF(direction = 'inbound', 1, NULL)) AS replies_count
         FROM whatsapp_message_logs
         WHERE DATE(sent_at) BETWEEN ? AND ?`,
        [startWeeklyStr, endWeeklyStr]
    );
    const waWeeklySent = parseInt(waWeeklyMsgRow?.sent_count || 0);
    const waWeeklyDelivered = parseInt(waWeeklyMsgRow?.delivered_count || 0);
    const waWeeklyFailed = parseInt(waWeeklyMsgRow?.failed_count || 0);
    const waWeeklyReplies = parseInt(waWeeklyMsgRow?.replies_count || 0);

    // Overall WhatsApp Summary
    const [[waOverallMsgRow]] = await pool.query(
        `SELECT 
            COUNT(IF(status IN ('sent', 'delivered', 'read'), 1, NULL)) AS sent_count,
            COUNT(IF(status IN ('delivered', 'read'), 1, NULL)) AS delivered_count
         FROM whatsapp_message_logs`
    );
    const waOverallSent = parseInt(waOverallMsgRow?.sent_count || 0);
    const waOverallDelivered = parseInt(waOverallMsgRow?.delivered_count || 0);

    const [[waOverallSpendRow]] = await pool.query('SELECT SUM(cost) AS total_spend FROM whatsapp_waba_pricing_analytics');
    const waOverallSpend = parseFloat(waOverallSpendRow?.total_spend || 0);

    const [[waPaidRow]] = await pool.query('SELECT SUM(amount) AS total_paid FROM whatsapp_waba_payment_history');
    const waPaidAmount = parseFloat(waPaidRow?.total_paid || 0);
    const waNetPaid = waPaidAmount - (waPaidAmount * 0.18);
    const waDueAmount = Math.max(0, waOverallSpend - waNetPaid);

    // ==========================================
    // 2. META ADS METRICS (LIVE GRAPH API + DB FALLBACK)
    // ==========================================
    const axios = require('axios');
    
    function extractLeads(actionsArr) {
        if (!Array.isArray(actionsArr)) return 0;
        const leadAction = actionsArr.find(a => 
            a.action_type === 'lead' || 
            a.action_type === 'onsite_conversion.lead_grouped' || 
            a.action_type === 'offsite_complete_registration_add_meta_leads'
        );
        return leadAction ? parseInt(leadAction.value || 0) : 0;
    }

    const [metaConfigs] = await pool.query('SELECT id, access_token FROM meta_configs WHERE is_active = 1');
    const accountMetricsMap = {};

    for (const cfg of metaConfigs) {
        const token = decrypt(cfg.access_token);
        if (!token) continue;

        const [accs] = await pool.query(
            'SELECT id, name, amount_spent FROM meta_ad_accounts WHERE config_id = ? AND amount_spent > 0 ORDER BY amount_spent DESC',
            [cfg.id]
        );

        for (const acc of accs) {
            if (accountMetricsMap[acc.id]) continue;

            let weeklyData = { spend: 0, impressions: 0, clicks: 0, leads: 0 };
            let monthlyData = { spend: 0, impressions: 0, clicks: 0, leads: 0 };

            // Fetch last_7d live insights
            try {
                const url7d = `https://graph.facebook.com/v24.0/${acc.id}/insights?date_preset=last_7d&fields=spend,impressions,clicks,actions&access_token=${token}`;
                const res7d = await axios.get(url7d);
                if (res7d.data?.data?.[0]) {
                    const d = res7d.data.data[0];
                    weeklyData = {
                        spend: parseFloat(d.spend || 0),
                        impressions: parseInt(d.impressions || 0),
                        clicks: parseInt(d.clicks || 0),
                        leads: extractLeads(d.actions)
                    };
                }
            } catch (e) {
                console.error(`Failed live 7d insights for Meta acc ${acc.id}:`, e.message);
            }

            // Fetch this_month live insights
            try {
                const urlMonth = `https://graph.facebook.com/v24.0/${acc.id}/insights?date_preset=this_month&fields=spend,impressions,clicks,actions&access_token=${token}`;
                const resMonth = await axios.get(urlMonth);
                if (resMonth.data?.data?.[0]) {
                    const d = resMonth.data.data[0];
                    monthlyData = {
                        spend: parseFloat(d.spend || 0),
                        impressions: parseInt(d.impressions || 0),
                        clicks: parseInt(d.clicks || 0),
                        leads: extractLeads(d.actions)
                    };
                }
            } catch (e) {
                console.error(`Failed live month insights for Meta acc ${acc.id}:`, e.message);
            }

            if (weeklyData.spend > 0 || monthlyData.spend > 0 || parseFloat(acc.amount_spent) > 0) {
                accountMetricsMap[acc.id] = {
                    id: acc.id,
                    name: acc.name.replace(/\(Read-Only\)/gi, '').trim(),
                    weekly: weeklyData,
                    monthly: monthlyData
                };
            }
        }
    }

    const activeMetaAccountsList = Object.values(accountMetricsMap).sort((a, b) => b.weekly.spend - a.weekly.spend);

    const metaAcc1Obj = activeMetaAccountsList[0] || { name: 'N/A', weekly: { spend: 0, leads: 0, impressions: 0, clicks: 0 } };
    const metaAcc2Obj = activeMetaAccountsList[1] || { name: 'N/A', weekly: { spend: 0, leads: 0, impressions: 0, clicks: 0 } };

    const getCleanAccName = (rawName, fallback) => {
        if (!rawName) return fallback;
        const trimmed = String(rawName).trim();
        // If rawName is a numeric Meta Ad Account ID (e.g. "1170953674"), use concise alias like 'WF-1' to save characters
        if (/^\d+$/.test(trimmed)) return fallback;
        return trimmed.length > 5 ? trimmed.substring(0, 5) : trimmed;
    };

    const acc1Name = getCleanAccName(metaAcc1Obj.name, 'WF-1');
    const acc1Spend = metaAcc1Obj.weekly.spend;
    const acc1Leads = metaAcc1Obj.weekly.leads;
    const acc1Impressions = metaAcc1Obj.weekly.impressions;
    const acc1Clicks = metaAcc1Obj.weekly.clicks;

    const acc2Name = getCleanAccName(metaAcc2Obj.name, 'WF-2');
    const acc2Spend = metaAcc2Obj.weekly.spend;
    const acc2Leads = metaAcc2Obj.weekly.leads;
    const acc2Impressions = metaAcc2Obj.weekly.impressions;
    const acc2Clicks = metaAcc2Obj.weekly.clicks;

    const metaMonthSpend = activeMetaAccountsList.reduce((sum, a) => sum + a.monthly.spend, 0);
    const metaMonthLeads = activeMetaAccountsList.reduce((sum, a) => sum + a.monthly.leads, 0);
    const metaMonthClicks = activeMetaAccountsList.reduce((sum, a) => sum + a.monthly.clicks, 0);
    const metaMonthImpressions = activeMetaAccountsList.reduce((sum, a) => sum + a.monthly.impressions, 0);

    // ==========================================
    // 3. GOOGLE ADS METRICS
    // ==========================================
    const googleAccountName = 'G-Ads';
    
    // Google Weekly
    const [[googleWeeklyTrend]] = await pool.query(
        `SELECT SUM(spend) AS spend, SUM(impressions) AS impressions, SUM(clicks) AS clicks, SUM(conversions) AS conversions 
         FROM google_insights_trend 
         WHERE date_start BETWEEN ? AND ?`,
        [startWeeklyStr, endWeeklyStr]
    );
    const googleWeeklySpend = parseFloat(googleWeeklyTrend?.spend || 0);
    const googleWeeklyImpressions = parseInt(googleWeeklyTrend?.impressions || 0);
    const googleWeeklyClicks = parseInt(googleWeeklyTrend?.clicks || 0);
    
    const [[googleWeeklyLeadsRow]] = await pool.query(
        `SELECT COUNT(*) AS leads 
         FROM google_leads 
         WHERE DATE(submitted_at) BETWEEN ? AND ?`,
        [startWeeklyStr, endWeeklyStr]
    );
    const googleWeeklyLeads = parseInt(googleWeeklyLeadsRow?.leads || 0) || Math.round(parseFloat(googleWeeklyTrend?.conversions || 0));

    // Google Monthly
    const [[googleMonthTrend]] = await pool.query(
        `SELECT SUM(spend) AS spend, SUM(impressions) AS impressions, SUM(clicks) AS clicks, SUM(conversions) AS conversions 
         FROM google_insights_trend 
         WHERE date_start BETWEEN ? AND ?`,
        [startMonthlyStr, endWeeklyStr]
    );
    const googleMonthSpend = parseFloat(googleMonthTrend?.spend || 0);
    const googleMonthImpressions = parseInt(googleMonthTrend?.impressions || 0);
    const googleMonthClicks = parseInt(googleMonthTrend?.clicks || 0);

    const [[googleMonthLeadsRow]] = await pool.query(
        `SELECT COUNT(*) AS leads 
         FROM google_leads 
         WHERE DATE(submitted_at) BETWEEN ? AND ?`,
        [startMonthlyStr, endWeeklyStr]
    );
    const googleMonthLeads = parseInt(googleMonthLeadsRow?.leads || 0) || Math.round(parseFloat(googleMonthTrend?.conversions || 0));

    return {
        dateRangeLabel,
        waWeeklySpend: formatNum(waWeeklySpend, 0),
        waWeeklySent: formatNum(waWeeklySent),
        waWeeklyDelivered: formatNum(waWeeklyDelivered),
        waWeeklyFailed: formatNum(waWeeklyFailed),
        waWeeklyReplies: formatNum(waWeeklyReplies),

        waOverallSent: formatNum(waOverallSent),
        waOverallDelivered: formatNum(waOverallDelivered),
        waOverallSpend: formatNum(waOverallSpend, 0),
        waPaidAmount: formatNum(waPaidAmount, 0),
        waDueAmount: formatNum(waDueAmount, 0),

        acc1Name,
        acc1Spend: formatNum(acc1Spend, 0),
        acc1Leads: formatNum(acc1Leads),
        acc1Impressions: formatNum(acc1Impressions),
        acc1Clicks: formatNum(acc1Clicks),

        acc2Name,
        acc2Spend: formatNum(acc2Spend, 0),
        acc2Leads: formatNum(acc2Leads),
        acc2Impressions: formatNum(acc2Impressions),
        acc2Clicks: formatNum(acc2Clicks),

        metaMonthSpend: formatNum(metaMonthSpend, 0),
        metaMonthLeads: formatNum(metaMonthLeads),
        metaMonthClicks: formatNum(metaMonthClicks),
        metaMonthImpressions: formatNum(metaMonthImpressions),

        googleAccountName,
        googleWeeklySpend: formatNum(googleWeeklySpend, 0),
        googleWeeklyLeads: formatNum(googleWeeklyLeads),
        googleWeeklyImpressions: formatNum(googleWeeklyImpressions),
        googleWeeklyClicks: formatNum(googleWeeklyClicks),

        googleMonthSpend: formatNum(googleMonthSpend, 0),
        googleMonthLeads: formatNum(googleMonthLeads),
        googleMonthClicks: formatNum(googleMonthClicks),
        googleMonthImpressions: formatNum(googleMonthImpressions)
    };
}

/**
 * Resolves the Boss / Admin mobile number from ENV or DB.
 */
async function resolveAdminPhoneNumber() {
    let envPhone = process.env.ADMIN_WHATSAPP_NUMBER || process.env.BOSS_WHATSAPP_NUMBER;
    if (envPhone) {
        return { name: 'Admin', phone: cleanPhoneNumber(envPhone) };
    }

    // Lookup active user with admin role
    const [[adminUser]] = await pool.query(
        `SELECT username, phone FROM users 
         WHERE role = 'admin' AND status = 'active' AND phone IS NOT NULL AND phone != '' 
         LIMIT 1`
    );

    if (adminUser && adminUser.phone) {
        return { name: adminUser.username || 'Admin', phone: cleanPhoneNumber(adminUser.phone) };
    }

    // Fallback: any active user with valid phone
    const [[anyUser]] = await pool.query(
        `SELECT username, phone FROM users 
         WHERE status = 'active' AND phone IS NOT NULL AND phone != '' 
         ORDER BY id ASC LIMIT 1`
    );

    if (anyUser && anyUser.phone) {
        return { name: anyUser.username || 'Admin', phone: cleanPhoneNumber(anyUser.phone) };
    }

    return { name: 'Admin', phone: null };
}

/**
 * Compiles weekly performance metrics and dispatches WhatsApp template message to Admin/Boss.
 */
async function sendWeeklyBusinessReport(overridePhone = null) {
    const todayStr = new Date().toISOString().split('T')[0];
    console.log(`\n[Weekly Business Report] Generating report for Date: ${todayStr}...`);

    try {
        let recipientName = 'Admin';
        let targetPhone = overridePhone ? cleanPhoneNumber(overridePhone) : null;

        if (!targetPhone) {
            const adminInfo = await resolveAdminPhoneNumber();
            recipientName = (adminInfo.name || 'Admin').trim().split(' ')[0].substring(0, 8);
            targetPhone = adminInfo.phone;
        } else {
            recipientName = recipientName.trim().split(' ')[0].substring(0, 8);
        }

        if (!targetPhone) {
            throw new Error('No valid Boss/Admin mobile number found. Please set ADMIN_WHATSAPP_NUMBER in .env or update Admin phone in profile.');
        }

        // Fetch template 'weekly_business_report' from DB
        let [[templateObj]] = await pool.query(
            'SELECT id, name, language FROM whatsapp_templates WHERE name = "weekly_business_report" LIMIT 1'
        );

        if (!templateObj) {
            console.warn('[Weekly Business Report] Template "weekly_business_report" not found in DB. Auto-syncing from Meta...');
            const { getTemplates } = require('./whatsapp.service');
            await getTemplates(true);
            const [[syncedTmpl]] = await pool.query(
                'SELECT id, name, language FROM whatsapp_templates WHERE name = "weekly_business_report" LIMIT 1'
            );
            templateObj = syncedTmpl;
        }

        if (!templateObj) {
            throw new Error('Template "weekly_business_report" is not available on Meta WhatsApp Account.');
        }

        // Check/Create Default Contact List for campaign tracking
        let [[defaultList]] = await pool.query('SELECT id FROM whatsapp_contact_lists WHERE name = "Weekly Business Reports List" LIMIT 1');
        let defaultListId;
        if (!defaultList) {
            const [insertRes] = await pool.query('INSERT INTO whatsapp_contact_lists (name) VALUES ("Weekly Business Reports List")');
            defaultListId = insertRes.insertId;
        } else {
            defaultListId = defaultList.id;
        }

        // Gather all performance metrics
        const metrics = await getWeeklyReportMetrics();

        // Construct 35 parameters payload
        const rawParameters = [
            recipientName,                // {{1}}
            metrics.dateRangeLabel,       // {{2}}
            metrics.waWeeklySpend,        // {{3}}
            metrics.waWeeklySent,         // {{4}}
            metrics.waWeeklyDelivered,    // {{5}}
            metrics.waWeeklyFailed,       // {{6}}
            metrics.waWeeklyReplies,      // {{7}}
            metrics.waOverallSent,        // {{8}}
            metrics.waOverallDelivered,   // {{9}}
            metrics.waOverallSpend,       // {{10}}
            metrics.waPaidAmount,         // {{11}}
            metrics.waDueAmount,          // {{12}}
            metrics.acc1Name,             // {{13}}
            metrics.acc1Spend,            // {{14}}
            metrics.acc1Leads,            // {{15}}
            metrics.acc1Impressions,      // {{16}}
            metrics.acc1Clicks,           // {{17}}
            metrics.acc2Name,             // {{18}}
            metrics.acc2Spend,            // {{19}}
            metrics.acc2Leads,            // {{20}}
            metrics.acc2Impressions,      // {{21}}
            metrics.acc2Clicks,           // {{22}}
            metrics.metaMonthSpend,       // {{23}}
            metrics.metaMonthLeads,       // {{24}}
            metrics.metaMonthClicks,      // {{25}}
            metrics.metaMonthImpressions, // {{26}}
            metrics.googleAccountName,    // {{27}}
            metrics.googleWeeklySpend,    // {{28}}
            metrics.googleWeeklyLeads,    // {{29}}
            metrics.googleWeeklyImpressions, // {{30}}
            metrics.googleWeeklyClicks,   // {{31}}
            metrics.googleMonthSpend,     // {{32}}
            metrics.googleMonthLeads,     // {{33}}
            metrics.googleMonthClicks,    // {{34}}
            metrics.googleMonthImpressions // {{35}}
        ];

        // Guarantee parameters strictly fit Meta's 1024-character body limit
        const parameters = ensureMetaCharacterBudget(rawParameters);
        const renderedBodyLength = 900 + parameters.reduce((sum, p) => sum + String(p).length, 0);
        console.log(`[Weekly Business Report] Rendered template body length: ${renderedBodyLength} / 1024 characters.`);

        const campaignName = `Weekly Business Report - ${recipientName} - ${todayStr}`;
        const recipients = [
            {
                number: targetPhone,
                parameters
            }
        ];

        const campaignRes = await campaignsService.createCampaign({
            configId: 0,
            name: campaignName,
            templateId: templateObj.id,
            contactListId: defaultListId,
            campaignType: 'broadcast',
            status: 'draft',
            recipients
        });

        // Direct instant dispatch via Meta Graph API for immediate delivery
        try {
            const { resolveWhatsAppConfig, logSentMessage } = require('./whatsapp.service');
            const { phoneId, token } = await resolveWhatsAppConfig(0);

            const payload = {
                messaging_product: 'whatsapp',
                to: targetPhone,
                type: 'template',
                template: {
                    name: 'weekly_business_report',
                    language: { code: 'en' },
                    components: [
                        {
                            type: 'body',
                            parameters: parameters.map(p => ({ type: 'text', text: String(p) }))
                        }
                    ]
                }
            };

            const response = await axios.post(`https://graph.facebook.com/v24.0/${phoneId}/messages`, payload, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            const messageId = response.data?.messages?.[0]?.id;

            if (messageId) {
                await pool.query(
                    `UPDATE whatsapp_campaign_recipients 
                     SET status = "sent", message_id = ?, error_message = NULL, sent_at = CURRENT_TIMESTAMP 
                     WHERE campaign_id = ? AND phone = ?`,
                    [messageId, campaignRes.campaignId, targetPhone]
                );
                await pool.query('UPDATE whatsapp_campaigns SET status = "completed" WHERE id = ?', [campaignRes.campaignId]);
                await logSentMessage(phoneId, targetPhone, 'weekly_business_report', 'sent', messageId, null).catch(() => {});
                console.log(`✅ [Weekly Business Report] WhatsApp report INSTANTLY DELIVERED to "${recipientName}" (${targetPhone}). Message ID: ${messageId}`);
            }
        } catch (directErr) {
            const errData = directErr.response?.data || directErr.message;
            console.error('[Weekly Business Report Direct Send Error]:', errData);
            await pool.query(
                `UPDATE whatsapp_campaign_recipients 
                 SET status = "failed", error_message = ? 
                 WHERE campaign_id = ? AND phone = ?`,
                [JSON.stringify(errData), campaignRes.campaignId, targetPhone]
            ).catch(() => {});
            await pool.query('UPDATE whatsapp_campaigns SET status = "failed" WHERE id = ?', [campaignRes.campaignId]).catch(() => {});
            throw new Error(`Direct send failed: ${directErr.response?.data?.error?.message || directErr.message}`);
        }

        return {
            success: true,
            date: todayStr,
            recipientName,
            recipientPhone: targetPhone,
            campaignId: campaignRes.campaignId,
            metrics
        };

    } catch (err) {
        console.error('[Weekly Business Report Error] Failed to execute sendWeeklyBusinessReport:', err.message);
        throw err;
    }
}

/**
 * Initializes Cron Job scheduled for every Saturday at 08:30 PM (20:30 IST)
 * Cron Expression: '30 20 * * 6'
 */
function initWeeklyBusinessReportCron() {
    // Schedule cron for 08:30 PM IST on Saturdays
    cron.schedule('30 20 * * 6', async () => {
        console.log('⏰ [Cron Job Triggered] Weekly Business Report Saturday 08:30 PM execution starting...');
        try {
            await sendWeeklyBusinessReport();
        } catch (err) {
            console.error('❌ [Cron Job Error] Failed to send Saturday 08:30 PM Weekly Business Report:', err.message);
        }
    });

    console.log('✓ Weekly Business Report Saturday 08:30 PM Cron Job initialized (Schedule: 30 20 * * 6).');
}

module.exports = {
    getWeeklyReportMetrics,
    resolveAdminPhoneNumber,
    sendWeeklyBusinessReport,
    initWeeklyBusinessReportCron
};
