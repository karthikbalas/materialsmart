# Testing

## Static checks and unit tests

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # Vitest unit tests in tests/*.test.ts
npm run build       # Production build
```

Unit tests cover catalogue search and filters, bulk pricing, coupons, GST, delivery pricing, the order lifecycle, refunds, role permissions, registration and OTP, invoice generation and assistant behaviour. `tests/professionals.test.ts` covers contractor search, privacy scoping, the verification workflow, review consent and moderation, and contractor enquiries.

## End-to-end smoke test

Start the app in demo mode, then in a second terminal:

```bash
npm run test:e2e
```

It needs Node 22+ and Chrome or Edge. Set `CHROME_PATH` if the browser is not found, `BASE_URL` to target another server, and `SHOTS=./shots` to save screenshots. The test runs search, compare, cart, checkout and the assistant, opens every account, supplier and admin page, and checks for console errors and horizontal overflow at 390, 820, 1024 and 1366 px.

## Backend

```bash
cd backend
mvn verify
```

Set `TEST_DB_URL` to a disposable PostgreSQL database to include the API integration test. See `backend/README.md`.

## Manual walkthrough

1. Sign in as **Customer**, add products from two suppliers, apply `BUILD5` and check out.
2. Sign in as **Supplier**, accept the order, mark it packed, assign a vehicle and driver, dispatch and record proof of delivery.
3. As **Customer**, download the invoice and request a return.
4. As **Admin**, approve the pending supplier, reconcile a payment and advance a refund.
5. Sign in as **Support** and confirm that only permitted admin sections are available.
6. Register a new supplier and submit business verification.
7. Open `/professionals`, filter by city and budget, compare two contractors and request a quotation.
8. As **Customer**, open `/account/professionals`, accept a quotation and write a review. Claim a second project with `DEMK2345AB`.
9. As **Contractor**, open `/contractor`, send a quotation, add a completed project and reply to a review.
10. As **Operations**, record a customer call and a site visit under Project verification, publish the project, moderate the pending review and resolve the dispute. Sponsorship is available only to **Admin**.
