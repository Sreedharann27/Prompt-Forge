# Security review: authentication and request handling

## Executive summary

Based on the repository source inspected, Prompt-Forge is a serverless AI application with server-side provider credentials. It does not currently show an application-level end-user authentication and authorization system.

This is not necessarily a defect for a public, stateless tool. It becomes a material design gap if the product is expected to provide user accounts, private data, billing, saved server-side projects, or user-specific access policies.

## Findings

### 1. No app-level user identity in inspected source

**Observation:** No login/registration flow, password handling, user identity store, OAuth implementation, app-issued JWT, refresh-token lifecycle, or bearer-token verification was found in the inspected files.

**Impact:** The application cannot reliably distinguish one visitor from another for authorization or per-user quotas based on the inspected code.

**Recommendation:** If accounts or private resources are introduced, use a maintained identity provider or managed authentication service. Verify sessions/tokens inside every protected server function and enforce resource ownership server-side.

### 2. Provider secrets are configured server-side

**Observation:** The functions read environment values using `Netlify.env.get(k) ?? process.env[k]`. Anthropic-backed functions check `ANTHROPIC_BASE_URL` or `ANTHROPIC_API_KEY`; the optional Gemini capability checks `GOOGLE_GEMINI_BASE_URL` or `GEMINI_API_KEY`.

**Positive boundary:** The inspected browser request helper sends JSON to the API and does not attach provider credentials.

**Recommendation:** Keep provider secrets only in deployment secret storage. Rotate any key that has ever been committed, pasted into an issue, exposed in a browser bundle, or included in logs. Restrict access to production environment variables and use separate keys for development and production where possible.

### 3. Rate limits are not authentication

**Observation:** `netlify.toml` configures endpoint limits for forge, analyze, and scenes, aggregated by IP/domain.

**Impact:** Limits can reduce automated abuse, but they do not provide a durable user identity, authorization, or precise per-user billing/usage accounting. Shared IPs and changing IPs can also affect enforcement behavior.

**Recommendation:** Retain rate limits. Add request-size limits, provider spend monitoring, alerting, and—if user accounts are added—per-user quotas after server-side identity verification.

### 4. Browser prompt history is local storage

**Observation:** `public/app.js` stores up to eight history entries under `pf-history` in `localStorage`.

**Impact:** Local storage is accessible to scripts running in the same origin and persists in the browser profile. It is not an authentication mechanism.

**Recommendation:** Avoid placing API keys, access tokens, passwords, or highly sensitive user content in this store. Provide a clear-history control and consider whether prompt history should be opt-in.

### 5. Request payloads must be treated as untrusted

**Observation:** The browser sends user-controlled JSON, and analysis can include uploaded content such as images, PDFs, audio, or text.

**Impact:** Client-side validation can be bypassed. Uploaded content and prompt fields should be considered untrusted input.

**Recommendation:** Validate schemas, content types, file sizes, and total request size in server functions. Apply timeouts and safe error handling. Do not treat continuation fields or any other client-supplied field as proof of identity. Avoid logging raw prompts or attachment contents unless there is a documented need and appropriate privacy controls.

### 6. Capability endpoint reveals configuration state only

**Observation:** `/api/caps` returns booleans indicating whether AI/listening configuration is present.

**Impact:** This is not a credential leak by itself, but it reveals which capabilities are enabled.

**Recommendation:** Keep the response limited to non-sensitive booleans. Do not return environment values, provider error details, or internal gateway configuration.

## Priority action plan

| Priority | Action | When |
| --- | --- | --- |
| P0 | Confirm all provider keys are stored only in Netlify environment variables/secrets and are absent from Git history and client bundles | Before production launch |
| P0 | Validate request schema, payload size, attachment size/type, and server-side error handling | Before accepting untrusted public traffic at scale |
| P1 | Add provider spend alerts and operational monitoring for unexpected request volume | Before broad public promotion |
| P1 | Review Netlify access controls, environment-variable scopes, deployment permissions, and logs | During deployment security review |
| P2 | Add managed authentication and per-user authorization only if user-specific/private features are required | Before adding accounts or private resources |

## Scope and limitations

This is a source-level review of the repository files, not a penetration test or a review of the live Netlify deployment. It does not verify current production environment-variable values, gateway configuration, hosting-level protections, provider retention policies, or runtime behavior. Those require separate inspection and testing.

## Files reviewed

- `README.md`
- `src/functions/forge.mts`
- `src/functions/analyze.mts`
- `src/functions/scenes.mts`
- `src/functions/caps.mts`
- `public/app.js`
- `public/index.html`
- `netlify.toml`
- `claude-page/prompts.mts`
- `claude-page/promptforge.html`
