# Hotel Offer Orchestrator

Searches two hotel suppliers in parallel, keeps the cheapest offer for each hotel and filters the result by price in Redis.

Node.js 22 · TypeScript · Express · Temporal · Redis · Docker Compose

## Quick start

```bash
docker compose up -d --build --wait
curl 'http://localhost:3000/api/hotels?city=delhi&minPrice=5000&maxPrice=6000'
```

```json
[
  { "name": "Holtin", "price": 5340, "supplier": "Supplier B", "commissionPct": 20 },
  { "name": "Radison", "price": 5900, "supplier": "Supplier A", "commissionPct": 13 }
]
```

The Temporal UI at http://localhost:8233 shows every search and retry. Stop with `docker compose down`.

## How it works

```
GET /api/hotels ─> Express API ─> Temporal ─> worker
                                               ├─ Supplier A ┐ activities, in parallel,
                                               ├─ Supplier B ┘ with timeouts and retries
                                               ├─ pick the best offer per hotel
                                               └─ save to a Redis sorted set, filter by price
```

## API

| Endpoint | Description |
|---|---|
| `GET /api/hotels?city=delhi` | Best offer per hotel, cheapest first. Optional `minPrice` and `maxPrice` (inclusive). |
| `GET /supplierA/hotels`, `GET /supplierB/hotels` | Mock suppliers (`?city=` optional). Cities with data: `delhi`, `mumbai`. |
| `GET /health` | Status of both suppliers, Redis, Temporal and the worker. |
| `PUT /mock/suppliers/supplierA` `{"down": true}` | Simulates an outage (`supplierB` too). Enabled by default in Compose. |

| Status | Meaning |
|---|---|
| 200 | Success, `[]` if the city has no hotels. With an `X-Degraded-Suppliers` header, one supplier failed and the list is partial. |
| 400 | Invalid `city` or price, or `minPrice` greater than `maxPrice`. |
| 503 | Both suppliers, Temporal or Redis unavailable. |
| 504 | The search did not finish within 15 seconds. |

## Design decisions

- **Partial results over failure.** If one supplier is still down after 3 attempts, the other's hotels are returned. If both are down the answer is 503, not an empty list.
- **Filtering inside Redis.** Hotels are scored by price in a sorted set (`ZRANGE ... BYSCORE`). The write and the read share one `MULTI`, so concurrent searches cannot see each other's data.
- **Matching by name** ignores case and extra spaces. On equal price, the higher commission wins.
- **Separate API and worker** processes from one image, so each scales and restarts on its own.
- **No I/O in workflow code**, which Temporal requires to replay it reliably.

## Tests

```bash
npm ci
npm test                                            # Redis tests are skipped
REDIS_TEST_URL=redis://localhost:6379/15 npm test   # all tests, with the stack running
```

**Postman:** import [the collection](postman/hotel-orchestrator.postman_collection.json) and run it in order. It covers overlapping offers, price ranges, a city with no results, invalid input and supplier outages.

## Local development

```bash
docker compose up -d redis temporal
npm ci
ENABLE_MOCK_CONTROLS=true npm run dev:api    # terminal 1
npm run dev:worker                           # terminal 2
```

Settings and their defaults are in [.env.example](.env.example).

## Deployment

On a single Linux server such as AWS EC2 (2 GB RAM or more):

1. Allow SSH from your IP and TCP port 3000.
2. Install [Docker Engine with the Compose plugin](https://docs.docker.com/engine/install/).
3. Clone the repository and, inside it, run:
   ```bash
   echo 'ENABLE_MOCK_CONTROLS=false' > .env
   sudo docker compose up -d --build --wait
   ```
4. Check `http://<server-ip>:3000/health`.

Redis and Temporal listen on `127.0.0.1` only.

## Limitations

- Uses the Temporal dev server, which loses history on restart. Production needs Temporal Cloud or a persistent cluster.
- Every search calls the suppliers; Redis is used for storage and filtering, not as a cache.
- Hotels are matched by name only, so different spellings stay separate.
- No authentication, rate limiting or HTTPS.
- `/health` can take about 70 seconds to notice a stopped worker.
