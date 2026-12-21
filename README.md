# PAYNIX

<p align="center">
  <img src="./public/images/paynix-logo-transparent.png" alt="PAYNIX logo" width="422" />
</p>

PAYNIX is an early-stage digital finance workspace. It supports account authentication, wallet ownership verification, testnet balance reading, payroll drafts, and an opt-in Zama FHEVM payroll commitment/decryption flow. Payroll FHE is unavailable until the operator deploys and configures the contract. PAYNIX does not execute payments or transfer funds.

## What the app does

- Responsive marketing site and authenticated dashboard.
- Editorial, responsive landing hero and orbit-card animation in `src/components/ui/`, with its CSS module colocated beside the component.
- Local Unsplash photography in `public/images/`; the page does not load its hero imagery from third-party servers.
- Email one-time-code sign-in, Google OAuth, password sign-in for existing accounts, logout, server-validated sessions, and profile updates. Public password registration is disabled; new accounts are created through verified email OTP or Google OAuth followed by OTP mailbox verification.
- Mandatory two-stage onboarding after sign-in: MetaMask wallet ownership verification on BNB Smart Chain Testnet (chain ID 97), then a welcome confirmation step before the dashboard unlocks.
- Server-side live native testnet (`tBNB`) balance lookup for the account's verified wallet.
- MongoDB-backed payment, employee, payroll, and notification record APIs.
- FHEVM SDK integration for opt-in encrypted BNB Smart Chain Testnet payroll commitments and wallet-authorized decryption of the employer's encrypted total or an employee's own encrypted salary, after a contract address is configured.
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

Wallet connection is used for identity verification and reading the verified wallet's live native testnet balance. If the operator configures a deployed PAYNIX payroll contract, the payroll screen can ask MetaMask to submit encrypted payroll commitments and sign short-lived decryption permits. This does **not** deploy contracts, make payments, or move funds. When the contract address is absent, encrypted payroll actions are unavailable. The dashboard Available balance is loaded from the verified wallet on BNB Smart Chain Testnet; no demo balance is shown. Other dashboard figures that are not backed by stored records should be treated as illustrative.

### Confidential payroll boundary and limitations

- The contract stores encrypted employee amount handles and a homomorphically computed encrypted total. The employer can decrypt only the total, while each employee wallet can decrypt only its own amount (a one-employee total necessarily equals that employee's amount).
- All FHEVM ACL permissions are persistent; historical access is not revocable. Public transaction metadata includes wallet addresses, payroll identifier/version, employee count, timestamps, commitment IDs, and encrypted handles. Encryption does not hide this metadata.
- The employer supplies employee wallet addresses. PAYNIX checks their format and uniqueness but cannot prove that a supplied address is actually controlled by the named employee; verify each address before committing because granted historical ACL permissions cannot be revoked.
- Payroll drafts, employee salary records, review responses, and their totals remain plaintext in MongoDB and are visible to the authenticated employer. The FHE commitment protects on-chain amount values only; it does not make database records, browser memory, RPC traffic, or application logs confidential.
- The browser encrypts at most 16 `euint128` salaries per input proof and caps payrolls at 100 employees. Amounts use eight decimal places and are range-checked before encryption using decimal-string/`bigint` arithmetic.
- Existing payroll documents are not rewritten by a schema migration. Legacy or uncommitted drafts cannot be approved until they are committed using valid employee wallets; their immutable salary snapshots cannot be edited in the UI, so records without usable wallet addresses require an explicit reviewed data migration or a distinct new payroll run.
- BNB Smart Chain Testnet FHEVM operation has not been live-verified from this repository. Relayer authorization, proof-generation limits, transaction HCU/gas, and network availability can depend on the deployed FHEVM protocol and service policies. The app uses the SDK's legacy V1 user-decryption permit for compatibility; protocol support must be verified before production use.
- A successful local build or contract test is not evidence that the contract is deployed, that a configured address is correct, or that BNB Testnet accepts a transaction. The contract's public API also cannot synchronously inspect malformed encrypted plaintext values; callers must preserve the documented input bounds.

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
   - Optional FHEVM values, required only to enable encrypted payroll after you deploy the contract yourself: `FHEVM_CONTRACT_ADDRESS` (deployed `ConfidentialPayroll` address), `BSC_TESTNET_RPC_URL` (public JSON-RPC endpoint), and `SEPOLIA_RPC_URL` (key-verification RPC used by the SDK). RPC URLs are public endpoints, not credentials. The app does not need or accept a wallet private key; MetaMask submits payroll transactions. Keep deployment credentials in the contracts workspace Hardhat keystore, never in `.env.local` or source control. No contract is deployed by these instructions.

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

The contracts workspace is independent. Run its local checks from `contracts/` with `npm run compile`, `npm run build:ts`, and `npm test`. These commands do not deploy anything. Deployment is intentionally left to the operator.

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
| POST | `/api/payroll/[id]/commitment` | Verify a successful on-chain encrypted payroll commitment and record its metadata |
| GET | `/api/payroll/[id]/ciphertext` | Return the encrypted total or the verified employee wallet's own salary handle |
| GET | `/api/payroll/employee` | List encrypted payrolls shared with the verified employee wallet without returning salary amounts |
| GET | `/api/fhevm/config` | Return public FHEVM network configuration when the deployed contract is configured |
| GET | `/api/notifications` | List account-scoped notifications |
| PATCH | `/api/notifications/[id]` | Update an owned notification's read state |
| GET, PATCH | `/api/settings` | Read or update the current user's display name |

Payroll totals are calculated server-side from employee salary records using integer arithmetic. Approve/process/retry actions require a confirmed on-chain commitment. The commitment confirmation API independently checks the BNB Testnet receipt, originating wallet, call arguments, event, and contract state before storing metadata. API pagination is capped, and mutable browser requests require a matching `Origin`. Existing payment, employee, payroll, notification, and settings APIs require both an authenticated session and completed onboarding.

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
