# MaterialsCart backend

Java 21, Spring Boot 3.5, JdbcTemplate, PostgreSQL, Flyway and Redis. See `docs/API.md` and `docs/DEPLOYMENT.md`.

## Run locally

```bash
docker compose up -d postgres redis          # from the repo root
cd backend
SPRING_PROFILES_ACTIVE=dev mvn spring-boot:run
```

PowerShell: `$env:SPRING_PROFILES_ACTIVE='dev'; mvn spring-boot:run`

Without a profile the app starts in `prod` mode and refuses to boot unless database settings and `JWT_SECRET` are provided.

## Tests

```bash
mvn -B test
```

Unit tests cover pricing, the order state machine, JWT, Razorpay signatures and REST calls, rate-limit fallback and upload detection. `ApiIntegrationTest` exercises the whole API and runs when `TEST_DB_URL` points at a disposable PostgreSQL database (optional `TEST_DB_USER`, `TEST_DB_PASSWORD`). CI runs it.

## Demo accounts (dev profile only)

Password for all accounts: `Demo@1234`

| Role | Email | Phone |
|---|---|---|
| customer | customer@demo.materialscart.test | 9000000001 |
| contractor | contractor@demo.materialscart.test | 9000000002 |
| supplier (Kongu Building Supplies) | supplier@demo.materialscart.test | 9000000003 |
| admin | admin@demo.materialscart.test | 9000000004 |
| ops | ops@demo.materialscart.test | 9000000005 |
| support | support@demo.materialscart.test | 9000000006 |

Coupons: `BUILD5`, `KOVAI500`, `BULK10K`, `DIRECT8`. The seed mirrors the frontend mock catalogue (61 products, 100 offers, 9 suppliers, sample orders). Seeded online payments are marked `gateway: "demo"`. Find Professionals has no seed data and starts empty.

## Layout

`com.materialscart`: `auth`, `security`, `data` (snapshot and CRUD), `catalog`, `order`, `payment`, `professionals`, `upload`, `assistant`, `common`.

Migrations: `db/migration/V1__schema.sql` (schema plus roles, permissions, locations, units), `db/seed/V2__seed.sql` (dev only) and `db/migration/V3__professionals.sql` (Find Professionals tables, permissions and cities). Start future migrations at V4.

## Implemented

- Every endpoint in `shared/api.ts`, plus paginated catalogue search, locations, cart, audit log and Razorpay verification.
- BCrypt passwords, HS256 JWT with revocation, role permissions loaded from the database, ownership scoping and field allow-lists.
- Transactional checkout with row locks, bulk tiers, coupons, per-item GST, per-supplier delivery, split orders and commission.
- Order and delivery state machines with restocking and refunds.
- Razorpay order creation, signature verification, idempotent webhooks, automatic refunds and expiry of unpaid orders.
- OTP with hashed codes and attempt limits.
- Redis-backed rate limiting and catalogue cache, secure uploads, CORS, audit log, OpenAPI, health checks.
- Find Professionals: contractor onboarding, project verification workflow, verified reviews, moderation, disputes, enquiries, sponsorship and private uploads for documents and evidence.
- Assistant with the same rules as `shared/assistant.ts` and optional OpenAI product selection.

## Known gaps and deviations

- **Online payment UI.** The web app opens Razorpay Checkout from the order confirmation and order detail pages. This has not been exercised against a real Razorpay account.
- **Support role.** Support has read-only access to users; only admins can suspend accounts.
- **Checkout** is limited to customer and contractor accounts.
- **SMS.** Only a generic HTTP relay is included; there is no direct MSG91 or Twilio adapter.
- **Account recovery.** No password reset, email verification or proof of phone ownership at registration or on phone change.
- **Notifications.** No email, SMS or push notifications for orders, quotes or tickets.
- **Uploads** live on local disk and are never garbage-collected. Public uploads, including supplier documents and photos of unpublished projects, are readable by anyone holding the random URL. EXIF location data is not stripped from photos.
- **Find Professionals.** `/professionals` is unpaginated and filtered in the browser, so a national rollout will need server-side search. Staff pass review invite codes to customers by hand. Fraud checks are simple signals for moderators. Sponsorship payments are recorded by reference only. The rules in `ProfessionalsService` and `ProfessionalsView` mirror `src/services/mock/professionals/engine.ts` and must be kept in sync by hand.
- **Scale.** `/snapshot` is unpaginated, and catalogue search and the assistant load the live catalogue into memory. This suits thousands of products, not hundreds of thousands.
- **Coupons.** All active coupon codes are visible in the public snapshot because the client validates them. Usage is not restored after cancellation.
- **Refunds.** Automatic Razorpay refunds are attempted once. Failures stay `initiated` for manual handling. COD refunds are manual.
- **Payouts** are recorded manually; there is no settlement automation or bank transfer.
- **Gateway call inside the checkout transaction** holds inventory locks while Razorpay responds.
- **Duplicated logic.** Pricing, search and assistant rules are Java ports of `shared/*.ts` and must be kept in sync by hand.
- **OpenAPI** describes generic CRUD bodies as untyped JSON.
- **Assistant.** OpenAI is used for product search only; project estimates always use the rules engine. `POST /assistant` does not store history; the client saves it through `/conversations`.
- **Reviews** require a delivered purchase. `carts` is exposed only through the extra `/cart` endpoint.
- Docker images and the Redis-backed code path were not exercised in the environment where this was built.
