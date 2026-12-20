# Authentication and credential handling

## Scope

This document describes the authentication behavior visible in the repository source. It is not a statement about every control that may be enabled in the Netlify account, CDN, hosting platform, or deployment environment.

## Summary

The inspected application code does **not** implement end-user accounts or application-level user authentication. No registration/login flow, password storage, user identity database, OAuth callback, application-issued JWT, refresh-token flow, or browser bearer-token flow was found in the inspected source.

The Netlify-hosted application instead uses server-side credentials to call AI providers. Visitors can use the exposed application endpoints, subject to the configured endpoint rate limits and any additional hosting/platform controls.

## Components

| Component | Responsibility | Authentication role |
| --- | --- | --- |
| `public/index.html`, `public/app.js` | Browser UI and API requests | Does not authenticate a user or attach an app-issued bearer token in the inspected request code |
| `src/functions/forge.mts` | Forge/generation endpoint | Uses server-side Anthropic SDK configuration |
| `src/functions/analyze.mts` | Analysis endpoint | Uses server-side Anthropic SDK configuration |
| `src/functions/scenes.mts` | Scene endpoint | Uses server-side Anthropic SDK configuration |
| `src/functions/caps.mts` | Reports available capabilities | Returns booleans indicating whether provider configuration is present; does not return credentials |
| `claude-page/promptforge.html`, `claude-page/prompts.mts` | Claude-hosted variant | Delegates model access to the Claude host's `claude.use("sample")` interface and the visitor's Claude session |
| `netlify.toml` | Netlify function configuration | Applies endpoint-level rate limits; these are abuse controls, not user identity authentication |

## Server-side provider credentials

The server functions read configuration through the environment helper:

```ts
const env = (k: string) => Netlify.env.get(k) ?? process.env[k];
```

The Anthropic-backed functions check for `ANTHROPIC_BASE_URL` or `ANTHROPIC_API_KEY` before constructing the Anthropic SDK client. The base URL supports a configured gateway/endpoint; the API key is the direct-provider credential option documented by the project.

The browser sends application inputs to the Netlify endpoints. The inspected frontend request helper sends JSON and does not place an Anthropic API key in the request headers or body. Provider credentials should therefore remain in the server/deployment environment and must never be copied into `public/`, committed source, or browser-delivered bundles.

For the optional Gemini audio/listening capability, the code checks `GOOGLE_GEMINI_BASE_URL` or `GEMINI_API_KEY` and constructs the Google GenAI client on the server. The README documents `GEMINI_API_KEY`.

## Capability endpoint

`GET /api/caps` returns capability flags equivalent to:

```json
{
  "ai": true,
  "listen": false
}
```

The values depend on whether the relevant provider environment variables are configured. This endpoint exposes configuration status only; it does not expose the secret values and is not an authentication check.

## Claude-hosted variant

The Claude-hosted page calls the host-provided `claude.use("sample")` interface. It requires the page to be opened within Claude and uses the visitor's Claude-hosted session and permissions. The application code handles host errors such as permission not granted, rate limited, or session expired, but does not implement its own OAuth or token lifecycle.

## Browser storage

The browser stores a limited prompt history in `localStorage` under `pf-history`. This is local UI history, not a login session or authentication token. Users should avoid storing sensitive material in prompts if they share a browser profile or device.

## Security boundaries and deployment notes

- Keep `ANTHROPIC_API_KEY` and `GEMINI_API_KEY` in Netlify environment variables or an approved secrets manager.
- Do not expose provider secrets through frontend variables, HTML, JavaScript bundles, API responses, logs, or error messages.
- Treat endpoint rate limits as abuse mitigation only. IP/domain aggregation does not establish a unique authenticated user.
- Do not treat client-supplied request fields, including continuation/partial content, as proof of identity or authorization.
- If user-specific accounts, private projects, saved server-side history, billing, or per-user quotas are introduced, add verified user authentication and server-side authorization before exposing those features.
- Review Netlify access controls, deployment settings, environment-variable scopes, logs, and any upstream gateway configuration separately; those settings are not fully represented by this repository's source.

## Source files

- `README.md`
- `src/functions/forge.mts`
- `src/functions/analyze.mts`
- `src/functions/scenes.mts`
- `src/functions/caps.mts`
- `public/app.js`
- `claude-page/prompts.mts`
- `netlify.toml`
