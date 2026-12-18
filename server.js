// Cars API — Express + MongoDB Node.js driver
// Sits between the Car Garage Catalog app (via an AWS Quick connector) and MongoDB Atlas.
import 'dotenv/config';
import express from 'express';
import { MongoClient } from 'mongodb';
import { randomUUID } from 'node:crypto';

const { MONGODB_URI, DB_NAME = 'carsdb', COLLECTION = 'cars', API_KEY, PORT = 3000 } = process.env;
if (!MONGODB_URI) throw new Error('MONGODB_URI is not set');
if (!API_KEY) throw new Error('API_KEY is not set');

const MAKES = ['Toyota', 'Lexus', 'Honda', 'Other'];
const NUM = ['year', 'hp', 'mph', 'mpg', 'fuel', 'rpm', 'valves', 'length', 'weight'];
const STR = ['brand', 'model', 'engine', 'transmission'];

const client = new MongoClient(MONGODB_URI);
let cars;

const app = express();
app.use(express.json({ limit: '1mb' })); // images arrive as compressed data URLs

// API key auth — the connector sends it in the x-api-key header
app.use((req, res, next) => {
  if (req.path === '/health') return next();
  if (req.get('x-api-key') !== API_KEY) return res.status(401).json({ error: 'Unauthorized' });
  next();
});

// Validate and normalize a car body. Returns { car } or { error }.
function clean(body, partial = false) {
  if (!body || typeof body !== 'object') return { error: 'Body must be a JSON object' };
  const car = {};
  if (body.make !== undefined) {
    if (!MAKES.includes(body.make)) return { error: `make must be one of ${MAKES.join(', ')}` };
    car.make = body.make;
  } else if (!partial) return { error: 'make is required' };

  for (const k of STR) {
    if (body[k] === undefined) continue;
    if (typeof body[k] !== 'string') return { error: `${k} must be a string` };
    car[k] = body[k].trim();
  }
  if (!partial && (!car.brand || !car.model)) return { error: 'brand and model are required' };

  for (const k of NUM) {
    if (body[k] === undefined) continue;
    if (body[k] === null) { car[k] = null; continue; }
    const n = Number(body[k]);
    if (!Number.isFinite(n)) return { error: `${k} must be a number or null` };
    car[k] = n;
  }

  if (body.image !== undefined) {
    if (body.image !== null && (typeof body.image !== 'string' || !body.image.startsWith('data:image/')))
      return { error: 'image must be a data:image URL or null' };
    car.image = body.image;
  }
  return { car };
}

const toApi = ({ _id, ...rest }) => ({ id: _id, ...rest });
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ error: 'Server error' });
});

app.get('/health', (_req, res) => res.json({ ok: true }));

// List cars — optional ?make=Toyota and ?q=search
app.get('/cars', wrap(async (req, res) => {
  const filter = {};
  if (req.query.make) filter.make = String(req.query.make);
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ brand: rx }, { model: rx }, { engine: rx }];
  }
  const docs = await cars.find(filter).sort({ brand: 1, model: 1 }).limit(500).toArray();
  res.json({ items: docs.map(toApi) });
}));

app.get('/cars/:id', wrap(async (req, res) => {
  const doc = await cars.findOne({ _id: req.params.id });
  if (!doc) return res.status(404).json({ error: 'Car not found' });
  res.json(toApi(doc));
}));

// Create — client may supply id (the app generates one) or let the server create it
app.post('/cars', wrap(async (req, res) => {
  const { car, error } = clean(req.body);
  if (error) return res.status(400).json({ error });
  const id = typeof req.body.id === 'string' && req.body.id ? req.body.id : randomUUID();
  const doc = { _id: id, ...car, updatedAt: Date.now() };
  try {
    await cars.insertOne(doc);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'A car with this id already exists' });
    throw e;
  }
  res.status(201).json(toApi(doc));
}));

// Update (partial)
app.put('/cars/:id', wrap(async (req, res) => {
  const { car, error } = clean(req.body, true);
  if (error) return res.status(400).json({ error });
  const doc = await cars.findOneAndUpdate(
    { _id: req.params.id },
    { $set: { ...car, updatedAt: Date.now() } },
    { returnDocument: 'after' }
  );
  if (!doc) return res.status(404).json({ error: 'Car not found' });
  res.json(toApi(doc));
}));

app.delete('/cars/:id', wrap(async (req, res) => {
  const r = await cars.deleteOne({ _id: req.params.id });
  if (r.deletedCount === 0) return res.status(404).json({ error: 'Car not found' });
  res.json({ deleted: true, id: req.params.id });
}));

async function start() {
  await client.connect();
  cars = client.db(DB_NAME).collection(COLLECTION);
  await cars.createIndex({ make: 1, brand: 1, model: 1 });
  app.listen(PORT, () => console.log(`Cars API listening on :${PORT}`));
}

start().catch((e) => {
  console.error('Failed to start:', e.message);
  process.exit(1);
});

process.on('SIGTERM', async () => {
  await client.close();
  process.exit(0);
});
