# FrameLab AI

A design studio with AI image generation, local background removal, and upscaling.
React + Vite frontend, Node + Express backend, MongoDB + Mongoose. No payments required.

## Quick start

Needs **Node 20.19+** and **MongoDB** (local, Atlas, or `docker compose up -d`).

### Option A — one command (requires the root `concurrently` install)

```bash
# From the project root (image-editor/)
npm install          # installs concurrently
npm run dev          # starts backend (:4000) and frontend (:5173) together
```

### Option B — two terminals

```bash
# Terminal 1 — API
cd backend
npm install
cp .env.example .env   # then set JWT_SECRET (command is inside the file)
npm run dev            # http://localhost:4000

# Terminal 2 — web app
cd frontend
npm install
npm run dev            # http://localhost:5173
```

### Option C — Windows PowerShell all-in-one (rembg + backend + frontend)

```powershell
.\start-framelab.ps1
```

This starts the rembg background-removal server on port 7000, the Node backend on port 4000,
and the Vite frontend on port 5173 in separate windows. Close any window to stop that process.

## Background removal (local rembg)

Background removal runs on your own machine — free, no API key needed.

```bash
pip install rembg[cli]        # one-time install
rembg s --port 7000 --no-ui   # keep running while using the app
```

The first request downloads the `u2netp` model (~170 MB). Subsequent calls are fast.
Configure via `.env`:

| Variable | Default | Purpose |
|---|---|---|
| `REMBG_URL` | `http://127.0.0.1:7000` | rembg server URL |
| `REMBG_MODEL` | `u2netp` | Model name |
| `REMBG_TIMEOUT_MS` | `600000` | Request timeout (ms, min 300000) |

## Image generation

Text-to-image uses **Pollinations.ai** — free, no API key required.
Images may include a provider watermark; use the canvas Crop tool to trim edges if needed.

## Credits

- New users get 5 credits. The demo button adds 10 (`ENABLE_TEST_TOPUP`, off in production).
- Before an AI call a credit is atomically *held*. It is deducted only after the result is saved,
  and always released on failure (finally block + periodic TTL sweep every 2 min).
- If a request gets stuck, click **Unlock credits** in the top bar to clear the lock instantly.
- Uploads, saving, and exporting are free.

## API

All routes are under `/api`. All except `health`, `config`, `register`, and `login` require
`Authorization: Bearer <token>`.

| Method and path | Purpose |
|---|---|
| `POST /auth/register`, `/auth/login`; `GET /auth/me` | Accounts |
| `POST /credits/topup` | Demo credits |
| `POST /credits/unlock` | Clear stuck in-flight credit lock |
| `POST /ai/generate` `{prompt, aspectRatio}` | Text to image (Pollinations.ai) |
| `POST /ai/remove-background` `{assetId}` or multipart `image` | Background removal (local rembg) |
| `POST /ai/upscale` `{assetId}` or multipart `image` | 2× upscale (sharp, in-process) |
| `GET/POST /assets`; `GET /assets/:id/file`; `DELETE /assets/:id` | Asset library |
| `GET/POST /designs`; `GET/PUT/DELETE /designs/:id` | Saved designs |

## Environment variables (backend/.env)

Copy `backend/.env.example` to `backend/.env` and fill in `JWT_SECRET`.
All other values have sensible defaults for local development.

| Variable | Required | Default |
|---|---|---|
| `JWT_SECRET` | Yes (≥32 chars) | — |
| `MONGODB_URI` | No | `mongodb://127.0.0.1:27017/canvas-ai` |
| `PORT` | No | `4000` |
| `REMBG_URL` | No | `http://127.0.0.1:7000` |
| `REMBG_MODEL` | No | `u2netp` |
| `REMBG_TIMEOUT_MS` | No | `600000` |
| `ENABLE_TEST_TOPUP` | No | `true` (dev), `false` (prod) |
| `UPLOAD_DIR` | No | `./uploads` |

> The MongoDB database is named `canvas-ai` by default. This name is kept intentionally
> so existing local databases are not broken by the FrameLab AI rename.

## Project layout

```
image-editor/
├── backend/src/
│   ├── config.js           env + rembg timeouts
│   ├── app.js              Express app factory
│   ├── server.js           startup + periodic hold sweep
│   ├── routes/             auth, credits, ai, assets, designs
│   ├── middleware/         auth, errors, rateLimit, upload
│   ├── models/             User, Asset, Design (Mongoose)
│   └── services/
│       ├── credits.js      withCredit, HOLD_TTL, forceUnlockHolds
│       ├── storage.js      local disk (swap for S3 in production)
│       ├── assets.js       createAsset, findOwnedAsset
│       ├── images.js       normalizeImage (sharp)
│       └── ai/
│           ├── index.js    re-exports active provider
│           └── pollinations.js  generate (Pollinations), removeBackground (rembg), upscale (sharp)
└── frontend/src/
    ├── pages/              StudioPage, GalleryPage, AuthPage
    ├── components/         TopBar, Sidebar, CanvasStage, PropertiesPanel, …
    ├── editor/             draw.js, geometry.js, history.js, elements.js
    ├── api.js              typed fetch wrapper with per-route timeouts
    └── auth.jsx            AuthContext
```

## Editor controls

Drag to move · corner handles resize (images lock ratio; Shift to stretch) ·
top handle rotates (Shift snaps 15°) · Delete/Backspace removes selected ·
Escape deselects · Arrow keys nudge 1 px (Shift = 10 px) · Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z redo

## Production notes

- Run `cd frontend && npm run build`, then start the backend with `NODE_ENV=production`;
  it serves `frontend/dist` from the same origin.
- Put the app behind HTTPS. Configure `trust proxy` if behind a reverse proxy.
- Move `services/storage.js` from local disk to object storage (S3, R2, etc.).
- The JWT is kept in `localStorage`; consider HttpOnly cookies for higher security.
- Rate limiting is in-memory and per-process; use a shared store (Redis) for multi-instance.
