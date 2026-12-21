# Canvas AI Studio (MVP)

A Canva-style design studio with AI image generation, background removal and upscaling.
React + Vite, Node + Express, MongoDB + Mongoose. No payments.

## Quick start
Needs Node 20.19+, MongoDB (local, Atlas, or `docker compose up -d`), and optionally
[`rembg`](https://github.com/danielgatis/rembg) for background removal.

```bash
# Terminal 1: API
cd backend
npm install
cp .env.example .env      # then set JWT_SECRET (command is inside the file)
npm run dev               # http://localhost:4000

# Terminal 2: web app
cd frontend
npm install
npm run dev               # open http://localhost:5173

# Terminal 3 (optional, for background removal): local rembg server
pip install rembg[cli]
rembg s --port 7000 --no-ui
```

With the API (and rembg) running, `cd backend && npm run smoke` checks auth, credits,
AI routes, designs and data isolation end to end.

## AI services
| Feature | Provider |
|---|---|
| Text to image | [Pollinations.ai](https://pollinations.ai) (free, no API key required) |
| Background removal | Local [`rembg`](https://github.com/danielgatis/rembg) HTTP server (`REMBG_URL`, `REMBG_MODEL=u2netp`, `REMBG_TIMEOUT_MS`) |
| Upscaling | In-process `sharp` Lanczos3 2× resize (capped at 4096 px on the long side) |

To use another vendor, add a module in `backend/src/services/ai/` exporting `generate`,
`removeBackground` and `upscale`, then select it in `index.js`.

## Credits
- New users get 5. The demo button adds 10 (`ENABLE_TEST_TOPUP`, off in production by default).
- Before an AI call, a credit is atomically *held*. It is deducted only after the result is
  saved, and released on failure, so parallel requests cannot overspend.
- Uploads, saving and exporting are free.

## API
All routes are under `/api`. All except `health`, `config`, `register` and `login` need
`Authorization: Bearer <token>`.

| Method and path | Purpose |
|---|---|
| POST `/auth/register`, `/auth/login`; GET `/auth/me` | Accounts |
| POST `/credits/topup` | Demo credits |
| POST `/credits/unlock` | Clear stuck credit holds |
| POST `/ai/generate` `{prompt, aspectRatio}` | Text to image |
| POST `/ai/remove-background`, `/ai/upscale` | `{assetId}` or multipart `image` |
| GET, POST `/assets`; GET `/assets/:id/file`; DELETE `/assets/:id` | Library |
| GET, POST `/designs`; GET, PUT, DELETE `/designs/:id` | Saved projects |

## Layout
```
backend/src/    config, app, models/, routes/, middleware/, services/ (credits, storage, assets, ai/)
frontend/src/   pages/, components/, editor/ (rendering, geometry, undo history), api.js, auth.jsx
```

## Editor controls
Drag to move, corner handles to resize (images keep proportions; hold Shift to stretch),
top handle to rotate (Shift snaps to 15°). Delete, Esc, arrow keys (Shift = 10px),
Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z.

## Production
`cd frontend && npm run build`, then start the backend with `NODE_ENV=production`; it serves
`frontend/dist` itself. Before real users:
- Put it behind HTTPS. Behind a proxy, configure Express `trust proxy` so rate limits see real IPs.
- Move files from local disk (`services/storage.js`) to object storage.
- The login token is kept in `localStorage`; consider HttpOnly cookies.
- Add email verification (free signup credits are easy to farm), password reset and storage quotas.
- Rate limiting is in memory, per process.
