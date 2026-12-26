# 🍅 Tomato Live — Real-Time Food Delivery Platform

\<p align="center">   \<strong>A Full-Stack Food Delivery & Real-Time Rider Dispatch System\</strong>   \<br/>   Built with React, Node.js, Express, PostgreSQL, Redis, and BullMQ. \</p>

\<p align="center">   \<img src="[https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge\&logo=react\&logoColor=black)" alt="React"/>   \<img src="[https://img.shields.io/badge/TypeScript-Enabled-3178C6?style=for-the-badge&logo=typescript&logoColor=white](https://img.shields.io/badge/TypeScript-Enabled-3178C6?style=for-the-badge\&logo=typescript\&logoColor=white)" alt="TypeScript"/>   \<img src="[https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge\&logo=nodedotjs\&logoColor=white)" alt="Node.js"/>   \<img src="[https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge\&logo=postgresql\&logoColor=white)" alt="PostgreSQL"/>   \<img src="[https://img.shields.io/badge/Redis-7-DC382D?style=for-the-badge&logo=redis&logoColor=white](https://img.shields.io/badge/Redis-7-DC382D?style=for-the-badge\&logo=redis\&logoColor=white)" alt="Redis"/> \</p>

---

## 🚀 Overview

**Tomato Live** is a full-stack, single-city food delivery platform designed to demonstrate how modern food delivery systems handle order processing, payment verification, restaurant operations, rider dispatch, and real-time delivery tracking.

The platform provides three primary experiences:

- **Customer:** Place orders, complete mock payments, monitor order status, track riders, and interact with support.
- **Restaurant:** Accept paid orders and update their preparation status.
- **Delivery Rider:** Receive delivery offers, submit GPS locations, accept assignments, and complete deliveries.

Beyond basic CRUD operations, Tomato Live focuses on backend engineering challenges such as asynchronous processing, concurrency control, idempotency, distributed coordination, and real-time event streaming.

> ⚠️ **Development Notice:** This repository is a local development and evaluation project. Evaluation endpoints and mock payment signing are intended for demonstrations only and must not be enabled or deployed as production credentials.

---

## ✨ Key Features

### 🛒 Customer Experience

- Customer registration and JWT authentication.
- Create food delivery orders.
- Mock payment processing.
- Track order status in real time.
- View assigned rider location and estimated arrival time.
- Ask order-related questions through the support system.

### 🍽️ Restaurant Management

- View incoming paid orders.
- Accept customer orders.
- Update order preparation status.
- Mark orders as ready for rider dispatch.

### 🛵 Rider & Delivery Management

- Rider registration and authentication.
- Submit live GPS location updates.
- Receive nearby delivery offers.
- Accept or reject timed delivery offers.
- Automatically cascade offers after expiration.
- Update delivery status to PICKED_UP and DELIVERED.

### ⚡ Real-Time Communication

- Server-Sent Events (SSE) for live order tracking.
- Redis Pub/Sub for event distribution.
- Live rider location updates.
- Order status, payment, and dispatch notifications.

### 🧠 Advanced Backend Engineering

- Idempotent order creation.
- Asynchronous rider dispatch using BullMQ.
- Redis GEO-based nearby rider discovery.
- PostgreSQL transaction-based concurrency control.
- Atomic rider offer acceptance.
- Rider capacity enforcement.
- Payment webhook signature verification.
- Duplicate payment event protection.
- Database-grounded customer support.

---

## 🏗️ System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend - React + Vite"]
        Customer["Customer Dashboard"]
        Restaurant["Restaurant Dashboard"]
        Rider["Rider Dashboard"]
    end

    subgraph Backend["Backend - Express + TypeScript"]
        API["REST API"]
        Auth["JWT Authentication"]
        Orders["Order Management"]
        Payments["Payment Webhooks"]
        Dispatch["Dispatch Service"]
        Tracking["Real-Time Tracking"]
        Support["Support Service"]
    end

    subgraph Infrastructure["Infrastructure"]
        PostgreSQL[("PostgreSQL 16")]
        Redis[("Redis 7")]
        BullMQ["BullMQ Queues"]
        Workers["Background Workers"]
    end

    Customer --> API
    Restaurant --> API
    Rider --> API

    API --> Auth
    API --> Orders
    API --> Payments
    API --> Dispatch
    API --> Tracking
    API --> Support

    Orders --> PostgreSQL
    Payments --> PostgreSQL
    Dispatch --> PostgreSQL
    Support --> PostgreSQL

    Dispatch --> Redis
    Tracking --> Redis
    Redis --> BullMQ
    BullMQ --> Workers

    Workers --> PostgreSQL
    Workers --> Redis

    Tracking -. SSE Events .-> Customer
```

### 🔄 Order Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PLACED
    PLACED --> ACCEPTED: Payment Successful
    ACCEPTED --> READY: Restaurant Prepares Order
    READY --> DISPATCHING: Dispatch Initiated
    DISPATCHING --> ASSIGNED: Rider Accepts Offer
    ASSIGNED --> PICKED_UP: Rider Picks Up Order
    PICKED_UP --> DELIVERED: Delivery Completed
    DELIVERED --> [*]
```

The restaurant can accept paid orders and mark them ready. The dispatch system then searches for nearby available riders. Only the assigned rider can mark an order as picked up or delivered.

Eligible customer cancellations and all other status transitions are validated by the backend state machine.

---

## 🛡️ Engineering Highlights

Tomato Live implements several important backend engineering concepts.

| Engineering Concept     | Implementation                                                |
| ----------------------- | ------------------------------------------------------------- |
| Idempotency             | `Idempotency-Key` prevents duplicate order creation           |
| Asynchronous Processing | BullMQ handles background dispatch                            |
| Geospatial Search       | Redis GEO discovers nearby riders                             |
| Concurrency Control     | PostgreSQL transactions and row locking                       |
| Capacity Management     | Prevents riders from exceeding assignment limits              |
| Payment Security        | Timestamped HMAC-SHA256 webhook verification                  |
| Replay Protection       | Unique payment event IDs                                      |
| Real-Time Updates       | Redis Pub/Sub and authenticated SSE                           |
| Rider Availability      | Redis TTL expires inactive rider status                       |
| Support Intelligence    | Database-grounded diagnostics with optional Gemini rephrasing |

### Important Design Decisions

1. **Idempotent Order Creation:** Repeated requests return the original order only when the customer and payload match.

2. **Asynchronous Dispatch:** Rider discovery does not block the order HTTP request.

3. **Atomic Offer Acceptance:** PostgreSQL transactions protect order assignment and rider capacity under concurrent requests.

4. **Automatic Offer Expiration:** If a rider does not respond within the configured timeout, the system can offer the delivery to another rider.

5. **Live Rider Availability:** Riders become unavailable after 60 seconds without a location ping.

6. **Secure Payment Verification:** Webhook requests are validated using timestamped HMAC-SHA256 signatures and unique event IDs.

7. **Database-Grounded Support:** Support responses are based on actual order and dispatch diagnostics. Optional Gemini-generated wording is checked against retrieved facts.

---

## 🧰 Technology Stack

| Category                | Technologies                            |
| ----------------------- | --------------------------------------- |
| Frontend                | React 19, TypeScript, Vite              |
| Styling                 | Tailwind CSS                            |
| Backend                 | Node.js, Express.js, TypeScript         |
| Validation              | Zod                                     |
| Database                | PostgreSQL 16                           |
| ORM                     | Prisma                                  |
| Cache & Geospatial      | Redis 7, Redis GEO                      |
| Background Jobs         | BullMQ                                  |
| Real-Time Communication | Server-Sent Events (SSE), Redis Pub/Sub |
| Authentication          | JWT, bcrypt                             |
| API Documentation       | OpenAPI 3.0, Swagger UI                 |
| AI Integration          | Google Gemini (Optional)                |
| Testing                 | Vitest Integration Tests                |
| Infrastructure          | Docker, Docker Compose                  |

---

## 📁 Project Structure

```text
TOMATO/
│
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/
│   │
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.ts
│   │   │   ├── prisma.ts
│   │   │   ├── redis.ts
│   │   │   └── swagger.ts
│   │   │
│   │   ├── common/
│   │   │   ├── errors/
│   │   │   ├── middleware/
│   │   │   └── logger/
│   │   │
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── orders/
│   │   │   ├── payments/
│   │   │   ├── riders/
│   │   │   ├── dispatch/
│   │   │   ├── tracking/
│   │   │   ├── evaluation/
│   │   │   └── support/
│   │   │
│   │   └── server.ts
│   │
│   ├── scripts/
│   │   └── simulator.ts
│   │
│   ├── tests/
│   ├── docker-compose.yml
│   ├── .env.example
│   └── README.md
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── App.tsx
│   │
│   ├── .env.example
│   └── package.json
│
└── README.md
```

---

## ⚙️ Getting Started

Follow these steps to run Tomato Live locally.

### Prerequisites

Make sure you have installed:

- [Node.js 20+](https://nodejs.org/)
- [npm](https://www.npmjs.com/)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- [Git](https://git-scm.com/)

### 1. Clone the Repository

```bash
git clone https://github.com/CodeLeoX16/TOMATO.git

cd TOMATO
```

### 2. Start PostgreSQL and Redis

From the project root:

```powershell
docker compose -f backend\docker-compose.yml up -d
```

### 3. Configure and Start the Backend

```powershell
cd backend

Copy-Item .env.example .env

npm install

npm run db:push

npm run dev
```

Backend API:

```text
http://localhost:3000
```

### 4. Configure and Start the Frontend

Open another terminal from the project root:

```powershell
cd frontend

Copy-Item .env.example .env

npm install

npm run dev
```

Frontend:

```text
http://localhost:5173
```

The default frontend API URL is `http://localhost:3000`.

If your backend uses another address, update `VITE_API_BASE_URL` inside `frontend/.env`.

---

## 🎮 Try the Full Demo

Once both frontend and backend are running:

| Step | Action                            | Role       |
| ---- | --------------------------------- | ---------- |
| 1    | Seed demo actors                  | Evaluation |
| 2    | Create a new food order           | Customer   |
| 3    | Trigger mock payment              | Customer   |
| 4    | Accept the paid order             | Restaurant |
| 5    | Mark the order ready              | Restaurant |
| 6    | Receive and accept dispatch offer | Rider      |
| 7    | Submit GPS location updates       | Rider      |
| 8    | Mark order as picked up           | Rider      |
| 9    | Complete the delivery             | Rider      |
| 10   | Observe live tracking and updates | Customer   |

This workflow demonstrates the complete order-to-delivery lifecycle.

---

## 🔌 API Documentation

Tomato Live provides REST APIs for authentication, orders, payments, rider management, dispatch, tracking, and support.

### API Documentation UI

```text
http://localhost:3000/docs
```

### OpenAPI Specification

```text
http://localhost:3000/openapi.json
```

### API Endpoint Overview

| Method | Endpoint                                 | Description                     |
| ------ | ---------------------------------------- | ------------------------------- |
| GET    | `/health`                                | Check API health                |
| POST   | `/api/auth/register`                     | Register a user                 |
| POST   | `/api/auth/login`                        | Authenticate and receive JWT    |
| POST   | `/api/orders`                            | Create an idempotent order      |
| GET    | `/api/orders/:id`                        | Retrieve an owned order         |
| POST   | `/api/orders/:id/status`                 | Update order status             |
| GET    | `/api/orders/:id/track`                  | Subscribe to live tracking      |
| POST   | `/api/riders/:id/location`               | Submit rider GPS location       |
| GET    | `/api/riders/:id/offers`                 | Retrieve active delivery offers |
| POST   | `/api/riders/:id/offers/:offerId/accept` | Accept a delivery offer         |
| POST   | `/api/payments/webhook`                  | Verify payment events           |
| POST   | `/api/support/ask`                       | Ask order-related questions     |
| POST   | `/api/eval/actors`                       | Seed evaluation actors          |

Protected endpoints require JWT authentication:

```http
Authorization: Bearer <JWT_TOKEN>
```

Order creation requires an `Idempotency-Key` header.

### Example Error Response

```json
{
  "error": {
    "code": "PAYMENT_REQUIRED",
    "message": "Order cannot be accepted before payment succeeds"
  }
}
```

---

## 🔐 Environment Configuration

Backend configuration is available in:

```text
backend/.env.example
```

Frontend configuration is available in:

```text
frontend/.env.example
```

### Important Environment Variables

| Variable                 | Purpose                           |
| ------------------------ | --------------------------------- |
| `DATABASE_URL`           | PostgreSQL connection string      |
| `REDIS_URL`              | Redis connection string           |
| `BULLMQ_PREFIX`          | Background queue namespace        |
| `JWT_SECRET`             | JWT signing secret                |
| `PAYMENT_WEBHOOK_SECRET` | Payment webhook verification      |
| `ENABLE_EVAL_HOOKS`      | Enables evaluation actor endpoint |
| `DISPATCH_RADIUS_KM`     | Rider discovery radius            |
| `OFFER_TIMEOUT_SECONDS`  | Rider offer expiration time       |
| `RIDER_OFFLINE_SECONDS`  | Rider online availability TTL     |
| `GEMINI_API_KEY`         | Optional Gemini integration       |
| `VITE_API_BASE_URL`      | Frontend backend API URL          |
| `VITE_WEBHOOK_SECRET`    | Local mock-payment signer only    |

### Production Security Considerations

- Use unique, strong JWT and webhook secrets.
- Keep `ENABLE_EVAL_HOOKS=false`.
- Never expose real payment provider secrets through frontend environment variables.
- Restrict CORS to trusted frontend origins.
- Keep PostgreSQL and Redis private to the application network.
- Replace mock payment processing with a real server-side payment integration before production use.

---

## 🧪 Testing & Development

### Frontend Production Build

```powershell
cd frontend

npm run build
```

### Backend Type Checking and Integration Tests

The integration tests require a running API, PostgreSQL, Redis, and enabled evaluation hooks.

Start an isolated backend instance:

```powershell
cd backend

$env:PORT = "30364"
$env:NODE_ENV = "test"
$env:BULLMQ_PREFIX = "tomato-test"

npm run dev
```

Open another terminal:

```powershell
cd backend

$env:TEST_BASE_URL = "http://localhost:30364"

npm run typecheck

npm test
```

### 🚀 Dispatch Load Simulation

The project includes a rider and order dispatch simulator.

Example configuration:

```powershell
cd backend

$env:SIM_BASE_URL = "http://localhost:3000"
$env:SIM_RIDERS = "100"
$env:SIM_ORDERS = "300"
$env:SIM_DURATION_MS = "120000"

npm run simulate
```

The simulator:

- Seeds multiple riders.
- Creates and pays orders.
- Sends GPS updates every five seconds.
- Polls active delivery offers.
- Accepts delivery assignments.
- Reports assignment results.
- Detects double assignments and capacity violations.
- Measures dispatch timing.

### Database Management

For local development:

```bash
npm run db:push
```

For a new deployment database with checked-in migrations:

```bash
npm run db:deploy
```

Do not run initial migrations against an existing database without deliberately baselining its migration history.

---

## 📈 What This Project Demonstrates

Tomato Live is designed to demonstrate practical software engineering skills:

- Full-stack application development.
- REST API design and implementation.
- Authentication and authorization.
- Relational database design.
- Redis caching and geospatial queries.
- Asynchronous job processing.
- Distributed event communication.
- Race-condition prevention.
- Transaction management.
- Payment webhook security.
- Real-time data streaming.
- Backend testing and load simulation.
- API documentation and system architecture.

---

## 👨‍💻 Author

**Somnath Bhunia**

B.Tech CSE | Software Development | Full-Stack Engineering

\<p align="left">   \<a href="[https://github.com/CodeLeoX16](https://github.com/CodeLeoX16)">     \<img src="[https://img.shields.io/badge/GitHub-CodeLeoX16-181717?style=for-the-badge&logo=github](https://img.shields.io/badge/GitHub-CodeLeoX16-181717?style=for-the-badge\&logo=github)" />   \</a>   \<a href="[https://www.linkedin.com/in/somnath-bhunia-3b300b328/](https://www.linkedin.com/in/somnath-bhunia-3b300b328/)">     \<img src="[https://img.shields.io/badge/LinkedIn-Connect-0A66C2?style=for-the-badge&logo=linkedin](https://img.shields.io/badge/LinkedIn-Connect-0A66C2?style=for-the-badge\&logo=linkedin)" />   \</a> \</p>

---

## 📄 License

No license is currently specified.

Add an appropriate `LICENSE` file before distributing this project as open-source software.

---

\<p align="center">
&#x20; \<strong>🍅 Tomato Live\</strong>
&#x20; \<br/>
&#x20; \<i>From Order Placement to Real-Time Delivery.\</i>
&#x20; \<br/>\<br/>
&#x20; Built with ❤️ using React, Node.js, PostgreSQL, and Redis.
\</p>
