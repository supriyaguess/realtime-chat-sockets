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
client/      web app (added in a later step)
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
```

## Status

- [x] Project structure, config validation, health check, Docker services
- [ ] Rooms, join tokens, realtime messages
- [ ] Web UI
- [ ] Queue-based history, room expiry, AI summaries
