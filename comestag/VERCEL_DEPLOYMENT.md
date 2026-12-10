# Vercel frontend and Railway backend

This deployment uses a Next.js server on Vercel and a separate Spring Boot
service and PostgreSQL database on Railway. The Railway image is backend-only;
the existing unified Dockerfile is not the deployment path described here.

## Before deploying

- Provision a production PostgreSQL database, an email provider, and persistent
  object storage. Back up the database and test restoration before migration.
- Flyway migration V29 locks the two seeded administrator accounts if they
  still have their published passwords. It runs in every profile, including
  local development. Accounts with changed passwords are not changed. Provision
  an administrator securely; do not unlock an account with a published password.
- If an existing database or application was exposed with those passwords,
  treat it as potentially compromised. Investigate access, rotate the JWT and
  refresh-token signing secrets, invalidate existing sessions and credentials,
  and review affected data. Locking accounts alone does not revoke issued tokens.
- The application's in-memory rate limiter and SSE registries are per instance;
  run a single backend instance until they are moved to shared storage. The
  frontend proxy relays each visitor's IP to the backend with
  `PROXY_SHARED_SECRET`; without it, all proxied users share Vercel's IPs and
  can lock each other out of login. An edge rate limit/WAF is still advisable.
- Media uploads and authenticated image reads go directly to the configured
  backend to avoid Vercel's 4.5 MB function payload limit. Production accepts
  files up to 10 MB per file and 101 MB per request; profile images and covers
  are limited to 5 MB each. Configure backend CORS for the frontend origin.
- Complete staging tests of registration, email verification, login, uploads,
  billing if enabled, and recovery; verify backups, monitoring and alerts.

## Railway

1. Connect the repository to a Railway service. Set its root directory to
   `/comestag` and its config file path to `/comestag/railway.toml`. The
   repository-root `railway.toml` is not used by this setup. Set those paths
   before the first deployment.
2. The config selects `Dockerfile.railway`, builds the backend with Java 21,
   and checks `/actuator/health`. Do not override the image start command.
   Railway config-as-code is deprecated; migrate this setup to Railway's
   infrastructure-as-code or service settings before its retirement.
3. Configure these service variables using Railway's secret/variable settings:

   | Variable | Value |
   | --- | --- |
   | `SPRING_PROFILES_ACTIVE` | `prod` |
   | `SPRING_DATASOURCE_URL` | JDBC URL: `jdbc:postgresql://HOST:PORT/DATABASE` |
   | `SPRING_DATASOURCE_USERNAME` | Database user |
   | `SPRING_DATASOURCE_PASSWORD` | Database password |
   | `APP_SECURITY_JWT_SECRET` | Base64-encoded random key of at least 32 bytes; generate with `openssl rand -base64 32` |
   | `AUTH_TOKEN_USER_SECRET_KEY` | Omit to use `APP_SECURITY_JWT_SECRET`, or provide a separate Base64-encoded random key of at least 32 bytes |
   | `VERIFICATION_CODE_SECRET` | Independent random secret |
   | `CORS_ALLOWED_ORIGINS` | Comma-separated HTTPS frontend origins, without trailing slashes |
   | `APP_BASE_URL` | Public HTTPS Railway backend origin, without a trailing slash |
   | `FRONTEND_URL` | Public HTTPS Vercel frontend origin, without a trailing slash |
   | `PROXY_SHARED_SECRET` | Long random value (e.g. `openssl rand -hex 32`); set the same value on Vercel |

   Only `/actuator/health` is exposed. To expose more for monitoring, set
   `MANAGEMENT_ENDPOINTS_INCLUDE` (e.g. `health,prometheus`); those endpoints
   then require an administrator token.

   Railway's `DATABASE_URL` is not a JDBC URL. Construct the JDBC URL from
   the database service's host, port and database name, and reference its
   user and password separately. Configure database TLS as appropriate for
   the selected networking path.

4. Configure an actual email provider: `ZOHO_MAIL_EMAIL` and
   `ZOHO_MAIL_PASSWORD`, or `RESEND_API_KEY` and `MAIL_FROM`, or
   `SENDGRID_API_KEY` and `MAIL_FROM`. Verify delivery and sender authorization.
5. Configure `STORAGE_PROVIDER` and the corresponding Supabase or S3 variables
   in `src/main/resources/application.properties`. Never use placeholder
   credentials or local container storage for production uploads. Supabase
   requires a real `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and existing
   `SUPABASE_STORAGE_BUCKET`; S3 requires its bucket, region, and credentials.
   Keep storage credentials on Railway only. Create the bucket before
   launch: a missing bucket makes every upload fail while the rest of the site
   works. Supabase reads and writes go through the backend with the service
   key, so the bucket does not need to be public.
6. If using Stripe, set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` and
   `STRIPE_WEBHOOK_SECRET` and register the backend webhook with Stripe.
   If using OAuth, configure the provider credentials and HTTPS callback URLs.
7. Deploy, create a public Railway domain, and verify `/actuator/health`.
   Check deployment logs for successful Flyway migrations. V30 activates any
   organizations that were approved before approval activated their accounts.
8. Leave `AUTH_OTP_BYPASS_EMAILS` unset in production. It skips the emailed
   login code for the listed accounts and is only for QA environments.
9. The image sets `JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=75
   -XX:+ExitOnOutOfMemoryError`. Give the service at least 1 GB of memory, or
   override `JAVA_TOOL_OPTIONS` in Railway's variables.

### Provision an administrator

New organizations are activated as soon as they open the verification link
emailed at signup. To require an administrator's approval instead, set
`ORG_AUTO_APPROVE=false` on Railway; organizations then stay pending until
approved in `/admin/dashboard` and can only edit their profile meanwhile. The
seeded administrator accounts are locked, so create your own before launch. Generate a
BCrypt hash of a strong password on a trusted machine, for example with
`htpasswd -bnBC 10 "" 'YOUR-PASSWORD' | tr -d ':\n'`, then run this in the
production database (replace both placeholders):

```sql
INSERT INTO accounts (id, display_name, type, email, password_hash, status,
                      email_verified, created_at, updated_at)
VALUES (gen_random_uuid(), 'Administrator', 'ADMIN', 'you@yourcompany.com',
        'BCRYPT-HASH', 'ACTIVE', true, now(), now());
```

Administrator logins do not require an emailed code, so use a unique password
and protect the mailbox and password manager that hold it. Approving an
organization activates its account and emails it a sign-in link.

## Vercel

1. Import the repository with root directory `comestag/frontend` and the
   Next.js framework preset. Use the existing pnpm lockfile and `vercel.json`.
2. Set these variables for the Production environment before building:

   | Variable | Value |
   | --- | --- |
   | `BACKEND_URL` | Public HTTPS Railway backend origin, without a trailing slash |
   | `NEXT_PUBLIC_API_BASE_URL` | The same Railway origin (also used for live streams) |
   | `NEXT_PUBLIC_USE_PROXY` | `true` |
   | `NEXT_PUBLIC_DEV_MODE` | `false` |
   | `PROXY_SHARED_SECRET` | The same value as on Railway (server-only; do not prefix with `NEXT_PUBLIC_`) |

   Public Next.js variables are embedded at build time; redeploy after changing
   them. Set equivalent variables explicitly for Preview if previews are used.
   `NEXT_PUBLIC_API_BASE_URL` must be reachable from the browser and included
   in the production build for direct media uploads.
3. Deploy, then update Railway's `CORS_ALLOWED_ORIGINS`, `APP_BASE_URL` and
   `FRONTEND_URL` to the final origins and redeploy the backend if needed.
4. Exercise the complete flows against a staging deployment before launch.
   Confirm long-lived message streams, uploads and upstream errors through
   Vercel, not just the health endpoint. Minimum launch smoke test:
   - Register two organizations; open the emailed verification links; sign
     in with the emailed codes and confirm both reach `/dashboard`. (With
     `ORG_AUTO_APPROVE=false` they land on the review page instead; approve
     both from the admin Pending Organizations tab and confirm the approval
     emails arrive.)
   - Upload a profile picture and a large phone photo on `/profile/edit`;
     reload `/profile` and confirm both display.
   - Open Messages in two browsers. Send from one account and confirm the other
     receives it live, sees the typing indicator, and replies; reload both and
     confirm the history and conversation previews persist.

Keep all actual secrets in the hosting platforms, not in the repository or
build arguments. See Railway's current documentation for config-as-code and
monorepo settings.
