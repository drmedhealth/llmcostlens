# Security Policy

## Reporting a vulnerability

Please report privately through GitHub's **Report a vulnerability** (Security tab) on
[drmedhealth/llmcostlens](https://github.com/drmedhealth/llmcostlens). Do not open a public issue.
We aim to reply within 7 days.

## Supported versions

The latest release on `main` is supported.

## Architecture

LLMCostLens is a static site. There is no LLMCostLens server, database, account system or
analytics.

| Data                          | Where it lives                                                  |
| ----------------------------- | --------------------------------------------------------------- |
| Rankings snapshot (CC BY 4.0) | `public/data/rankings.json`, served with the site               |
| Vercel snapshots (CC BY 4.0)  | `public/data/vercel-*.json`, fetched at refresh time, not live  |
| Model catalogue and prices    | Fetched live from openrouter.ai; memory and sessionStorage only |
| Live rankings (with your key) | Memory of the current tab                                       |
| Preferences                   | localStorage (`llmcostlens.settings.v1`), no keys               |
| Live request counter          | localStorage (`llmcostlens.liveRequests.v1`)                    |
| API keys                      | Encrypted, see below                                            |

## How API keys are handled (BYOK)

| Step          | What happens                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device key    | On first save, Web Crypto generates a random **AES-GCM 256-bit** key, created **non-extractable** and stored as a `CryptoKey` in IndexedDB. Scripts can encrypt and decrypt with it but never read its bytes. |
| Saving a key  | Encrypted with a fresh random 96-bit IV; only `{iv, ct}` is written to localStorage (`llmcostlens.apiKeys.v1`).                                                                                               |
| Using a key   | Decrypted in memory for one request and sent **directly from the browser** to its own provider (OpenRouter for live data; the chosen AI provider for the analyst). Never put in React state or logs.          |
| Removing keys | "Remove all keys" deletes the ciphertext **and the device key**, so old ciphertext can never be decrypted.                                                                                                    |

### What this protects against, and what it does not

It keeps keys out of plain-text storage, backups and casual inspection, and away from any
third-party server. It does not protect against malware or a malicious extension running in the
same browser profile, or against someone using your unlocked device. Use keys with spending
limits.

## Content Security Policy

Set by the host (`render.yaml`):

```
default-src 'self';
script-src 'self' 'unsafe-inline';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self';
connect-src 'self' https://openrouter.ai https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com http://localhost:11434 http://127.0.0.1:11434;
worker-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none'
```

Also sent: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, HSTS and
`Cross-Origin-Opener-Policy: same-origin`.
