import type { Express } from "express";
import swaggerUi from "swagger-ui-express";

const errorResponse = {
  description: "Request failed",
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ErrorResponse" },
    },
  },
};

const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Tomato Live Dispatch & Tracking API",
    version: "1.0.0",
    description:
      "JWT-authenticated food ordering API with signed payment webhooks, queued rider dispatch, and SSE tracking.",
  },
  servers: [{ url: "/", description: "Current deployment" }],
  tags: [
    { name: "Health" },
    { name: "Authentication" },
    { name: "Evaluation" },
    { name: "Orders" },
    { name: "Riders" },
    { name: "Payments" },
    { name: "Support" },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Check API process health",
        responses: { "200": { description: "Service is running" } },
      },
    },
    "/api/auth/register": {
      post: {
        tags: ["Authentication"],
        summary: "Register a customer, restaurant, or rider account",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/RegisterRequest" } } },
        },
        responses: {
          "201": { description: "Account created; includes a JWT session token" },
          "400": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Exchange credentials for a JWT",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/LoginRequest" } } },
        },
        responses: {
          "200": { description: "Authenticated session" },
          "401": errorResponse,
        },
      },
    },
    "/api/eval/actors": {
      post: {
        tags: ["Evaluation"],
        summary: "Create evaluation riders, restaurants, and customers",
        description: "Disabled unless ENABLE_EVAL_HOOKS=true. Never enable on a production deployment.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/EvalActorsRequest" } } },
        },
        responses: {
          "201": { description: "Created actors with role-scoped JWTs" },
          "403": errorResponse,
        },
      },
    },
    "/api/orders": {
      post: {
        tags: ["Orders"],
        summary: "Create an idempotent order",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: { type: "string", minLength: 1 },
            description: "A replay with the same key and payload returns the original order.",
          },
        ],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/CreateOrderRequest" } } },
        },
        responses: {
          "201": { description: "Order created; payment is pending" },
          "200": { description: "Matching idempotent replay" },
          "400": errorResponse,
          "401": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/api/orders/{id}": {
      get: {
        tags: ["Orders"],
        summary: "Fetch an order (only visible to its customer, restaurant, rider, or admin)",
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/OrderId" }],
        responses: {
          "200": { description: "Order details, including status and total" },
          "401": errorResponse,
          "404": errorResponse,
        },
      },
    },
    "/api/orders/{id}/status": {
      post: {
        tags: ["Orders"],
        summary: "Request a legal order-state transition",
        description:
          "Restaurants may ACCEPT paid orders and mark them READY. Only the assigned rider may mark an order PICKED_UP or DELIVERED. Customers may cancel their own eligible order; admins may perform all valid transitions.",
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/OrderId" }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/UpdateOrderStatusRequest" } } },
        },
        responses: {
          "200": { description: "Order transitioned; READY enqueues asynchronous dispatch" },
          "400": errorResponse,
          "401": errorResponse,
          "403": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/api/orders/{id}/track": {
      get: {
        tags: ["Orders"],
        summary: "Subscribe to order snapshots and live updates over Server-Sent Events",
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/OrderId" }],
        responses: {
          "200": {
            description: "text/event-stream; the snapshot is followed by status, payment, dispatch, and location events",
            content: { "text/event-stream": { schema: { type: "string" } } },
          },
          "401": errorResponse,
          "404": errorResponse,
        },
      },
    },
    "/api/riders/{id}/location": {
      post: {
        tags: ["Riders"],
        summary: "Ingest a rider GPS ping",
        description: "Riders may update their own location. Location is indexed in Redis GEO; 60 seconds without a ping marks them offline.",
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/RiderId" }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/Location" } } },
        },
        responses: { "200": { description: "Location accepted" }, "401": errorResponse, "403": errorResponse },
      },
    },
    "/api/riders/{id}/offers": {
      get: {
        tags: ["Riders"],
        summary: "List unexpired offers for a rider",
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/RiderId" }],
        responses: { "200": { description: "Offers contain offer_id and order_id" }, "401": errorResponse },
      },
    },
    "/api/riders/{id}/offers/{offerId}/accept": {
      post: {
        tags: ["Riders"],
        summary: "Atomically accept an offer",
        description: "Order and rider rows are locked in one transaction; expired offers and capacity conflicts return 409.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/RiderId" },
          {
            name: "offerId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": { description: "Offer accepted and rider assigned" },
          "401": errorResponse,
          "403": errorResponse,
          "404": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/api/payments/webhook": {
      post: {
        tags: ["Payments"],
        summary: "Process a signed payment provider webhook",
        description:
          'Sign the exact raw request body using HMAC-SHA256 over "<unix-seconds>.<raw-body>". Send X-Signature: t=<seconds>,v1=<hex>. Replayed event IDs are ignored.',
        parameters: [
          {
            name: "X-Signature",
            in: "header",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/PaymentWebhook" } } },
        },
        responses: {
          "200": { description: "processed, duplicate_ignored, or ignored" },
          "400": errorResponse,
          "401": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/api/support/ask": {
      post: {
        tags: ["Support"],
        summary: "Answer an order question from database-backed diagnostics",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/SupportQuestion" } } },
        },
        responses: {
          "200": { description: "Grounded answer and delay classification" },
          "401": errorResponse,
          "404": errorResponse,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      BearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    parameters: {
      OrderId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
      RiderId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: { code: { type: "string" }, message: { type: "string" } },
          },
        },
      },
      Location: {
        type: "object",
        required: ["lat", "lng"],
        properties: {
          lat: { type: "number", minimum: -90, maximum: 90 },
          lng: { type: "number", minimum: -180, maximum: 180 },
        },
      },
      RegisterRequest: {
        oneOf: [
          {
            type: "object",
            required: ["role", "name", "email", "password"],
            properties: {
              role: { type: "string", enum: ["CUSTOMER"] },
              name: { type: "string" },
              email: { type: "string", format: "email" },
              password: { type: "string", minLength: 8 },
            },
          },
          {
            type: "object",
            required: ["role", "name", "email", "password", "restaurantName", "lat", "lng"],
            properties: {
              role: { type: "string", enum: ["RESTAURANT"] },
              name: { type: "string" },
              email: { type: "string", format: "email" },
              password: { type: "string", minLength: 8 },
              restaurantName: { type: "string" },
              lat: { type: "number" },
              lng: { type: "number" },
            },
          },
          {
            type: "object",
            required: ["role", "name", "email", "password"],
            properties: {
              role: { type: "string", enum: ["RIDER"] },
              name: { type: "string" },
              email: { type: "string", format: "email" },
              password: { type: "string", minLength: 8 },
              capacity: { type: "integer", minimum: 1, maximum: 10, default: 2 },
              lat: { type: "number" },
              lng: { type: "number" },
            },
          },
        ],
      },
      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: { email: { type: "string", format: "email" }, password: { type: "string" } },
      },
      EvalActorsRequest: {
        type: "object",
        required: ["riders", "restaurants", "customers", "near"],
        properties: {
          riders: { type: "integer", minimum: 0, maximum: 500 },
          restaurants: { type: "integer", minimum: 0, maximum: 100 },
          customers: { type: "integer", minimum: 0, maximum: 500 },
          near: { $ref: "#/components/schemas/Location" },
          rider_capacity: { type: "integer", minimum: 1, maximum: 10, default: 2 },
        },
      },
      CreateOrderRequest: {
        type: "object",
        required: ["restaurantId", "total", "dropoffLat", "dropoffLng"],
        properties: {
          restaurantId: { type: "string", format: "uuid" },
          total: { type: "number", exclusiveMinimum: 0 },
          dropoffLat: { type: "number", minimum: -90, maximum: 90 },
          dropoffLng: { type: "number", minimum: -180, maximum: 180 },
          items: { type: "array", items: { type: "object" } },
        },
      },
      UpdateOrderStatusRequest: {
        type: "object",
        required: ["status"],
        properties: {
          status: { type: "string", enum: ["PLACED", "ACCEPTED", "READY", "PICKED_UP", "DELIVERED", "CANCELLED"] },
          delayReason: { type: "string", maxLength: 240 },
        },
      },
      PaymentWebhook: {
        type: "object",
        required: ["id", "type", "data"],
        properties: {
          id: { type: "string" },
          type: { type: "string", example: "payment.succeeded" },
          data: {
            type: "object",
            required: ["order_id", "amount"],
            properties: {
              order_id: { type: "string", format: "uuid" },
              amount: { type: "number", minimum: 0 },
            },
          },
        },
      },
      SupportQuestion: {
        type: "object",
        required: ["orderId", "question"],
        properties: {
          orderId: { type: "string", format: "uuid" },
          question: { type: "string", minLength: 2, maxLength: 500 },
        },
      },
    },
  },
};

export function mountDocs(app: Express) {
  app.get("/openapi.json", (_req, res) => res.json(openApiSpec));
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
}
