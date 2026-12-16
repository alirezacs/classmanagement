# Classroom

Production-oriented Next.js foundation for an invitation-only class management system.

## Stack

Next.js 16 App Router, strict TypeScript, PostgreSQL, Prisma ORM 7, Better Auth, Tailwind CSS 4, accessible shadcn-style components, Zod, and Vitest. Runtime requests use pooled PostgreSQL; migrations use a separate direct connection.

## Local setup

1. Copy `.env.example` to `.env` and replace every placeholder.
2. Create an empty PostgreSQL database.
3. Run:

```sh
npm ci
npm run db:migrate
npm run db:sync-permissions
npm run db:seed
npm run dev
```

For local PostgreSQL, use `sslmode=disable` in both database URLs. Local authentication defaults to `EMAIL_PROVIDER=local`: after registering, open `http://localhost:3000/api/dev/email-inbox`, copy the verification link from the JSON response, and open it in the browser. The mailbox is process-local and is cleared when the dev server restarts. Production must use `EMAIL_PROVIDER=resend` with a verified sender, or `EMAIL_PROVIDER=smtp` with a real SMTP relay such as Gmail.

The seed is idempotent, uses only `example.test` identities, never deletes existing records, and refuses production use unless `ALLOW_DEVELOPMENT_SEED=true` is explicitly set.

## RBAC deployment and first administrator

After deploying migrations, synchronize the code-owned permission catalog. This is safe to repeat and does not delete custom roles or revoke existing grants:

```sh
npm run db:migrate
npm run db:sync-permissions
```

Then deliberately select one existing, active account for initial administrative access:

```sh
npm run db:bootstrap-admin -- --email=owner@example.com
```

`BOOTSTRAP_ADMIN_EMAIL` is also supported. Public registration can create Teacher or invitation-scoped Student access, but can never bootstrap Admin. The multi-role default landing order is Admin, Teacher, then Student; an internal `next` destination takes precedence when authorized.

For Vercel, `npm run db:deploy` combines forward migrations with production-safe permission synchronization. See [Deployment](docs/deployment.md) for the Vercel CLI workflow and one-time Production Admin bootstrap.

## Database rules

The reduced schema contains unique keys for enrollment and attendance, composite
foreign keys for sessions and class membership, and server validation for remaining
cross-record rules. Coursework and external storage integrations are out of scope.

## Verification

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

Migration tests execute the versioned SQL against a fresh embedded PostgreSQL instance. The build performs no live database query. Health endpoints are `/api/health/live` and `/api/health/ready`; readiness never exposes configuration or errors.

- [Application architecture](docs/architecture.md)
- [Authentication and access control](docs/auth-and-access-control.md)
- [Account recovery](docs/account-recovery.md)

