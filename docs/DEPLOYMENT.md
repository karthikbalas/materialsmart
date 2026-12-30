# Deployment

The stack has four services: Next.js frontend (port 3000), Spring Boot backend (8080), PostgreSQL 16 and Redis 7.

## Local stack

```bash
docker compose up --build
```

Open http://localhost:3000. By default the backend runs the `dev` profile with demo data and the demo accounts listed in `backend/README.md`. Compose always builds the frontend in live mode unless `COMPOSE_API_MODE=mock` is set. Swagger UI is at http://localhost:8080/swagger-ui.html.

## Production checklist

1. Create a `.env` file (never commit it) or inject secrets from your platform:

```dotenv
SPRING_PROFILES_ACTIVE=prod
DB_PASSWORD=<strong password>
JWT_SECRET=<output of: openssl rand -base64 48>
CORS_ALLOWED_ORIGINS=https://www.example.com
PUBLIC_API_BASE_URL=https://api.example.com
NEXT_PUBLIC_API_URL=https://api.example.com/api/v1
NEXT_PUBLIC_SITE_URL=https://www.example.com
FORWARD_HEADERS_STRATEGY=native
ADMIN_EMAIL=admin@example.com
ADMIN_PHONE=9XXXXXXXXX
ADMIN_PASSWORD=<at least 12 characters>
```

2. Use a fresh database. Never reuse a volume that was started with the `dev` profile, because it contains demo accounts.
3. Put a TLS-terminating reverse proxy in front of both services. The compose ports bind to `127.0.0.1`. Set `FORWARD_HEADERS_STRATEGY=native` only behind a trusted proxy so rate limits see client IPs.
4. Start the stack, sign in as the admin, then remove `ADMIN_PASSWORD` from the environment. The bootstrap admin is created only when no admin exists.
5. Load the real catalogue through the admin dashboard or an import script. Production starts with roles, locations and units only.

`NEXT_PUBLIC_*` values are compiled into the frontend, so changing them requires rebuilding the image.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` (`dev` in compose) | `dev` or `prod` |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | required in prod | PostgreSQL connection |
| `DB_POOL_SIZE` | 15 | Connection pool size |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | localhost, 6379 | Cache and rate limiting. The API keeps working without Redis |
| `JWT_SECRET` | required in prod | At least 32 bytes |
| `JWT_TTL_MINUTES` | 720 | Session length |
| `CORS_ALLOWED_ORIGINS` | empty in prod | Comma-separated origins; `*` is refused in prod |
| `PUBLIC_API_BASE_URL` | from request | Origin used in upload URLs |
| `UPLOAD_DIR`, `UPLOAD_MAX_SIZE`, `UPLOAD_MAX_BYTES` | 5 MB | Upload storage and limit |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | unset | Online payments |
| `UNPAID_ORDER_EXPIRY_MINUTES` | 60 | Cancel unpaid online orders; 0 disables |
| `SMS_WEBHOOK_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` | unset | OTP delivery |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | unset, gpt-4o-mini | Assistant model |
| `CATALOG_CACHE_TTL` | 120 | Seconds |
| `RATE_LIMIT_ENABLED`, `RATE_LIMIT_AUTH`, `RATE_LIMIT_OTP`, `RATE_LIMIT_GUEST_WRITE`, `RATE_LIMIT_ASSISTANT`, `RATE_LIMIT_UPLOAD`, `RATE_LIMIT_DEFAULT` | see `application.yml` | Rate limits |
| `API_DOCS_ENABLED` | false in prod | Expose Swagger |
| `API_INTERNAL_URL` | | Frontend server-side URL for the backend |

## Integrations

**Razorpay.** Enable automatic capture. Add a webhook to `https://<api>/api/v1/payments/razorpay/webhook` for `payment.captured`, `order.paid`, `payment.failed`, `refund.processed` and `refund.failed`. The web frontend does not yet open Razorpay Checkout, so leave the keys unset (online checkout then returns 503) until that step is added.

**SMS.** The backend POSTs `{"to":"+91...","message":"...","senderId":"..."}` with `Authorization: Bearer <SMS_API_KEY>` to `SMS_WEBHOOK_URL`. Point it at a small relay for your provider, or implement `SmsSender`. Indian SMS requires DLT-registered templates.

## Operations

- Health: `/actuator/health/liveness`, `/actuator/health/readiness` (backend) and `/api/health` (frontend).
- Logs are JSON (ECS format) on stdout in prod.
- Migrations run on startup through Flyway. Add new ones as `V3__*.sql` and later in `db/migration`.
- Back up PostgreSQL (`pg_dump`) and the `uploads` volume daily and test restores.
- The backend is stateless apart from uploads. For several replicas, move uploads to shared or object storage.
- Rotate `JWT_SECRET` to sign everyone out.
