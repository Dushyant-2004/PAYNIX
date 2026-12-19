# PAYNIX

<p align="center">
  <img src="./public/images/paynix-logo-transparent.png" alt="PAYNIX logo" width="422" />
</p>

PAYNIX is an early-stage digital finance workspace. The current release supports account authentication, wallet ownership verification and testnet balance reading, plus application records. Confidential payments and Zama FHE are future work; PAYNIX does not currently execute payments or provide confidential financial computation.

## What the app does

- Responsive marketing site and authenticated dashboard.
- Editorial, responsive landing hero and orbit-card animation in `src/components/ui/`, with its CSS module colocated beside the component.
- Local Unsplash photography in `public/images/`; the page does not load its hero imagery from third-party servers.
- Email one-time-code sign-in, Google OAuth, password sign-in for existing accounts, logout, server-validated sessions, and profile updates. Public password registration is disabled; new accounts are created through verified email OTP or Google OAuth followed by OTP mailbox verification.
- Mandatory two-stage onboarding after sign-in: MetaMask wallet ownership verification on BNB Smart Chain Testnet (chain ID 97), then a welcome confirmation step before the dashboard unlocks.
- Server-side live native testnet (`tBNB`) balance lookup for the account's verified wallet.
- MongoDB-backed payment, employee, payroll, and notification record APIs.
- Request validation, ownership-scoped database operations, decimal-string money values, and security headers.

## Onboarding and wallet verification

New and returning users follow this server-enforced route flow:

1. `/login` — unauthenticated users sign in with an email one-time code, password, or Google OAuth. After Google consent, a welcome dialog asks the user to verify their mail through OTP before the OTP code screen and wallet onboarding.
2. `/onboarding/wallet` — users without a verified wallet connect MetaMask and switch to BNB Smart Chain Testnet (chain ID `97`).
3. `/welcome` — verified users see their onboarding summary and choose **Continue to Dashboard**.
4. `/dashboard` — available only after the wallet is verified and onboarding completion is saved.

Wallet ownership is proven without a transaction or gas fee:

- The server issues a short-lived nonce (5 minutes) and a human-readable message containing the app domain, wallet address, chain ID, nonce, issue time, and expiry.
- The user signs that message with MetaMask `personal_sign`; the server verifies the signature with Viem and compares the recovered address.
- Nonces are stored as keyed hashes, expire automatically, and are consumed on first successful use. Client-reported verification status is never trusted.
- A verified wallet address is unique across accounts and cannot be replaced through ordinary profile APIs. A user's stored wallet record is the source of truth across refreshes, server restarts, MetaMask disconnects, account changes, network changes, and new sign-ins.
- PAYNIX stores the public wallet address, verification status and timestamp, chain ID, and provider name only.

## Important product boundary

Wallet connection is used for identity verification and reading the verified wallet's live native testnet balance. The app does **not** send blockchain transactions, move funds, deploy contracts, or implement Zama FHE. Payment and payroll creation writes ordinary MongoDB records only. Database values are not FHE-encrypted and are not guaranteed confidential. The dashboard Available balance is loaded from the verified wallet on BNB Smart Chain Testnet; no demo balance is shown. Other dashboard figures that are not backed by stored records should be treated as illustrative.

Password reset, password changes, and wallet-based account recovery are not enabled. PAYNIX never asks users to provide seed phrases or private keys.

The project already uses TypeScript and Tailwind CSS. Shared, reusable UI components live in `src/components/ui/`, with component-scoped CSS modules beside them; no additional shadcn CLI or Tailwind setup is required for the landing hero.

## Requirements and local setup

Use Node.js 22.15 or newer (verified on Node.js 23.6) and npm. `npm test` uses Node's built-in test runner with TypeScript type transformation and module mocks.

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env.local` and set:
   - `MONGODB_URI`: a MongoDB Atlas connection string for a database with network access restricted to trusted sources.
   - `SESSION_SECRET`: a private random value with at least 32 characters. Keep it out of source control.
   - `NEXT_PUBLIC_APP_URL`: the local app URL, normally `http://localhost:3000`.
   - Email OTP delivery requires SMTP in every environment: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`. Missing SMTP configuration returns an error; sign-in codes are never written to logs. Use implicit TLS on port `465`, or STARTTLS (TLS 1.2+) on a non-465 port. Google OAuth values are optional: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`.
   - Optional hardening values: `TRUSTED_PROXY_HOPS` (number of explicitly trusted reverse proxies; default `0` ignores forwarding headers), `TRUSTED_DEVICE_TTL_SECONDS` (trusted-device lifetime, default 7 days), and `SESSION_IDLE_TIMEOUT_SECONDS` (idle session timeout, default 24 hours).

   For production email, configure SPF, DKIM, and DMARC records for the sending domain and keep SMTP credentials in a secret manager. For Google OAuth, register the production redirect URI in Google Cloud Console. Wallet verification needs no additional environment variables. To test it manually, install the MetaMask browser extension and add or allow BNB Smart Chain Testnet (chain ID `97`, currency `tBNB`).

3. Start the development server:

   ```powershell
   npm run dev
   ```

4. Open `http://localhost:3000`.

Other useful commands:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

`npm start` serves the production build and therefore requires `npm run build` first.

## API routes

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Disabled; returns `410 REGISTRATION_DISABLED` |
| POST | `/api/auth/login` | Verify credentials and create a session |
| POST | `/api/auth/logout` | Revoke the current session |
| GET | `/api/auth/me` | Return the authenticated user and wallet/onboarding state |
| POST | `/api/auth/otp/send` | Request a one-time sign-in code |
| POST | `/api/auth/otp/verify` | Verify a one-time code and create a session |
| GET | `/api/auth/google` | Start Google OAuth sign-in |
| GET | `/api/auth/google/callback` | Complete Google OAuth, then require OTP verification |
| GET | `/api/auth/google/cancel` | Clear a pending Google sign-in prompt |
| POST | `/api/wallet/nonce` | Issue a single-use wallet verification message |
| POST | `/api/wallet/verify` | Verify a MetaMask signature and save the wallet |
| GET | `/api/wallet/balance` | Load the verified wallet's live testnet balance |
| POST | `/api/onboarding/complete` | Mark onboarding complete after wallet verification |
| GET, POST | `/api/payments` | List or create account-scoped payment records |
| GET | `/api/payments/[id]` | Read an owned payment record |
| GET, POST | `/api/employees` | List or create account-scoped employees |
| PATCH, DELETE | `/api/employees/[id]` | Update or remove an owned employee |
| GET, POST | `/api/payroll` | List or create draft payroll records |
| GET | `/api/payroll/[id]` | Read an owned payroll record |
| GET | `/api/notifications` | List account-scoped notifications |
| PATCH | `/api/notifications/[id]` | Update an owned notification's read state |
| GET, PATCH | `/api/settings` | Read or update the current user's display name |

Payroll totals are calculated server-side from employee salary records using integer arithmetic. API pagination is capped, and mutable browser requests require a matching `Origin`. Existing payment, employee, payroll, notification, and settings APIs require both an authenticated session and completed onboarding.

## Security notes

- Passwords are hashed with bcrypt; login performs a dummy bcrypt comparison and returns the same error for unknown emails, passwordless accounts, unverified emails, and wrong passwords so account existence is not revealed by response or timing. Public password registration is disabled.
- Session tokens are cryptographically random, stored as keyed hashes, rotated on each sign-in, revocable, and sent in HTTP-only, SameSite=Lax cookies (`__Host-` prefixed in production, with legacy cookie compatibility). Sessions have a 7-day absolute expiry and a configurable idle timeout; logout revokes the session and clears the cookie.
- Email one-time codes are stored as keyed hashes with a 10-minute expiry, a single active code per email enforced by a partial unique index, resend cooldowns, and atomic attempt reservation/consumption so concurrent guesses cannot bypass the 5-attempt limit or reuse a code. OTP send/verify endpoints are rate limited by IP and normalized email.
- Trusted-device tokens are HMAC-signed, contain `iat`/`exp`/unique `jti`, are stored server-side as hashed records, expire after 7 days by default (configurable), and are revoked on logout or when signing into a different account. A valid trusted-device cookie can sign in to its associated account without a new OTP; wallet verification still requires a valid wallet signature.
- Google OAuth uses OIDC `id_token` RS256 verification against Google's JWKS, strict `email_verified === true`, immutable `sub` identity binding with a unique sparse index, expiring single-use state, OIDC nonce validation, and PKCE (S256). Unauthenticated Google sign-in stores only the verified identity in a short-lived HMAC-signed HttpOnly cookie and creates no session until the same email is verified by OTP; OTP verification then links the Google subject (including legacy unverified accounts) and establishes the session. Authenticated account linking still requires the current session.
- Rate limiting uses a shared MongoDB-backed atomic store (TTL-cleaned) keyed by route, client IP, and hashed normalized email/account subject. Client IP is taken only from `x-forwarded-for` when `TRUSTED_PROXY_HOPS` is configured; otherwise forwarding headers are ignored and malformed, repeated, or oversized chains fall back to a shared bucket.
- Wallet verification requires an authenticated session, same-origin requests, rate limiting, a non-expired single-use nonce, and a valid server-rebuilt message signature. Verified wallet addresses have a unique sparse index so one wallet cannot be linked to multiple accounts. The balance endpoint accepts no user-supplied address or RPC URL, uses only the server-stored verified wallet, is authenticated/onboarded/rate-limited, applies RPC timeouts, and caches results for 15 seconds.
- Protected routes and APIs verify sessions on the server, enforce onboarding stages through server redirects and authorization helpers, and scope queries to the authenticated user without accepting caller-supplied ownership IDs.
- Security headers include HSTS in production, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, CORP, and a nonce-based script CSP generated per request in `src/proxy.ts` (pages render dynamically so Next.js can attach the nonce). `style-src` keeps `'unsafe-inline'` because React inline style props in the wallet UI cannot carry nonces; styles remain restricted to the app origin. Development adds `'unsafe-eval'` and `ws:`/`wss:` connect sources for Next.js HMR. API routes send a restrictive `default-src 'none'` CSP and `Cache-Control: no-store`.
- SMTP uses implicit TLS on port 465 or requires STARTTLS on other ports, enforces TLS 1.2+, sets timeouts, and disables file/URL access in Nodemailer. OTP codes and SMTP credentials are never logged; OTP delivery fails closed when SMTP is not configured.
- Environment values are validated when database/auth configuration is used. `.env.local` and other environment files are ignored by Git.
- Mongoose declares unique indexes for user email, Google subject, wallet address, session/trusted-token hashes, and the active OTP email; TTL indexes cover OTPs, sessions, trusted devices, OAuth flows, rate-limit buckets, and wallet nonces. Other declared indexes support account-scoped reads and unique employee emails/references. These schema declarations do **not** prove the indexes exist in a deployed database. Use a rerunnable migration: inspect `getIndexes()` first, check for duplicates (including case-normalized email/wallet values and employee email per company), stop for manual conflict resolution if any exist, create only missing indexes with the schema's exact key/options, and verify `getIndexes()` afterward. Do not automatically delete records or drop existing indexes. TTL cleanup is asynchronous; application authorization checks must continue to enforce expiry.
- Configure MongoDB Atlas network access, user privileges, backups, TLS, and secret storage before any production use. For multi-instance production deployments behind a reverse proxy or load balancer, set `TRUSTED_PROXY_HOPS` to the exact trusted chain length (maximum 10), and configure each proxy to sanitize or correctly append `x-forwarded-for`. The application rejects malformed, repeated, or oversized forwarding chains into a shared fallback bucket; incorrect proxy trust configuration can still make client IP attribution unreliable. This starter is not a security audit or financial-services compliance certification.
