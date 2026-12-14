# XO · Forehead Edition (Next.js 14 + Upstash Redis + Pusher + Vercel Blob)

## Features & Mechanics
- **Endless Match & Random Seats**: Rounds continue indefinitely via **Rematch** until a player leaves (`Leave game` or closing the tab). Each rematch shuffles X and O randomly (`shuffleSeats`) while keeping each player's score.
- **Sliding 10-Minute Inactivity Window**: Rooms use `ROOM_IDLE_SECONDS = 600` in Upstash Redis, refreshed (`touchRoom`) on every room action (`create`, `get`, `join`, `move`, `reset`, `react`, `rename`, `leave`, `heartbeat`).
- **Presence Heartbeat**: Clients send `POST /api/rooms/[id]/heartbeat` every 20 seconds and `navigator.sendBeacon` to `/leave` on `pagehide` / `beforeunload`. Any seated player or spectator silent for 60 seconds is automatically pruned (`pruneStale`).

## Assets & Initial Setup
1. **`public/forehead.jpg`** — Save your forehead close-up photo here (grid coordinates in `config/board.ts` are tuned to `left: 24, top: 4, width: 52, height: 30` for your square photo, and can be adjusted live at `/admin`).
2. **Reactions & Memes** — Seeded with 5 emojis (`😂 🔥 😭 😤 🫡`). Upload custom stickers (cropped 256x256) and win/loss/draw memes (cropped 1:1 or 4:5) in `/admin`, or paste GitHub raw `https://` URLs.

## Connect a Vercel Blob Store & Deploy
1. Create a free Redis database in [Upstash](https://console.upstash.com) and copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
2. Create a free Channels app in [Pusher](https://dashboard.pusher.com) and copy `PUSHER_APP_ID`, `PUSHER_SECRET`, `NEXT_PUBLIC_PUSHER_KEY`, and `NEXT_PUBLIC_PUSHER_CLUSTER`.
3. Push the `vercel-nextjs/` folder contents to the root of your GitHub repository and import the project in Vercel.
4. In your **Vercel Dashboard**, open your project -> **Storage** -> **Create Database** -> select **Blob** -> click **Continue**, name the store (e.g. `xo-media`), and click **Create & Connect** to automatically inject `BLOB_READ_WRITE_TOKEN` into your Vercel Environment Variables.
5. Add all remaining environment variables from `.env.example` in **Project Settings -> Environment Variables** (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `PUSHER_APP_ID`, `PUSHER_SECRET`, `NEXT_PUBLIC_PUSHER_KEY`, `NEXT_PUBLIC_PUSHER_CLUSTER`, `ADMIN_PASSWORD`, and a random 32+ char `ADMIN_SECRET`).
6. Open **Deployments** in Vercel and click **Redeploy** so the serverless functions pick up `BLOB_READ_WRITE_TOKEN` and the rest of the environment variables.
