# Cars API

Express + MongoDB Node.js driver service for the Car Garage Catalog app.

## Run locally
```bash
npm install
cp .env.example .env   # fill in MONGODB_URI and API_KEY
npm start
curl -H "x-api-key: $API_KEY" http://localhost:3000/cars
```

## Atlas setup
1. Database Access: create a user with readWrite on `carsdb` only.
2. Network Access: allow your server's outbound IP.
3. Put the connection string in `MONGODB_URI` as a secret setting on your host, never in code.

## Deploy
Any Node 18+ host with HTTPS (Render, Railway, Fly.io, AWS App Runner, Elastic Beanstalk).
Set the env vars from `.env.example` on the host. Then update `servers.url` in `openapi.yaml`.

## Endpoints
| Method | Path | Purpose |
|---|---|---|
| GET | /cars?make=&q= | List / filter |
| GET | /cars/:id | Get one |
| POST | /cars | Create |
| PUT | /cars/:id | Partial update |
| DELETE | /cars/:id | Delete |
| GET | /health | Health check (no key) |

All except `/health` need the `x-api-key` header.

## Connect to AWS Quick
Add an action connector using `openapi.yaml`, with API key auth (header `x-api-key`).
