import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { v4 as uuidv4 } from 'uuid';
import pkg from 'pg';
import { createClient } from 'redis';

dotenv.config();

const { Pool } = pkg;
const app = express();

// ========== MIDDLEWARE ==========
app.use(helmet());
app.use(cors());
app.use(express.json());

// ========== DATABASE SETUP ==========
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

// ========== REDIS SETUP ==========
const redis = createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    reconnectStrategy: false,
  },
});

redis.on('error', (err) => console.warn('Redis unavailable. Caching disabled:', err.message));
await redis.connect().catch(() => {
  console.warn('⚠️  Redis not available. Caching disabled.');
});

// ========== RATE LIMITING ==========
const limiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const strictLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.get('x-api-key') || req.ip,
  message: 'Payment API rate limit exceeded',
  skip: (req) => !req.get('x-api-key'),
});

app.use(limiter);

app.get('/', (req, res) => {
  res.json({
    name: 'Payment Processor API',
    status: 'running',
    endpoints: {
      health: '/health',
      metrics: '/api/metrics',
      payments: '/api/payments',
    },
  });
});

// ========== CACHE HELPERS ==========
async function setCacheAsync(key, value, ttl = 3600) {
  if (!redis.isReady) return;

  try {
    await redis.setEx(key, ttl, JSON.stringify(value));
  } catch (err) {
    console.warn('Cache set failed:', err.message);
  }
}

async function getCacheAsync(key) {
  if (!redis.isReady) return null;

  try {
    const data = await redis.get(key);
    return data ? JSON.parse(data) : null;
  } catch (err) {
    console.warn('Cache get failed:', err.message);
    return null;
  }
}

async function deleteCacheAsync(key) {
  if (!redis.isReady) return;

  try {
    await redis.del(key);
  } catch (err) {
    console.warn('Cache delete failed:', err.message);
  }
}

// ========== METRICS ==========
let metrics = {
  totalRequests: 0,
  totalPayments: 0,
  successfulPayments: 0,
  failedPayments: 0,
  cacheHits: 0,
  cacheMisses: 0,
  avgResponseTime: 0,
};

// ========== HEALTH CHECK ==========
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// ========== CREATE PAYMENT ==========
app.post('/api/payments', strictLimiter, async (req, res) => {
  const startTime = Date.now();
  const { merchantId, amount, description, customer_email } = req.body;

  metrics.totalRequests++;

  if (!merchantId || !amount || amount <= 0) {
    return res.status(400).json({
      error: 'Invalid request. merchant_id and amount are required.',
    });
  }

  try {
    const paymentId = uuidv4();
    const status = 'pending';
    const createdAt = new Date().toISOString();

    await pool.query(
      `INSERT INTO payments (id, merchant_id, amount, status, description, customer_email, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [paymentId, merchantId, amount, status, description || null, customer_email || null, createdAt, createdAt]
    );

    const success = Math.random() > 0.5;
    const finalStatus = success ? 'completed' : 'failed';

    await pool.query(
      `UPDATE payments SET status = $1, updated_at = $2 WHERE id = $3`,
      [finalStatus, new Date().toISOString(), paymentId]
    );

    if (success) {
      metrics.successfulPayments++;
    } else {
      metrics.failedPayments++;
    }

    metrics.totalPayments++;
    await deleteCacheAsync(`merchant:${merchantId}:stats`);

    const responseTime = Date.now() - startTime;
    metrics.avgResponseTime = (metrics.avgResponseTime + responseTime) / 2;

    res.status(201).json({
      id: paymentId,
      merchant_id: merchantId,
      amount,
      status: finalStatus,
      description,
      customer_email,
      created_at: createdAt,
      updated_at: new Date().toISOString(),
      response_time_ms: responseTime,
    });
  } catch (error) {
    console.error('Payment creation error:', error);
    metrics.failedPayments++;
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== FETCH PAYMENT BY ID ==========
app.get('/api/payments/:id', async (req, res) => {
  const startTime = Date.now();
  const { id } = req.params;

  metrics.totalRequests++;

  try {
    const cached = await getCacheAsync(`payment:${id}`);
    if (cached) {
      metrics.cacheHits++;
      return res.json({
        ...cached,
        cached: true,
        response_time_ms: Date.now() - startTime,
      });
    }

    metrics.cacheMisses++;

    const result = await pool.query('SELECT * FROM payments WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    const payment = result.rows[0];
    await setCacheAsync(`payment:${id}`, payment, 300);

    res.json({
      ...payment,
      cached: false,
      response_time_ms: Date.now() - startTime,
    });
  } catch (error) {
    console.error('Fetch payment error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== LIST PAYMENTS ==========
app.get('/api/payments', async (req, res) => {
  const startTime = Date.now();
  const { merchant_id, status, page = 1, limit = 20 } = req.query;

  metrics.totalRequests++;

  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  try {
    let query = 'SELECT * FROM payments WHERE 1=1';
    let countQuery = 'SELECT COUNT(*) FROM payments WHERE 1=1';
    const params = [];

    if (merchant_id) {
      query += ` AND merchant_id = $${params.length + 1}`;
      countQuery += ` AND merchant_id = $${params.length + 1}`;
      params.push(merchant_id);
    }

    if (status) {
      query += ` AND status = $${params.length + 1}`;
      countQuery += ` AND status = $${params.length + 1}`;
      params.push(status);
    }

    query += ` ORDER BY created_at DESC LIMIT ${limitNum} OFFSET ${offset}`;

    const [payments, countResult] = await Promise.all([
      pool.query(query, params),
      pool.query(countQuery, params),
    ]);

    const total = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(total / limitNum);

    res.json({
      data: payments.rows,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        total_pages: totalPages,
      },
      response_time_ms: Date.now() - startTime,
    });
  } catch (error) {
    console.error('List payments error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== MERCHANT STATISTICS ==========
app.get('/api/merchants/:id/stats', async (req, res) => {
  const startTime = Date.now();
  const { id: merchantId } = req.params;

  metrics.totalRequests++;

  try {
    const cached = await getCacheAsync(`merchant:${merchantId}:stats`);
    if (cached) {
      metrics.cacheHits++;
      return res.json({
        ...cached,
        cached: true,
        response_time_ms: Date.now() - startTime,
      });
    }

    metrics.cacheMisses++;

    const result = await pool.query(
      `SELECT
        COUNT(*) as total_transactions,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END)::INT as successful_transactions,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END)::INT as failed_transactions,
        SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END) as total_volume,
        AVG(CASE WHEN status = 'completed' THEN amount END) as avg_transaction_value
       FROM payments
       WHERE merchant_id = $1`,
      [merchantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Merchant not found' });
    }

    const stats = result.rows[0];
    const successRate =
      stats.total_transactions > 0
        ? ((stats.successful_transactions / stats.total_transactions) * 100).toFixed(2)
        : 0;

    const response = {
      merchant_id: merchantId,
      ...stats,
      success_rate: parseFloat(successRate),
      cached: false,
      response_time_ms: Date.now() - startTime,
    };

    await setCacheAsync(`merchant:${merchantId}:stats`, response, 3600);

    res.json(response);
  } catch (error) {
    console.error('Merchant stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== SYSTEM METRICS ==========
app.get('/api/metrics', (req, res) => {
  res.json({
    ...metrics,
    cache_hit_ratio: metrics.cacheMisses + metrics.cacheHits > 0
      ? (metrics.cacheHits / (metrics.cacheHits + metrics.cacheMisses) * 100).toFixed(2) + '%'
      : 'N/A',
    success_rate: metrics.totalPayments > 0
      ? ((metrics.successfulPayments / metrics.totalPayments) * 100).toFixed(2) + '%'
      : 'N/A',
  });
});

// ========== 404 HANDLER ==========
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// ========== INITIALIZE DATABASE ==========
async function initializeDatabase() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id UUID PRIMARY KEY,
        merchant_id VARCHAR(255) NOT NULL,
        amount DECIMAL(10, 2) NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        description TEXT,
        customer_email VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT amount_positive CHECK (amount > 0)
      );
    `);

    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_merchant_id ON payments(merchant_id);'
    );
    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_status ON payments(status);'
    );
    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_created_at ON payments(created_at DESC);'
    );

    console.log('✅ Database initialized successfully');
  } catch (error) {
    console.error('Database initialization error:', error);
  }
}

// ========== START SERVER ==========
const PORT = process.env.PORT || 3000;

app.listen(PORT, async () => {
  console.log(`🚀 Payment Processor API running on port ${PORT}`);
  await initializeDatabase();
  console.log('📊 Metrics endpoint: GET /api/metrics');
  console.log('🏥 Health check: GET /health');
});