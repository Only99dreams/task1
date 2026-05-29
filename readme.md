# Restaurant Inventory Service

A multi-tenant restaurant inventory API built with Node.js, Express, MongoDB Atlas, and Pino logging.

The service records stock movements, updates current stock levels atomically, and returns tenant-scoped inventory levels. Parent tenants can also view aggregated stock across their own location and their direct child locations.

## Features

- Multi-tenant inventory isolation using the `X-Tenant-ID` request header
- Atomic stock movement recording with MongoDB transactions
- Stock movement ledger stored in `stockMovements`
- Current stock quantity stored in `stockItems`
- Parent tenant aggregation across direct child tenants
- Request tracing with `X-Request-ID`
- Structured JSON logging with request latency
- MongoDB indexes created automatically on startup

## Tech Stack

- Node.js
- Express.js
- MongoDB Atlas
- MongoDB Node.js Driver
- Pino
- dotenv
- uuid

## Project Structure

```text
.
├── server.js      # Main Express API server
├── seed.js        # Database seed script
├── .env           # Local environment variables
├── readme.md      # Project documentation
└── package.json   # Dependencies and npm scripts
```

## Environment Variables

Create a `.env` file in the project root:

```env
MONGODB_URI=your_mongodb_atlas_connection_string
PORT=3000
```

`MONGODB_URI` is required. `PORT` is optional and defaults to `3000`.

Do not commit real database credentials to version control.

## Database

The application connects to this MongoDB database:

```text
restaurant_inventory
```

Expected collections:

- `tenants`
- `stockItems`
- `stockMovements`

### tenants

Stores restaurant tenant/location relationships.

Example parent tenant:

```json
{
  "id": 1,
  "name": "Main Restaurant",
  "parentId": null
}
```

Example child tenant:

```json
{
  "id": 2,
  "name": "Branch A",
  "parentId": 1
}
```

### stockItems

Stores the current stock level for each tenant item.

Example:

```json
{
  "id": 101,
  "tenantId": 1,
  "sku": "TOMATO",
  "name": "Tomatoes",
  "quantity": 50
}
```

### stockMovements

Stores the inventory movement ledger.

Example:

```json
{
  "tenantId": 1,
  "stockItemId": 101,
  "movementType": "RESTOCK",
  "quantity": 10,
  "createdAt": "2026-05-29T00:00:00.000Z"
}
```

## Indexes

The server creates the following indexes when it starts:

```js
stockMovements: { tenantId: 1, stockItemId: 1, createdAt: -1 }
stockItems: { tenantId: 1, sku: 1 }, unique: true
```

The unique `stockItems` index prevents duplicate SKUs within the same tenant.

## Installation

Install dependencies:

```bash
npm install
```

Seed the database if your project includes a seed script:

```bash
node seed.js
```

## Running the Server

Start the API:

```bash
node server.js
```

If your `package.json` includes a start script, you can also run:

```bash
npm start
```

By default, the server runs on:

```text
http://localhost:3000
```

On successful startup, the app logs that MongoDB connected and that the inventory service started.

## Request Headers

All API routes require a tenant header:

```http
X-Tenant-ID: 1
```

The tenant ID must be numeric.

You may also provide a request ID:

```http
X-Request-ID: custom-request-id
```

If `X-Request-ID` is not provided, the server generates one automatically and returns it in the response headers.

## API Endpoints

## POST /movements

Records a stock movement and updates the current stock quantity for the item.

This endpoint uses a MongoDB transaction so the ledger insert and stock quantity update succeed or fail together.

### Headers

```http
Content-Type: application/json
X-Tenant-ID: 1
```

### Request Body

```json
{
  "item_id": 101,
  "movement_type": "RESTOCK",
  "quantity": 10
}
```

### Movement Behavior

The current implementation handles movement quantity like this:

- `RESTOCK` increases stock.
- Any other `movement_type` decreases stock.

For example:

```json
{
  "item_id": 101,
  "movement_type": "SALE",
  "quantity": 3
}
```

This records a movement of `-3` and decreases the item's current quantity by `3`.

### Success Response

```json
{
  "status": "recorded",
  "request_id": "generated-or-provided-request-id"
}
```

### Error Responses

Missing or invalid tenant header:

```http
400 Bad Request
```

```text
Missing or invalid X-Tenant-ID
```

Invalid payload:

```http
400 Bad Request
```

```text
Invalid payload
```

Item not found, or item belongs to another tenant:

```http
404 Not Found
```

```json
{
  "error": "Item not found or access denied"
}
```

Unexpected server error:

```http
500 Internal Server Error
```

```json
{
  "error": "error message"
}
```

### Example curl

```bash
curl -X POST http://localhost:3000/movements \
  -H "Content-Type: application/json" \
  -H "X-Tenant-ID: 1" \
  -d "{\"item_id\":101,\"movement_type\":\"RESTOCK\",\"quantity\":10}"
```

## GET /levels

Returns aggregated stock levels for the requesting tenant.

If the requesting tenant has direct child tenants, the response includes stock from:

- the requesting tenant
- child tenants where `parentId` equals the requesting tenant ID

### Headers

```http
X-Tenant-ID: 1
```

### Success Response

```json
[
  {
    "sku": "TOMATO",
    "total_quantity": 75
  },
  {
    "sku": "RICE",
    "total_quantity": 120
  }
]
```

### Error Responses

Missing or invalid tenant header:

```http
400 Bad Request
```

```text
Missing or invalid X-Tenant-ID
```

Unexpected server error:

```http
500 Internal Server Error
```

```text
Internal Server Error
```

### Example curl

```bash
curl http://localhost:3000/levels \
  -H "X-Tenant-ID: 1"
```

## Tenant Isolation

Tenant isolation is enforced in the application queries.

When recording a stock movement, the server updates `stockItems` with both the item ID and tenant ID:

```js
{
  id: parseInt(item_id),
  tenantId: req.tenantId
}
```

This prevents a tenant from updating another tenant's stock item, even if they know the other item's ID.

For stock level reads, the server only aggregates items owned by the requesting tenant and its direct children.

## Logging

The API uses Pino for structured JSON logs.

Each request log includes:

- `request_id`
- `tenant_id`
- `endpoint`
- `method`
- `latency_ms`
- `status_code`
- `outcome`

Failed requests also include:

- `error_message`

Example success log:

```json
{
  "level": "info",
  "request_id": "abc-123",
  "tenant_id": 1,
  "endpoint": "/levels",
  "method": "GET",
  "latency_ms": 12.45,
  "status_code": 200,
  "outcome": "success"
}
```

Example failure log:

```json
{
  "level": "error",
  "request_id": "abc-123",
  "tenant_id": 1,
  "endpoint": "/movements",
  "method": "POST",
  "latency_ms": 18.91,
  "status_code": 200,
  "outcome": "failure",
  "error_message": "Item not found or access denied"
}
```

## Important Implementation Notes

- MongoDB transactions require a replica set. MongoDB Atlas supports this by default.
- `MONGODB_URI` must point to a valid MongoDB deployment.
- `X-Tenant-ID` must be present and numeric.
- `quantity` must be a positive number.
- The current implementation does not prevent inventory from going below zero.
- The current implementation aggregates only direct child tenants, not grandchildren.
- The current implementation treats every non-`RESTOCK` movement as outbound stock.
- `item_id` is converted to a number before it is stored or queried.
