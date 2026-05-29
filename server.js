require('dotenv').config();
const express = require('express');
const { MongoClient } = require('mongodb');
const pino = require('pino');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(express.json());

const logger = pino({
  level: 'info',
  formatters: { level: (label) => ({ level: label }) },
  timestamp: pino.stdTimeFunctions.isoTime
});

const MONGO_URI = process.env.MONGODB_URI;
const DB_NAME = 'restaurant_inventory';

let db;

async function connectToMongo() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  db = client.db(DB_NAME);

  // Create indexes (idempotent)
  await db.collection('stockMovements').createIndex({ tenantId: 1, stockItemId: 1, createdAt: -1 });
  await db.collection('stockItems').createIndex({ tenantId: 1, sku: 1 }, { unique: true });
  logger.info('MongoDB Atlas connected & indexes initialized');
  return db;
}

// Request ID & Latency Middleware
app.use((req, res, next) => {
  req.id = req.header('X-Request-ID') || uuidv4();
  req.startTime = process.hrtime.bigint();
  res.setHeader('X-Request-ID', req.id);
  next();
});

// Strict Tenant Isolation Middleware
function enforceTenant(req, res, next) {
  const tenantId = parseInt(req.header('X-Tenant-ID'));
  if (!tenantId || isNaN(tenantId)) return res.status(400).send('Missing or invalid X-Tenant-ID');
  req.tenantId = tenantId;
  next();
}

// POST /movements
app.post('/movements', enforceTenant, async (req, res) => {
  const { item_id, movement_type, quantity } = req.body;
  if (!item_id || !movement_type || typeof quantity !== 'number' || quantity <= 0) {
    return res.status(400).send('Invalid payload');
  }

  const qtyDelta = movement_type === 'RESTOCK' ? quantity : -quantity;
  const client = db.client;
  const session = client.startSession();

  try {
    // MongoDB Transaction for atomicity
    await session.withTransaction(async () => {
      // 1. Insert ledger entry
      await db.collection('stockMovements').insertOne({
        tenantId: req.tenantId,
        stockItemId: parseInt(item_id),
        movementType: movement_type,
        quantity: qtyDelta,
        createdAt: new Date()
      }, { session });

      // 2. Update materialized stock (Application-layer tenant filter)
      const updateRes = await db.collection('stockItems').updateOne(
        { id: parseInt(item_id), tenantId: req.tenantId },
        { $inc: { quantity: qtyDelta } },
        { session }
      );

      if (updateRes.matchedCount === 0) {
        throw new Error('Item not found or access denied');
      }
    });

    logRequest(req, res, 'success');
    res.json({ status: 'recorded', request_id: req.id });
  } catch (err) {
    logRequest(req, res, 'failure', err);
    res.status(err.message.includes('denied') ? 404 : 500).json({ error: err.message });
  } finally {
    session.endSession();
  }
});

// GET /levels (Aggregate across tenant & children)
app.get('/levels', enforceTenant, async (req, res) => {
  try {
    // Find child locations for parent aggregation
    const children = await db.collection('tenants').find({ parentId: req.tenantId }).toArray();
    const targetTenantIds = [req.tenantId, ...children.map(c => c.id)];

    const pipeline = [
      { $match: { tenantId: { $in: targetTenantIds } } },
      { $group: { _id: "$sku", total_quantity: { $sum: "$quantity" } } },
      { $project: { sku: "$_id", total_quantity: 1, _id: 0 } }
    ];

    const levels = await db.collection('stockItems').aggregate(pipeline).toArray();
    logRequest(req, res, 'success');
    res.json(levels);
  } catch (err) {
    logRequest(req, res, 'failure', err);
    res.status(500).send('Internal Server Error');
  }
});

function logRequest(req, res, outcome, error = null) {
  const latencyMs = Number(process.hrtime.bigint() - req.startTime) / 1e6;
  const logPayload = {
    request_id: req.id,
    tenant_id: req.tenantId || 'none',
    endpoint: req.originalUrl,
    method: req.method,
    latency_ms: Math.round(latencyMs * 100) / 100,
    status_code: res.statusCode,
    outcome
  };

  if (outcome === 'failure') {
    logPayload.error_message = error.message;
    logger.error(logPayload);
  } else {
    logger.info(logPayload);
  }
}

const PORT = process.env.PORT || 3000;
connectToMongo().then(() => {
  app.listen(PORT, () => logger.info({ msg: 'Inventory service started', port: PORT }));
}).catch(err => {
  logger.error({ msg: 'Failed to connect to MongoDB', err: err.message });
  process.exit(1);
});