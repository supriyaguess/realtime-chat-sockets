# FlashHuddle

Disposable group chat rooms. Someone creates a room, picks how long it lives
(15 minutes to 24 hours), and shares the link. People join with just a display
name. When the time is up the room closes and its history is deleted.

> Work in progress. The plan and roadmap are tracked in the project's docs.

## Stack

- **Gateway:** Node.js, Express 5, Socket.IO, TypeScript
- **Hot state and queues:** Redis (room data with TTL, presence, rate limits, BullMQ)
- **History:** MongoDB (messages saved through a queue, removed by TTL indexes)
- **Background worker:** Python (AI summaries of a conversation)
- **Client:** React + TypeScript (Vite)

## Repository layout

```
server/      realtime gateway and REST API
client/      React web app (Vite, Tailwind)
worker-py/   Python worker (added in a later step)
```

## Run locally

```bash
docker compose up -d          # Redis and MongoDB
cd server
cp .env.example .env          # set JWT_SECRET
npm install
npm run dev                   # http://localhost:4000/health

# in another terminal
cd client
cp .env.example .env          # VITE_API_URL points at the server
npm install
npm run dev                   # http://localhost:5173
```

## API

| Method | Path | Purpose |
|---|---|---|
| POST | `/rooms` | Create a room: `name`, `ttlMinutes` (15, 60, 360, 1440), `maxMembers`, optional `password`. Returns the room id and a one-time `creatorToken` |
| GET | `/rooms/:id` | Public room info (name, expiry, member count). 404 once the room has expired |
| POST | `/rooms/:id/join` | Join with a display name (and the password if the room has one). Returns a session token |
| POST | `/rooms/:id/extend` | Host only: add 15 or 60 minutes, up to 24 hours in total |
| GET | `/health` | Redis status |

Realtime events (Socket.IO, `auth: { token }` in the handshake):

- client to server, each with an acknowledgement: `message:send` `{ clientMsgId, text, replyTo? }` (retrying with the same `clientMsgId` never creates a duplicate), `message:edit` `{ id, text }`, `message:delete` `{ id }`, `reaction:set` `{ id, emoji | null }`, and for the host `member:kick` `{ userId }` and `room:lock` `{ locked }`. Also `typing` `{ typing }`, which is relayed and never stored.
- server to client: `room:state` (room info, who you are, members, who is online, history), `message:new`, `message:updated`, `message:deleted`, `reaction:updated`, `typing`, `presence:update`, `member:removed`, `removed` (sent to the person who was removed), `room:locked`, `member:joined`, `room:warning` (5 and 1 minute before the end), `room:extended`, `room:closed`.

## How a room is stored

Everything for a room lives in Redis and expires with it: the room hash, the member hash, the name index and the message stream (capped at 200 entries).
Joining runs as a single Lua script, so the member limit and the unique-name rule hold even when many people join at once.

Edits, deletes and reactions are kept as an overlay next to the append-only message stream and merged in when history is read. Only authors can edit; authors and the host can delete; each person has one reaction per message. Presence counts open connections per person, so two tabs are one person. On reconnect the client sends the id of its newest message and gets only what it missed.

## Running more than one server

Socket.IO uses the Redis adapter (`@socket.io/redis-adapter`), so an emit on one instance reaches sockets connected to the others. Everything that matters is already in Redis: rooms, messages, presence (connection counts per person), rate limit counters and the BullMQ queues, so any instance can serve any request and any instance can run a timer job. `docker-compose.stack.yml` starts two instances behind nginx:

```bash
docker compose -f docker-compose.stack.yml up --build   # http://localhost:8080
```

nginx serves the built web app, proxies `/socket.io`, `/rooms` and `/health`, and uses `ip_hash` so long-polling requests from one visitor stay on one instance. If an instance goes down, clients reconnect to the other one and ask for the messages after the newest id they have. It was checked locally by running two instances against one Redis: delivery across instances, shared presence and reactions, a room closing from the other instance's timer job, and reconnecting to a different instance. The compose stack itself and the nginx file have not been run yet (no Docker daemon was available while writing this).

## AI summary and export (Python worker)

`worker-py/` is a Python service that reads the BullMQ `summary` queue the Node server writes to. The host or any member asks for a summary (`POST /rooms/:id/summary`, one per room per minute); the worker loads the saved messages from MongoDB, replaces names with labels (P1, P2, ...), asks Gemini for a short summary, puts the real names back, stores it with the same expiry as the messages, and announces the result on a Redis channel. Every server instance relays it to its own sockets as `summary:ready` (or `summary:failed`). Nothing is sent to Gemini unless someone presses the button, and deleted messages are never included.

It is off by default (`SUMMARY_ENABLED=false` on the server). To run it:

```bash
cd worker-py
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
GEMINI_API_KEY=... REDIS_URL=... MONGO_URL=... .venv/bin/python -m worker.main
```

`SUMMARY_PROVIDER=fake` makes the worker answer with a message count instead of calling Gemini, which is handy for trying the flow without a key. Calling the real Gemini API has not been tried yet.

`GET /rooms/:id/export` returns the chat as a text file for people in the room: the saved messages joined with the newest ones still in Redis, edits applied, deleted messages left out.

## Deploying (Render for the API, Vercel for the web app)

**API on Render.** `render.yaml` describes the `flashhuddle-api` web service. In Render choose New, Blueprint, and pick this repository. It asks for `REDIS_URL`, `MONGO_URL` and `CLIENT_URL` (the web app's address). MongoDB needs its own database name in the URL (`.../flashhuddle?...`), and Atlas must allow connections from Render.

**Web app on Vercel.** Import the repository, set the root directory to `client`, and add the environment variable `VITE_API_URL` with the API's address. `client/vercel.json` makes links such as `/r/abc123` load the app.

Render may add a suffix to the service name, so use the real addresses: deploy the API first, then the web app, then put the web app's address into `CLIENT_URL` on Render.

The free web service sleeps after 15 minutes without traffic. Rooms and queued jobs live in Redis, so they survive a restart; the first request after sleeping takes about a minute. Free instances share a monthly hour pool, so a second always-on service uses it up faster.

## Abuse protection

- Every payload is checked with zod. Names and messages have control characters and Unicode direction overrides removed; names also get their spaces collapsed. The client renders text as plain text, so markup stays inert.
- Rate limits live in Redis (a Lua script counts hits in a fixed window), so they hold across several server instances. HTTP: room creation per client address, joining per address and room (this also slows password guessing), extending. Sockets: messages per person (default 15 per 10 seconds) and a separate limit for edits, deletes, reactions and host actions. A limited request gets a `RATE_LIMITED` code and a retry time. If Redis is slow or down the limiter lets requests through instead of blocking the chat.
- Passwords are stored as bcrypt hashes, and the host never needs the password. The host can remove people (the same session can't rejoin) and lock the room.
- CORS is limited to `CLIENT_URL`, and helmet sets the security headers.

## Queues

Two BullMQ queues run on the same Redis (`RUN_WORKERS=false` moves the workers to another process):

- `history`: every message is queued after it is broadcast, and a worker writes it to MongoDB. Sending never waits on the database. The job id is `roomId_messageId` and the write is an upsert, so a retry or a second run stores one copy. A failed write is retried 8 times with exponential backoff; jobs that still fail are kept for a week.
- `lifecycle`: delayed jobs created with the room fire the 5 and 1 minute warnings and the close. Closing tells the members, drops their sockets and deletes the room's keys. Extending a room cancels its old jobs and schedules new ones; a job that fires with an outdated expiry is ignored.

MongoDB documents carry an `expireAt` (room end plus 15 minutes) and a TTL index removes them.

## Status

- [x] Project structure, config validation, health check, Docker services
- [x] Rooms, join tokens, realtime messages
- [x] Web UI: create form, join page, live chat, countdown, invite link and QR, light and dark theme, mobile layout
- [x] Queue-based history, timed warnings, room expiry, extend time
- [x] Redis adapter, two instances behind nginx
- [x] AI summary (Python worker) and chat export
