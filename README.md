# MaterialsCart

A construction materials marketplace launching in Coimbatore, Tamil Nadu. It combines MaterialsCart-owned inventory with third-party suppliers and serves customers, contractors, suppliers and administrators.

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, React Hook Form, Zod, Lucide
- **Backend:** Java 21, Spring Boot 3.5, PostgreSQL, Flyway, Redis, JWT
- **AI:** built-in rule-based assistant with optional OpenAI integration

## Quick start (demo mode)

Requires Node.js 20.9 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. No configuration is needed. The app runs in **demo mode**, stores data in your browser and shows a banner saying so. Suppliers, prices, stock, orders and payments are sample data. Use the banner to reset it.

### Demo accounts

The login page has one-click buttons for each role. The password for every account is `Demo@1234`.

| Role | Email |
|---|---|
| Customer | `customer@demo.materialscart.test` |
| Contractor | `contractor@demo.materialscart.test` |
| Supplier | `supplier@demo.materialscart.test` |
| Admin | `admin@demo.materialscart.test` |
| Operations | `ops@demo.materialscart.test` |
| Support | `support@demo.materialscart.test` |

Demo coupons: `BUILD5`, `KOVAI500`, `BULK10K`, `DIRECT8`.

In **Find Professionals** (`/professionals`), the contractor account manages Ramesh Constructions. The customer account can review one linked project at `/account/professionals` and can claim another with the demo invite code `DEMK2345AB`. All contractors, projects and reviews there are fictional and labelled as demonstration data.

## Full stack (live mode)

```bash
docker compose up --build
```

This starts PostgreSQL, Redis, the Spring Boot API (http://localhost:8080, Swagger at `/swagger-ui.html`) and the frontend in live mode with the same demo data. Find Professionals is the exception: its directory starts empty in live mode, so register a contractor at `/contractor` and approve it as an admin. If port 5432 is taken, set `DB_HOST_PORT`.

To run without Docker, start the backend as described in [backend/README.md](backend/README.md), then set `NEXT_PUBLIC_API_MODE=live` in `.env.local` and run `npm run dev`.

## Configuration

Copy `.env.example` to `.env.local` for local development or to `.env` for docker compose. `NEXT_PUBLIC_*` values are fixed at build time, so rebuild after changing them. Secrets such as `OPENAI_API_KEY`, `JWT_SECRET` and `RAZORPAY_KEY_SECRET` stay on the server.

## Documentation

| Topic | Location |
|---|---|
| REST API | [docs/API.md](docs/API.md) |
| Testing | [docs/TESTING.md](docs/TESTING.md) |
| Deployment | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| Backend setup and known gaps | [backend/README.md](backend/README.md) |
| Database schema | `backend/src/main/resources/db/migration/V1__schema.sql`, `V3__professionals.sql` |
| Database seed data | `backend/src/main/resources/db/seed/V2__seed.sql` |
| Frontend demo data | `src/services/mock/catalog-seed.ts`, `src/services/mock/seed.ts`, `src/services/mock/professionals/seed.ts` |
| CI | `.github/workflows/ci.yml` |

## Project structure

```
shared/            Framework-free TypeScript, reusable by a React Native app
  tokens.ts          Design tokens (colours, radius, spacing)
  types.ts, api.ts   Domain model and API contract
  http.ts            REST client for the Spring Boot API
  pricing.ts         Bulk pricing, coupons, GST, delivery charges
  catalog.ts         Natural-language search, filters, sorting
  orders.ts          Order lifecycle and payment methods
  estimate.ts        Preliminary material estimates
  assistant.ts       Rule-based shopping assistant
  professionals/     Contractor entities, cities, verification rules, ratings, search
src/
  app/               Routes: (shop) storefront and account, supplier, contractor, admin, api
  components/        UI kit, layout, catalogue, cart, checkout, account, professionals, portal, assistant
  services/          API selection, mock implementation, Razorpay checkout
  state/store.tsx    Session, cart, compare list and data cache
  state/professionals.tsx  Find Professionals data and actions
  lib/               Environment, formatting, PDF invoices
backend/           Spring Boot API
tests/             Unit and end-to-end tests
public/images/     Photography and CREDITS.txt
```

UI code only talks to `getApi()` in `src/services/index.ts`. Both the mock and the REST client implement `MaterialsCartApi`, so switching data sources needs no UI changes.

Each cart line refers to one supplier's offer. Checkout creates one order per supplier, each with its own delivery, invoice and status.

## Features

- **Storefront:** homepage, location-aware catalogue, search suggestions, filters, sorting, pagination, product comparison, product pages with multiple supplier offers and bulk pricing.
- **Cart and checkout:** supplier grouping, save for later, coupons, GST, delivery estimates and scheduling, split orders, invoices.
- **Account:** registration, password and OTP login, profile, addresses, orders and tracking, cancellations, returns, refunds, wishlist, projects, quotes, support.
- **Supplier portal:** verification, products and images, stock, pricing, bulk discounts, orders, deliveries, quotations, reports, payouts.
- **Admin:** analytics, orders, deliveries, customers, suppliers, catalogue, categories, units, inventory, payments, reconciliation, commissions, coupons, support and role-based team access.
- **Find Professionals:** contractor directory with location, specialisation, experience, budget and rating filters; profiles, verified project portfolios, comparison and quotation requests; a contractor dashboard; and admin tools for project verification, review moderation, disputes and sponsored listings.
- **Assistant and planner:** guided project estimates, brand comparison, supplier prices and explained recommendations drawn from the catalogue.

### Find Professionals rules

- A project is published only after documentation review, a customer call confirming the work and consent to publish, and a site check with evidence. The exact site address and the customer's contact details are never published. The locality appears only with the customer's consent, and materials only when staff have verified them.
- Only the customer linked to a verified project through a one-time invite code can review it. Each project takes one review, which needs consent and passes moderation before it appears.
- Ratings are calculated from published reviews. Contractors can reply or raise one dispute per review; a dispute does not hide the review. Staff can remove a review only for a listed policy reason.
- Sponsored listings appear in a separate labelled row and do not affect ratings or ranking.
- To open a new city, add it to `CITIES` in `shared/professionals/index.ts` and to the `professional_cities` table in a new migration.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e   # against a running demo-mode server
```

## Brand

Industrial Yellow `#FDA900`, Steel Grey `#777777`, Graphite Black `#171717`, background `#F4F4F4`, cards `#FFFFFF`, borders `#D9D9D9`. Edit `shared/tokens.ts` to change them.

## Before a commercial launch

- Deploy in live mode and follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- Configure Razorpay, an SMS provider for OTP and, optionally, OpenAI.
- Replace sample suppliers, prices and generic photography with real listings.
- Set the contact phone and social links, and have the policy pages reviewed legally.
- Review the known gaps in [backend/README.md](backend/README.md), notably password reset, notifications, private document storage and supplier payouts.
- Material estimates are preliminary. They do not replace a structural engineer's specifications.
