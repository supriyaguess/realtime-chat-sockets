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
npm test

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
| POST | `/rooms/:id/join` | Join with a display name (and the password if the room has one). Returns a session token that is valid until the room expires |
| GET | `/health` | Redis status |

Realtime events (Socket.IO, `auth: { token }` in the handshake):

- client to server: `message:send` `{ clientMsgId, text }` with an acknowledgement. Retrying with the same `clientMsgId` never creates a duplicate.
- server to client: `room:state` (room info, who you are, recent history), `message:new`, `member:joined`, `member:left`.

## How a room is stored

Everything for a room lives in Redis and expires with it: the room hash, the member hash, the name index and the message stream (capped at 200 entries).
Joining runs as a single Lua script, so the member limit and the unique-name rule hold even when many people join at once.

## Status

- [x] Project structure, config validation, health check, Docker services
- [x] Rooms, join tokens, realtime messages
- [x] Web UI: create form, join page, live chat, countdown, invite link and QR, light and dark theme, mobile layout
- [ ] Queue-based history, room expiry, AI summaries
