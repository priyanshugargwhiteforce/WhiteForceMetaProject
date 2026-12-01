# White Force Manager – WhatsApp API (v1)

Use WhatsApp through White Force Manager **without a Meta access token**. You call this API with an **API Key** and an **API Secret**. The server calls Meta for you with its own stored token, which is never returned to you.

- **Base URL:** `https://wfadmanager.astro-buddy.in/api/v1`
- **API Key:** `wfk_…` (public identifier)
- **API Secret:** `wfs_…` (keep private: use it only on your server, never in a browser or mobile app, and never send it in a request)

Your White Force admin creates keys in **Settings → API Keys**. Each key is limited to specific WhatsApp numbers, is either read-only or read + write, and can be restricted to IP addresses or given an expiry date.

---

## 1. Authentication (HMAC request signing)

Every request needs these four headers:

| Header | Value |
|---|---|
| `X-WF-Key` | Your API Key |
| `X-WF-Timestamp` | Current Unix time in **seconds**. Must be within ±5 minutes of server time |
| `X-WF-Nonce` | A new random string for **every** request: 16–64 characters from `A-Z a-z 0-9 _ -` |
| `X-WF-Signature` | Lowercase hex HMAC-SHA256 of the string below, using your API Secret as the key |

```
stringToSign = TIMESTAMP + "\n" + NONCE + "\n" + METHOD + "\n" + PATH_WITH_QUERY + "\n" + SHA256_HEX(BODY)
```

- `METHOD`: uppercase, `GET` or `POST`.
- `PATH_WITH_QUERY`: exactly what you request, starting at `/api/v1`. Example: `/api/v1/whatsapp/2/graph/waba/message_templates?limit=10`.
- `BODY`: the exact JSON bytes you send. Use an empty string for GET. The SHA-256 of an empty string is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`.
- Send POST bodies with the header `Content-Type: application/json`.

A request is rejected if it is unsigned, if the signature is wrong, if the body was changed, if it is older than 5 minutes, or if it reuses a nonce.

### Ready-made Node.js client

Use `wf-whatsapp-client.js` (Node 18+, no dependencies):

```js
const WfWhatsApp = require('./wf-whatsapp-client');
const wa = new WfWhatsApp({
  baseUrl: 'https://wfadmanager.astro-buddy.in/api/v1',
  apiKey: process.env.WF_API_KEY,
  apiSecret: process.env.WF_API_SECRET
});

const { numbers } = await wa.listNumbers();         // which WhatsApp numbers this key may use
const configId = numbers[0].config_id;
await wa.sendText(configId, '919876543210', 'Hello from our app');
await wa.sendTemplate(configId, '919876543210', 'hello_world', 'en_US');
// optional tracking for White Force logs (never sent to Meta)
await wa.sendText(configId, '919876543210', 'Your invoice is ready', { source_app: 'billing', reference_id: 'INV-45' });
const templates = await wa.getTemplates(configId, { limit: '20' });
```

### Signing in other languages (PHP example)

```php
$ts = (string) time();
$nonce = bin2hex(random_bytes(16));
$path = '/api/v1/whatsapp/numbers';
$body = '';
$toSign = "$ts\n$nonce\nGET\n$path\n" . hash('sha256', $body);
$sig = hash_hmac('sha256', $toSign, $apiSecret);
// Headers: X-WF-Key: $apiKey, X-WF-Timestamp: $ts, X-WF-Nonce: $nonce, X-WF-Signature: $sig
```

---

## 2. Endpoints

`{config_id}` is a WhatsApp number from `GET /whatsapp/numbers`. In `graph/…` paths, `phone` means that number's Phone Number ID and `waba` means its WhatsApp Business Account ID. You can also use the real IDs.

| Method | Path | Key needed | Meta call |
|---|---|---|---|
| GET | `/whatsapp/numbers` | any | Lists the numbers this key may use |
| GET | `/whatsapp/{config_id}/graph/phone` | read | `GET /{phone-number-id}` |
| POST | `/whatsapp/{config_id}/graph/phone/messages` | **write** | `POST /{phone-number-id}/messages`: send messages |
| GET | `/whatsapp/{config_id}/graph/phone/whatsapp_business_profile` | read | Business profile |
| POST | `/whatsapp/{config_id}/graph/phone/whatsapp_business_profile` | **write** | Update the business profile |
| GET | `/whatsapp/{config_id}/graph/waba` | read | `GET /{waba-id}` (for example `?fields=analytics…`) |
| GET | `/whatsapp/{config_id}/graph/waba/phone_numbers` | read | Phone numbers of the WABA |
| GET | `/whatsapp/{config_id}/graph/waba/message_templates` | read | List templates |
| POST | `/whatsapp/{config_id}/graph/waba/message_templates` | **write** | Create a template |
| GET | `/whatsapp/{config_id}/media/{media_id}` | read | Media info (mime type, size) |
| GET | `/whatsapp/{config_id}/media/{media_id}/download` | read | Downloads the media file |

The request body of POST calls is sent to Meta unchanged (except `wf_tracking`, see below). Use the normal [WhatsApp Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api) format; `messaging_product: "whatsapp"` is required for messages.

### Message history is saved automatically

Every message sent through `POST …/graph/phone/messages` is saved in White Force Manager: message log, CRM contact and activity. Delivery and read statuses and customer replies are then linked to it automatically. You do not need a separate tracking call.

To tag a message with your own IDs, add an optional `wf_tracking` object to the body. It is removed before the message goes to Meta:

```json
{
  "messaging_product": "whatsapp",
  "to": "919876543210",
  "type": "template",
  "template": { "name": "payment_reminder", "language": { "code": "en" } },
  "wf_tracking": {
    "source_app": "payroll_system",
    "source_user_id": "U-102",
    "source_user_name": "Ravi",
    "reference_id": "INV-2026-0045",
    "recipient_name": "Amit Sharma"
  }
}
```

All fields are optional. `source_app` may use `A-Z a-z 0-9 _ . -` (max 50 characters). If it is missing, `api_<your key name>` is used.

**Allowed query parameters:** `fields, limit, after, before, since, until, name, status, category, language, content, name_or_content, granularity, start, end, metric_types, template_ids, summary`. Any other query parameter is rejected, including `access_token`.

**Never allowed:** webhook or `subscribed_apps` changes, number registration or deregistration, verification codes, two-step PIN, DELETE requests, and any number or account not assigned to your key.

---

## 3. Responses

Success:

```json
{ "success": true, "data": { "...": "Meta's response" } }
```

Error:

```json
{ "success": false, "error": { "code": "read_only_key", "message": "This API key is read-only." } }
```

| HTTP | `error.code` | Meaning |
|---|---|---|
| 401 | `missing_auth_headers`, `invalid_credentials`, `timestamp_out_of_range`, `invalid_nonce`, `replayed_request` | Signing problem |
| 403 | `key_revoked`, `key_expired`, `ip_not_allowed`, `config_not_allowed`, `config_inactive`, `read_only_key`, `path_not_allowed` | Not permitted. `config_inactive` means the admin has temporarily switched that number off |
| 400 | `query_not_allowed`, `invalid_body`, `invalid_media_id`, or `meta_error` | Bad request. `meta_error` also includes `meta_code`, `meta_subcode` and `type` |
| 429 | `rate_limited`, `too_many_failed_attempts` | Slow down: 120 requests per minute per key. 20 failed logins from one IP blocks that IP for 10 minutes |
| 502 | `meta_unreachable`, `media_unavailable` | Meta could not be reached. Retry later |

---

## 4. Security checklist for integrators

1. Store the API Secret in a server-side secret store or environment variable. Never commit it or ship it to browsers or apps.
2. Generate a new nonce for every request and keep your server clock in sync (NTP).
3. Use HTTPS only.
4. If the secret may have leaked, ask the White Force admin to **rotate** it (the old secret stops working at once) or **revoke** the key.
5. Ask the admin to restrict the key to your server's IP addresses.
