# MaterialsCart API

Base URL: `http://localhost:8080/api/v1` (local). All bodies are JSON with the camelCase shapes defined in `shared/types.ts`. The client contract is `shared/api.ts`.

Interactive docs (dev profile, or `API_DOCS_ENABLED=true` in prod): `/swagger-ui.html`, OpenAPI JSON at `/v3/api-docs`. Health: `/actuator/health`.

Conventions:

- Money is in rupees. `gstRate` and `commissionRate` are percentages (`18`, `5`).
- Timestamps are ISO-8601 UTC. `scheduledDate`, `requiredBy`, `validUntil` and `expiresAt` accept `YYYY-MM-DD` or an ISO date-time.
- `Product.brand` is the brand name and `Product.unit` is the unit code.
- Optional fields are omitted when empty; nullable fields are `null`.

## Authentication

Send `Authorization: Bearer <token>`. Tokens are HS256 JWTs valid for 12 hours by default. An invalid, expired or revoked token returns `401`.

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/login` | `{email, password}` | `Session` |
| POST | `/auth/register` | `RegisterInput` | `Session` |
| POST | `/auth/otp/request` | `{phone}` | `{sent, demoCode?}` |
| POST | `/auth/otp/verify` | `{phone, code}` | `Session` |
| GET | `/auth/me` | | `Session` or `401` |
| POST | `/auth/logout` | | `204` |

- Registration accepts `customer`, `contractor` or `supplier`. A supplier registration also creates a supplier in `draft` status.
- Passwords need 8 to 72 characters. Phone numbers are 10-digit Indian mobile numbers.
- OTP codes have 6 digits, expire after 5 minutes and allow 5 attempts. `demoCode` is returned only in the dev profile. In prod, OTP returns `503 SMS_UNAVAILABLE` when no SMS provider is configured, and unknown numbers get the same `{sent: true}` response.
- Logout revokes the presented token. Suspension and role changes revoke all of that user's tokens.

```bash
curl -X POST http://localhost:8080/api/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"customer@demo.materialscart.test","password":"Demo@1234"}'
```

## Errors

```json
{ "status": 409, "code": "OUT_OF_STOCK", "message": "Washed M-Sand: Only 40 available" }
```

| Status | Codes |
|---|---|
| 400 | `BAD_REQUEST`, `VALIDATION_ERROR`, `INVALID_COUPON`, `COD_UNAVAILABLE`, `OTP_EXPIRED`, `INVALID_SIGNATURE` |
| 401 | `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `INVALID_OTP` |
| 403 | `FORBIDDEN`, `ACCOUNT_SUSPENDED` |
| 404 | `NOT_FOUND` (also used for other users' private records) |
| 409 | `CONFLICT`, `IN_USE`, `EMAIL_TAKEN`, `PHONE_TAKEN`, `ALREADY_REVIEWED`, `OUT_OF_STOCK`, `UNAVAILABLE`, `NOT_SERVICEABLE`, `INVALID_TRANSITION`, `PAYMENT_PENDING` |
| 413 / 415 | `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_FILE` |
| 429 | `RATE_LIMITED` |
| 502 / 503 | `PAYMENT_GATEWAY_ERROR`, `PAYMENT_GATEWAY_UNAVAILABLE`, `SMS_UNAVAILABLE` |
| 500 | `INTERNAL_ERROR` |

Default rate limits: 600 requests/min per IP, 20 auth requests/min per IP, 10 logins per 5 min per email, 5 OTPs per 10 min per phone, 10 guest writes/min, 30 assistant and 20 upload requests/min.

## Snapshot

`GET /snapshot` returns every collection, scoped to the caller.

| Caller | Visible data |
|---|---|
| Guest | Active categories and products, brands, units, reviews, active coupons, live offers, verified suppliers with private fields blanked |
| Customer, contractor | Public data plus their own user, addresses, orders, payments, deliveries, quotations, projects, tickets and conversations. Suppliers they bought from include GSTIN and address for invoices |
| Supplier | Public data plus their full supplier record, all their offers and products, their orders, deliveries, payouts and share of payments, and quotations they were invited to (own response only; buyer contact after acceptance) |
| ops | Catalogue, suppliers, coupons, orders, deliveries, payments, quotations |
| support | Catalogue, suppliers, users, orders, deliveries, payments, tickets |
| admin | Everything except other users' assistant conversations |

## Collections (CRUD)

- `POST /{collection}` with `NewEntity` returns the created entity (`200`).
- `PATCH /{collection}/{id}` with a partial entity returns the updated entity.
- `DELETE /{collection}/{id}` returns `204`.

Only allow-listed fields are written. Server-owned fields sent on create (`number`, `status`, `used`, `author`, ...) are ignored. Changing a protected field on update returns `403`.

| Collection | Who can write | Notes |
|---|---|---|
| `users` | Self; admin | Self: `name`, `phone`, `company`, `gstin`, `wishlist`. Admin: also `email`, `status`, `role`, `supplierId`, `password`. Nobody can edit another user's wishlist |
| `suppliers` | Admin; the supplier itself | Supplier may edit business details only in `draft`/`rejected` and may only move to `pending`. Delivery settings, service areas and `codAllowed` are editable unless suspended. `commissionRate`, `owned`, `rating` are admin-only |
| `categories`, `units` | admin, ops | Deleting is refused while products use them |
| `brands` | admin, ops; suppliers may create | |
| `products` | admin, ops; suppliers | Suppliers may create, and edit products only they sell. Merchandising fields are staff-only |
| `offers` | admin, ops; owning supplier | One offer per product and supplier |
| `coupons`, `payouts` | admin | |
| `addresses`, `projects`, `conversations` | Owner | |
| `reviews` | Buyer of a delivered product; admin, ops may moderate | One per user and product |
| `tickets` | Guests may create; owner; admin, support | Append replies by sending the existing `messages` plus new ones. Owners may set `open` or `resolved` |
| `quotations` | Guests may create; owner; invited supplier; admin, ops | Owner accepts (`{status:"accepted", acceptedSupplierId}`) or closes. Supplier submits their entry in `responses` |
| `payments` | admin (PATCH only) | `reconciled` and the `status` of existing refunds |
| `orders`, `deliveries` | Nobody | Use the action endpoints below |

```bash
curl -X PATCH http://localhost:8080/api/v1/users/customer -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"wishlist":["p1","p28"]}'
```

## Catalogue

`GET /catalog/products` (public, cached in Redis)

| Param | Meaning |
|---|---|
| `q` | Free text, understands synonyms and phrases like `under 500` |
| `category`, `subcategory` | Slug or id |
| `brand` | Comma-separated brand names |
| `supplier` | Comma-separated supplier ids |
| `minPrice`, `maxPrice` | Price range |
| `location` | Location id used to pick the best offer (default `coimbatore`) |
| `availableOnly` | Only in-stock offers delivering to `location` |
| `sort` | `relevance`, `price_asc`, `price_desc`, `rating`, `newest` |
| `page`, `pageSize` | 1-based page, size 1 to 100 (default 12) |

Response: `{items: [{product, offer, supplier, offerCount, available, category}], total, page, pages, pageSize, sort}`.

`GET /catalog/products/{slug}?location=` returns `{product, category, subcategory?, listing?, offers: [{offer, supplier, available}], reviews}`.

`GET /locations` returns `Location[]`.

## Checkout and orders

`POST /checkout` (customer or contractor)

```json
{
  "items": [{ "offerId": "o2-kongu", "qty": 20 }],
  "couponCode": "BUILD5",
  "addressId": "a1",
  "deliverySpeed": "standard",
  "scheduledDate": "2027-01-10",
  "method": "cod"
}
```

Returns `CheckoutResult` with one order per supplier. Pricing follows `shared/pricing.ts`. Commission is `(subtotal - discount) * commissionRate%`. COD is limited to ₹50,000 and to suppliers that allow it.

`POST /orders/{id}/actions`

| Action | Who | Effect |
|---|---|---|
| `{type:"accept"}` | seller, ops, admin | `placed` → `accepted` (online orders must be paid) |
| `{type:"reject", reason}` | seller, ops, admin | `placed` → `rejected` |
| `{type:"advance", status}` | seller, ops, admin | `accepted` → `packed` → `dispatched` (needs vehicle and driver) |
| `{type:"cancel", reason}` | buyer, ops, admin | Before dispatch → `cancelled` |
| `{type:"return", reason}` | buyer, ops, admin | `delivered` → `return_requested` within 7 days |
| `{type:"resolve_request", approve}` | seller, ops, admin | `returned`, or back to `delivered` |

Rejection, cancellation and approved returns restore stock and create a refund when the payment was collected.

`PATCH /deliveries/{id}/status` (seller, ops, admin) takes a `DeliveryUpdate`.

- `assigned` and `in_transit` require `vehicleNumber`, `driverName`, `driverPhone`.
- `in_transit` moves the order to `dispatched` (packing it first if needed).
- `delivered` requires `proof.receivedBy` and completes the order.
- `failed` logs a timeline event; the delivery can be retried.
- `cancelled` (staff only, before dispatch) cancels the order.

## Payments

| Method | Path | Description |
|---|---|---|
| GET | `/payments/config` | `{gateway, enabled, keyId}` |
| POST | `/payments/razorpay/verify` | `{razorpayOrderId, razorpayPaymentId, razorpaySignature}` → `Payment` |
| POST | `/payments/razorpay/webhook` | Razorpay webhook, verified with `X-Razorpay-Signature` |

Online checkout creates a Razorpay order and returns its id in `payment.reference` with status `pending`. Open Razorpay Checkout with that order id, then call `/payments/razorpay/verify`. Handled webhook events: `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`. Without gateway keys, online checkout returns `503`. Unpaid online orders are cancelled after 60 minutes.

## Uploads

`POST /uploads` (signed in), multipart field `file`. PNG, JPEG, WebP or PDF up to 5 MB, detected by content. Returns `{url}` pointing at `GET /uploads/{name}`.

`POST /uploads?private=true` stores the file privately and returns a URL for `GET /uploads/private/{name}`. Only the uploader and staff with a Find Professionals permission can open it. Contractor documents, verification evidence and dispute evidence must be private uploads made by the caller.

## Find Professionals

This module has its own endpoints and is excluded from `/snapshot` and the CRUD collections. Types are in `shared/professionals/types.ts`.

- `GET /professionals` (optional auth) returns `ProSnapshot`: contractors, documents, specialisations, service areas, projects, media, verification log, reviews, review checks, moderation records and enquiries. Guests receive published records only. Private fields are blanked for callers who may not see them.
- `POST /professionals/actions` runs one command, `{ "type": "...", ...fields }`, and returns `{id}` (plus `number` and `count` for `enquiry.create`). Every command is written to the audit log.

| Caller | Commands |
|---|---|
| Contractor (own business) | `contractor.save`, `contractor.submit`, `document.add`, `document.remove`, `project.save`, `project.remove`, `review.reply`, `review.dispute`, `enquiry.update`, `enquiry.quote` |
| Guest, customer or contractor | `enquiry.create` (up to 4 verified contractors) |
| Customer or contractor | `enquiry.respond`, `review.redeem`, `review.submit`, `review.withdraw` |
| `professionals` | `contractor.decide`, `document.decide`, `enquiry.update`, `enquiry.quote` |
| `project_verification` | `verification.log`, `verification.advance`, `verification.invite` |
| `review_moderation` | `review.moderate`, `dispute.resolve` |
| `sponsorship` (admin only) | `sponsor.set` |

Verification stages run `submitted` → `documentation_review` → `customer_contact_pending` → `site_verification_pending` → `verified`, and any open stage can move to `rejected`. `site_verification_pending` needs a confirming call. `verified` also needs a verified contractor, consent to publish, a site visit with evidence and at least one photo. Calls and site visits recorded before a rejection do not count. A later call that withdraws consent unpublishes the project.

Ratings are not stored. Clients derive them from published reviews of verified projects, and no command sets them.

## Assistant

`POST /assistant` with `{message, state}` returns `AssistantReply`. `engine` is `openai` when the model chose products, otherwise `rules`.

## Other

- `GET /cart`, `PUT /cart`: server-side `Cart` for the signed-in user.
- `GET /admin/audit-log?limit=100`: recent audit entries (admin).
