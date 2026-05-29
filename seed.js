require('dotenv').config();
const { MongoClient } = require('mongodb');

const uri = process.env.MONGODB_URI;
const dbName = 'restaurant_inventory';

const seed = async () => {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    console.log('✅ Connected to MongoDB Atlas');
    const db = client.db(dbName);

    console.log('🌱 Seeding tenants (upsert)...');
    const tenants = [
      { id: 1, name: "BurgerChain HQ", parentId: null, type: "corporate", createdAt: new Date() },
      { id: 2, name: "Downtown Branch", parentId: 1, type: "branch", address: "123 Main St", manager: "Alice Johnson", createdAt: new Date() },
      { id: 3, name: "Uptown Branch", parentId: 1, type: "branch", address: "456 Oak Ave", manager: "Bob Smith", createdAt: new Date() },
      { id: 4, name: "Westside Branch", parentId: 1, type: "branch", address: "789 Pine Rd", manager: "Carol Davis", createdAt: new Date() },
      { id: 5, name: "Eastside Branch", parentId: 1, type: "branch", address: "321 Elm Blvd", manager: "Dan Wilson", createdAt: new Date() }
    ];
    for (const t of tenants) {
      await db.collection('tenants').updateOne({ id: t.id }, { $set: t }, { upsert: true });
    }

    console.log('🍔 Seeding stock items (upsert)...');
    const stockItems = [
      // Downtown (2)
      { id: 1, tenantId: 2, sku: "BEEF-PATTY-001", name: "Beef Patty (4oz)", quantity: 200, reorderThreshold: 50, unit: "pieces", category: "protein", lastUpdated: new Date() },
      { id: 2, tenantId: 2, sku: "BUN-SESAME-001", name: "Sesame Seed Bun", quantity: 300, reorderThreshold: 100, unit: "pieces", category: "bread", lastUpdated: new Date() },
      { id: 3, tenantId: 2, sku: "TOMATO-FRESH-001", name: "Fresh Roma Tomatoes", quantity: 45, reorderThreshold: 30, unit: "kg", category: "produce", lastUpdated: new Date() },
      { id: 4, tenantId: 2, sku: "LETTUCE-ICE-001", name: "Iceberg Lettuce", quantity: 20, reorderThreshold: 15, unit: "heads", category: "produce", lastUpdated: new Date() },
      { id: 5, tenantId: 2, sku: "CHEESE-CHED-001", name: "Cheddar Cheese Slices", quantity: 150, reorderThreshold: 75, unit: "slices", category: "dairy", lastUpdated: new Date() },
      { id: 6, tenantId: 2, sku: "POTATO-FRZ-001", name: "Frozen French Fries", quantity: 80, reorderThreshold: 40, unit: "bags", category: "frozen", lastUpdated: new Date() },
      // Uptown (3)
      { id: 11, tenantId: 3, sku: "BEEF-PATTY-001", name: "Beef Patty (4oz)", quantity: 180, reorderThreshold: 50, unit: "pieces", category: "protein", lastUpdated: new Date() },
      { id: 12, tenantId: 3, sku: "BUN-SESAME-001", name: "Sesame Seed Bun", quantity: 250, reorderThreshold: 100, unit: "pieces", category: "bread", lastUpdated: new Date() },
      { id: 13, tenantId: 3, sku: "TOMATO-FRESH-001", name: "Fresh Roma Tomatoes", quantity: 25, reorderThreshold: 30, unit: "kg", category: "produce", lastUpdated: new Date() },
      // Westside (4)
      { id: 21, tenantId: 4, sku: "BEEF-PATTY-001", name: "Beef Patty (4oz)", quantity: 220, reorderThreshold: 50, unit: "pieces", category: "protein", lastUpdated: new Date() },
      { id: 22, tenantId: 4, sku: "BUN-SESAME-001", name: "Sesame Seed Bun", quantity: 350, reorderThreshold: 100, unit: "pieces", category: "bread", lastUpdated: new Date() },
      // Eastside (5) - Low stock scenarios
      { id: 31, tenantId: 5, sku: "BEEF-PATTY-001", name: "Beef Patty (4oz)", quantity: 35, reorderThreshold: 50, unit: "pieces", category: "protein", lastUpdated: new Date() },
      { id: 32, tenantId: 5, sku: "BUN-SESAME-001", name: "Sesame Seed Bun", quantity: 80, reorderThreshold: 100, unit: "pieces", category: "bread", lastUpdated: new Date() },
      { id: 33, tenantId: 5, sku: "TOMATO-FRESH-001", name: "Fresh Roma Tomatoes", quantity: 10, reorderThreshold: 30, unit: "kg", category: "produce", lastUpdated: new Date() }
    ];
    for (const item of stockItems) {
      await db.collection('stockItems').updateOne(
        { tenantId: item.tenantId, sku: item.sku },
        { $set: item },
        { upsert: true }
      );
    }

    console.log('📦 Seeding stock movements (insert, skip duplicates)...');
    const movements = [
      { tenantId: 2, stockItemId: 1, movementType: "RESTOCK", quantity: 200, createdAt: new Date("2026-05-20T08:00:00Z") },
      { tenantId: 2, stockItemId: 2, movementType: "RESTOCK", quantity: 300, createdAt: new Date("2026-05-20T08:05:00Z") },
      { tenantId: 2, stockItemId: 1, movementType: "SALE", quantity: -45, createdAt: new Date("2026-05-28T12:30:00Z") },
      { tenantId: 2, stockItemId: 2, movementType: "SALE", quantity: -45, createdAt: new Date("2026-05-28T12:30:00Z") },
      { tenantId: 2, stockItemId: 4, movementType: "WASTE", quantity: -2, createdAt: new Date("2026-05-27T18:00:00Z") },
      { tenantId: 3, stockItemId: 11, movementType: "RESTOCK", quantity: 180, createdAt: new Date("2026-05-21T09:00:00Z") },
      { tenantId: 3, stockItemId: 11, movementType: "SALE", quantity: -60, createdAt: new Date("2026-05-28T14:00:00Z") },
      { tenantId: 3, stockItemId: 13, movementType: "SALE", quantity: -15, createdAt: new Date("2026-05-28T14:00:00Z") },
      { tenantId: 5, stockItemId: 31, movementType: "RESTOCK", quantity: 100, createdAt: new Date("2026-05-23T08:00:00Z") },
      { tenantId: 5, stockItemId: 31, movementType: "SALE", quantity: -65, createdAt: new Date("2026-05-28T13:00:00Z") },
      { tenantId: 5, stockItemId: 33, movementType: "SALE", quantity: -40, createdAt: new Date("2026-05-28T13:00:00Z") }
    ];
    for (const m of movements) {
      try {
        await db.collection('stockMovements').insertOne(m);
      } catch (err) {
        // Skip if duplicate (movements don't have unique constraint, but safe to handle)
        if (err.code !== 11000) throw err;
      }
    }

    console.log('🔑 Ensuring indexes exist...');
    const createIndexSafe = async (collection, fields, options) => {
      try {
        await db.collection(collection).createIndex(fields, { background: true, ...options });
      } catch (err) {
        if (!err.message.includes('already exists')) throw err;
      }
    };
    await createIndexSafe('stockMovements', { tenantId: 1, stockItemId: 1, createdAt: -1 }, { name: "idx_movements_tenant_item_time" });
    await createIndexSafe('stockItems', { tenantId: 1, sku: 1 }, { unique: true, name: "idx_items_tenant_sku_unique" });

    // Verification
    const tenantsCount = await db.collection('tenants').countDocuments();
    const itemsCount = await db.collection('stockItems').countDocuments();
    const movementsCount = await db.collection('stockMovements').countDocuments();

    console.log(`\n📊 SEED COMPLETE:`);
    console.log(`   Tenants:      ${tenantsCount}`);
    console.log(`   Stock Items:  ${itemsCount}`);
    console.log(`   Movements:    ${movementsCount}`);
    console.log(`✅ Ready to start your API server!`);

  } catch (err) {
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
  } finally {
    await client.close();
    console.log('🔌 Connection closed');
    process.exit(0);
  }
};

seed();