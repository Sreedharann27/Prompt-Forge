# Authentication and request flow

## Netlify-hosted application

The current flow is provider-authenticated on the server, not user-authenticated by the application.

```mermaid
flowchart TD
    A[Visitor opens public UI] --> B[public/app.js]
    B -->|POST JSON| C[/api/forge, /api/analyze, /api/scenes]
    C --> D[Netlify serverless function]
    D --> E[Read server environment]
    E --> F{Provider configured?}
    F -->|No| G[Return service unavailable]
    F -->|Yes| H[Create provider SDK client]
    H --> I[Call AI provider or configured gateway]
    I --> J[Return response or stream]
    J --> B
    B --> K[Render result in browser]
```

### Request sequence

1. The browser loads the static UI from `public/`.
2. `public/app.js` sends a JSON `POST` request to the selected API endpoint using `fetch()`.
3. The Netlify function reads provider configuration from `Netlify.env.get()` with a `process.env` fallback.
4. The function checks whether the relevant provider configuration is available.
5. The server-side SDK client calls the configured provider or gateway.
6. The function returns the result (including streamed output where supported); the browser renders it.

The inspected browser request helper sets `content-type: application/json`. It does not attach an application-issued bearer token or provider API key.

## Capability check

```mermaid
flowchart TD
    A[Browser requests GET /api/caps] --> B[caps function reads env configuration]
    B --> C[Return ai/listen booleans]
    C --> D[UI can show available capabilities]
```

The capability response indicates whether provider configuration appears to be present. It does not authenticate the visitor and does not disclose secret values.

## Claude-hosted variant

```mermaid
flowchart TD
    A[Visitor opens page inside Claude] --> B[Page obtains claude.use interface]
    B --> C[Request sample capability]
    C --> D{Host session and permission available?}
    D -->|No| E[Show host/permission/session error]
    D -->|Yes| F[Call host-managed model capability]
    F --> G[Render streamed text/result]
```

This path relies on Claude's host-managed session and permission model. Prompt-Forge does not create or refresh Claude access tokens itself in the inspected code.

## Endpoint rate limits

The repository configures these Netlify function limits:

| Endpoint | Method | Window | Limit |
| --- | --- | ---: | ---: |
| `/api/forge` | POST | 60 seconds | 10 |
| `/api/analyze` | POST | 60 seconds | 30 |
| `/api/scenes` | POST | 60 seconds | 60 |
| `/api/caps` | GET | No explicit limit shown in the inspected config | — |

The configured aggregation uses IP and domain. These limits reduce abuse but do not create authenticated user identities or per-user permissions.

## Important distinction

- **Credential authentication:** server functions authenticate to AI providers using deployment-side configuration.
- **Visitor authentication:** no application-level visitor login or identity verification was found in the inspected source.
- **Rate limiting:** restricts request volume; it is not proof of identity.
- **Browser history:** `localStorage` prompt history is not a session credential.

See [AUTHENTICATION.md](AUTHENTICATION.md) for the credential and security details.
