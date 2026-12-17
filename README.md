# PAYNIX

<p align="center">
  <img src="./public/images/paynix-logo-transparent.png" alt="PAYNIX logo" width="422" />
</p>

Not every transaction needs an audience. PAYNIX makes digital payments smarter, safer, and private — bringing confidential finance to the blockchain.

Money moves differently with PAYNIX. Built on blockchain and powered by Zama FHE, PAYNIX brings a new level of privacy to digital payments. Your transactions, your control.

## What Phase 1 does

- Responsive marketing site and authenticated dashboard.
- Editorial, responsive landing hero and orbit-card animation in `src/components/ui/`, with its CSS module colocated beside the component.
- Local Unsplash photography in `public/images/`; the page does not load its hero imagery from third-party servers.
- Registration, login, logout, server-validated sessions, and profile updates.
- MongoDB-backed payment, employee, payroll, and notification record APIs.
- Request validation, ownership-scoped database operations, decimal-string money values, and security headers.

## Important product boundary

Phase 1 does **not** connect a wallet, send blockchain transactions, or implement Zama FHE. Payment and payroll creation writes ordinary MongoDB records only. Database values are not FHE-encrypted and are not guaranteed confidential. Dashboard balances and chart values are clearly identified as illustrative demo data.

Password reset is not enabled because no email delivery provider is configured. PAYNIX never asks users to provide seed phrases or private keys.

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
| GET | `/api/auth/me` | Return the current authenticated user |
| GET, POST | `/api/payments` | List or create account-scoped payment records |
| GET | `/api/payments/[id]` | Read an owned payment record |
| GET, POST | `/api/employees` | List or create account-scoped employees |
| PATCH, DELETE | `/api/employees/[id]` | Update or remove an owned employee |
| GET, POST | `/api/payroll` | List or create draft payroll records |
| GET | `/api/payroll/[id]` | Read an owned payroll record |
| GET | `/api/notifications` | List account-scoped notifications |
| PATCH | `/api/notifications/[id]` | Update an owned notification's read state |
| GET, PATCH | `/api/settings` | Read or update the current user's display name |

Payroll totals are calculated server-side from employee salary records using integer arithmetic. API pagination is capped, and mutable browser requests require a matching `Origin`.

## Security notes

- Passwords use bcrypt hashing; session tokens are cryptographically random, stored as keyed hashes, revocable, and sent only in HTTP-only, SameSite=Strict cookies.
- Protected routes verify sessions on the server. Queries are scoped to the authenticated user and do not accept caller-supplied ownership IDs.
- Environment values are validated when database/auth configuration is used. `.env.local` and other environment files are ignored by Git.
- Authentication rate limiting is process-local and intended as a development safeguard. Production deployments should put the app behind a trusted proxy that overwrites forwarding headers and use a shared rate-limit service for multi-instance enforcement.
- Configure MongoDB Atlas network access, user privileges, backups, TLS, and secret storage before any production use. This starter is not a security audit or financial-services compliance certification.
