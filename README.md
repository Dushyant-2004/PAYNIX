# PAYNIX

<p align="center">
  <img src="./public/images/paynix-logo-transparent.png" alt="PAYNIX logo" width="422" />
</p>

Not every transaction needs an audience. PAYNIX makes digital payments smarter, safer, and private — bringing confidential finance to the blockchain.

Money moves differently with PAYNIX. Built on blockchain and powered by Zama FHE, PAYNIX brings a new level of privacy to digital payments. Your transactions, your control.

## What the app does

- Responsive marketing site and authenticated dashboard.
- Editorial, responsive landing hero and orbit-card animation in `src/components/ui/`, with its CSS module colocated beside the component.
- Local Unsplash photography in `public/images/`; the page does not load its hero imagery from third-party servers.
- Registration, password sign-in, email one-time-code sign-in, Google OAuth, logout, server-validated sessions, and profile updates.
- Mandatory two-stage onboarding after sign-in: MetaMask wallet ownership verification, then a welcome confirmation step before the dashboard unlocks.
- MongoDB-backed payment, employee, payroll, and notification record APIs.
- Request validation, ownership-scoped database operations, decimal-string money values, and security headers.

## Onboarding and wallet verification

New and returning users follow this server-enforced route flow:

1. `/login` — unauthenticated users sign in with an email one-time code, password, or Google OAuth.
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

Wallet connection is used for identity verification only. The app does **not** send blockchain transactions, move funds, deploy contracts, or implement Zama FHE. Payment and payroll creation writes ordinary MongoDB records only. Database values are not FHE-encrypted and are not guaranteed confidential. Dashboard balances and chart values are clearly identified as illustrative demo data.

Password reset and wallet-based account recovery are not enabled. PAYNIX never asks users to provide seed phrases or private keys.

The project already uses TypeScript and Tailwind CSS. Shared, reusable UI components live in `src/components/ui/`, with component-scoped CSS modules beside them; no additional shadcn CLI or Tailwind setup is required for the landing hero.

## Requirements and local setup

Use Node.js 20.9 or newer (Node.js 22 LTS is recommended) and npm.

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env.local` and set:
   - `MONGODB_URI`: a MongoDB Atlas connection string for a database with network access restricted to trusted sources.
   - `SESSION_SECRET`: a private random value with at least 32 characters. Keep it out of source control.
   - `NEXT_PUBLIC_APP_URL`: the local app URL, normally `http://localhost:3000`.
   - Optional email and Google OAuth values as needed: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`. Without SMTP, development sign-in codes are logged to the server console; production email sign-in requires SMTP.

   Wallet verification needs no additional environment variables. To test it manually, install the MetaMask browser extension and add or allow BNB Smart Chain Testnet (chain ID `97`, currency `tBNB`).

3. Start the development server:

   ```powershell
   npm run dev
   ```

4. Open `http://localhost:3000`.

Other useful commands:

```powershell
npm run typecheck
npm run lint
npm run build
npm start
```

`npm start` serves the production build and therefore requires `npm run build` first.

## API routes

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create an account and session |
| POST | `/api/auth/login` | Verify credentials and create a session |
| POST | `/api/auth/logout` | Revoke the current session |
| GET | `/api/auth/me` | Return the authenticated user and wallet/onboarding state |
| POST | `/api/auth/otp/send` | Request a one-time sign-in code |
| POST | `/api/auth/otp/verify` | Verify a one-time code and create a session |
| GET | `/api/auth/google` | Start Google OAuth sign-in |
| GET | `/api/auth/google/callback` | Complete Google OAuth and create a session |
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

- Passwords use bcrypt hashing; session tokens are cryptographically random, stored as keyed hashes, revocable, and sent only in HTTP-only, SameSite=Lax cookies (Lax allows the top-level redirect back from Google OAuth while still blocking cross-site subrequests and unsafe requests).
- Email one-time codes are stored as keyed hashes with a 10-minute expiry, attempt limits, resend cooldowns, and a 30-day trusted-device cookie for returning browsers.
- Wallet verification requires an authenticated session, same-origin requests, rate limiting, a non-expired single-use nonce, and a valid server-rebuilt message signature. Verified wallet addresses have a unique sparse index so one wallet cannot be linked to multiple accounts.
- Protected routes and APIs verify sessions on the server, enforce onboarding stages through server redirects and authorization helpers, and scope queries to the authenticated user without accepting caller-supplied ownership IDs.
- Environment values are validated when database/auth configuration is used. `.env.local` and other environment files are ignored by Git.
- Authentication rate limiting is process-local and intended as a development safeguard. Production deployments should put the app behind a trusted proxy that overwrites forwarding headers and use a shared rate-limit service for multi-instance enforcement.
- Configure MongoDB Atlas network access, user privileges, backups, TLS, and secret storage before any production use. This starter is not a security audit or financial-services compliance certification.
