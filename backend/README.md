# Tomato Live Backend

Order, payment, dispatch, rider-location, tracking, and support APIs for a single-city delivery service. The backend is a modular Express service backed by PostgreSQL, Redis, and BullMQ.

## Architecture

```text
Client ──JWT──> Express API ──> PostgreSQL
                    │               │
                    ├── location ──> Redis GEO + online TTL
                    ├── READY order ──> BullMQ dispatch worker
                    ├── order events ──> Redis Pub/Sub ──> SSE clients
                    └── signed payment webhook
```

- A `READY` transition enqueues dispatch; rider search and offer creation do not run in the HTTP request.
- Dispatch ranks online riders in the configured radius and offers to one rider at a time. An offer expires after 30 seconds by default, then the queue cascades to the next eligible rider.
- Offer acceptance locks the offer, order, and rider rows in one PostgreSQL transaction. The order can be assigned only once, and `activeLoad` cannot exceed rider capacity. Delivery/cancellation releases the rider's load.
- GPS pings update Redis GEO and an expiring online key. A rider with no ping for 60 seconds is excluded from dispatch. Rider updates recalculate ETA and publish tracking events.
- Support answers are built from database-backed order diagnostics. Gemini is an optional rephrasing layer; its output is accepted only when order ID, lifecycle/payment statuses, ETA, and (for location questions) rider identity/location match the tools. On provider failure or failed fact checks, the service logs a warning and uses the deterministic grounded answer.

## Run locally (PowerShell)

Requirements: Node.js 20+, npm, Docker Desktop, and ports 5432/6380 available.

```powershell
cd backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d
npm install
npm run db:push
npm run dev
```

The API listens on `http://localhost:3000`; health is `GET /health`, Swagger UI is `/docs`, and the OpenAPI document is `/openapi.json`.

`db:push` is convenient for an existing local development database. Back up any data you need before changing a database schema. For a **new, empty** production database, apply the checked-in migrations with `npm run db:deploy`. If an existing database was created with `db:push` and has no migration history, baseline it deliberately before using `migrate deploy`; do not run a fresh initial migration over existing tables.

```powershell
npm run build
npm start
```

On Windows, Prisma Client generation can fail with `EPERM` if another local Node process is using the generated query-engine DLL. Stop the backend you own from its terminal before rebuilding, then rerun `npm run build`; do not stop another user's server.

## Configuration and deployment safety

See [.env.example](./.env.example). The sample values are for local development only.

- Set unique, random `JWT_SECRET` and `PAYMENT_WEBHOOK_SECRET` values (at least 32 characters) in production.
- `ENABLE_EVAL_HOOKS` must be `false` in production. Evaluation actor creation is intentionally unauthenticated and must not be exposed on a live deployment.
- Use `ENABLE_EVAL_HOOKS=true` and `PAYMENT_WEBHOOK_SECRET=whsec_aiopen_r2_test` only for the automated local evaluation contract.
- Keep Postgres and Redis private to the application network. Configure CORS to trusted origins before exposing the API publicly.
- The initial migration creates the schema on an empty database and includes nullable `User.passwordHash` for password-based accounts.

## API contract

All protected endpoints use `Authorization: Bearer <JWT>`. Roles are `CUSTOMER`, `RESTAURANT`, `RIDER`, and `ADMIN`; resource reads and mutations are limited to the owning actor (admins can access all orders). Errors use one shape:

```json
{ "error": { "code": "PAYMENT_REQUIRED", "message": "Order cannot be accepted before payment succeeds" } }
```

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/register` | Register a customer, restaurant, or rider and return a JWT |
| `POST /api/auth/login` | Verify email/password and return a JWT |
| `POST /api/orders` | Create an order; requires `Idempotency-Key` |
| `GET /api/orders/:id` | Read an owned order |
| `POST /api/orders/:id/status` | Request a legal state transition |
| `GET /api/orders/:id/track` | Subscribe to an owned order using SSE |
| `POST /api/riders/:id/location` | Submit a rider GPS ping |
| `GET /api/riders/:id/offers` | List a rider's live offers as `{ "offers": [{ "offer_id", "order_id" }] }` |
| `POST /api/riders/:id/offers/:offerId/accept` | Atomically accept an offer |
| `POST /api/payments/webhook` | Verify and process a signed payment event |
| `POST /api/support/ask` | Answer an order question from real order/dispatch data |
| `POST /api/eval/actors` | Seed test actors when the evaluation hook is enabled |

Order states are `PLACED → ACCEPTED → READY → PICKED_UP → DELIVERED`; valid cancellations are enforced by the state machine. Restaurants accept paid orders and mark them ready; only the assigned rider can mark them picked up or delivered. Customers can cancel their own eligible order, and admins can perform valid transitions. A restaurant cannot accept an unpaid order. An idempotency key replay returns the original order only when the customer and payload match; reuse with a different payload returns `409 IDEMPOTENCY_KEY_REUSED`.

### Payment webhook signing

The webhook body is `{"id":"evt-1","type":"payment.succeeded","data":{"order_id":"<uuid>","amount":100}}`. Sign the exact UTF-8 raw body with HMAC-SHA256 over `<unix-seconds>.<raw-body>`, and send `X-Signature: t=<unix-seconds>,v1=<hex>`. Signatures older than five minutes, invalid signatures, amount mismatches, and non-payable orders are rejected. A successfully processed event ID is recorded so a replay returns `duplicate_ignored`.

### Live tracking

`GET /api/orders/:id/track` is an authenticated SSE stream. It emits an initial `snapshot` and subsequent `order.status`, `payment.succeeded`, `dispatch.offered`, `rider.assigned`, and `rider.location` events, plus 15-second keepalives. The subscriber is established before reading the snapshot so updates during connection setup are buffered and delivered after the snapshot. Browser clients that need a bearer header can use `fetch()` streaming or an EventSource implementation that supports headers.

## Tests and load simulation

Start the API, Postgres, and Redis first. Tests call a running service; they do not start infrastructure or the server automatically.

```powershell
# Optional: run tests on an isolated port/queue while another local API is running
$env:PORT = "30364"
$env:NODE_ENV = "test"
$env:BULLMQ_PREFIX = "tomato-test"
npm run dev

# In another PowerShell window
$env:TEST_BASE_URL = "http://localhost:30364"
npm test

# Defaults: 100 moving riders, 300 orders, and a 120-second offer-acceptance window
npm run simulate
```

The simulator creates and pays orders, moves riders every five seconds, polls offers while orders are being created (so initial 30-second offers are not missed), accepts offers, and checks persisted assignment/capacity invariants. Tune it with `SIM_BASE_URL`, `SIM_RIDERS`, `SIM_ORDERS`, `SIM_CAPACITY`, and `SIM_DURATION_MS`. The summary reports order-creation time, assigned orders, accepted offers, double assignments, capacity violations, GPS ticks, and total elapsed time.

## Walkthrough notes

- **Why can one order not go to two riders?** Acceptance serializes on the PostgreSQL order row; the winner assigns the rider and cancels competing offers in the same transaction.
- **What if a rider accepts after 30 seconds?** The acceptance transaction marks an expired offer `EXPIRED` and returns `409 OFFER_EXPIRED`; the expiry worker cascades to the next rider.
- **How do location writes scale?** High-frequency coordinates go to Redis GEO with a short-lived online key. PostgreSQL stores a diagnostic snapshot and durable actor/order data; Redis Pub/Sub distributes tracking events.