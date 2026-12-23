# FrameLab AI

A web-based design editor built with React, Vite, Express, and MongoDB. Supports text-to-image generation, local background removal, upscaling, layers, filters, crop/mask, and a freehand eraser.

## Getting started

You need Node 20.19+ and MongoDB (local, Atlas, or via Docker).

```bash
# Optional: start MongoDB with Docker
docker compose up -d

# Install dependencies
cd backend && npm install
cd ../frontend && npm install

# Set up env
cp backend/.env.example backend/.env
# Fill in JWT_SECRET (see comment inside .env.example)
```

### Running the app

From separate terminals:

```bash
cd backend && npm run dev      # http://localhost:4000
cd frontend && npm run dev     # http://localhost:5173
```

Or run both from the root folder:

```bash
npm install
npm run dev
```

On Windows, you can launch rembg, backend, and frontend together:

```powershell
.\start-framelab.ps1
```

Pass `-NoRembg` or `-NoFrontend` to skip either one.

## Background removal (rembg)

Runs locally with no API key:

```bash
pip install rembg[cli]
rembg s --port 7000 --no-ui
```

The first request downloads the `u2netp` model (~180 MB), so it can take a while depending on your connection.

Config options in `backend/.env`:

- `REMBG_URL` (default `http://127.0.0.1:7000`)
- `REMBG_MODEL` (default `u2netp`)
- `REMBG_TIMEOUT_MS` (default `600000`)

If rembg isn't running, the app shows *"Background removal isn't running right now. Start the rembg server and try again."* No credit gets charged when a request fails.

## Image generation

Uses [Pollinations.ai](https://pollinations.ai) (free, no key needed). Generated images occasionally have a small corner watermark; the Crop tool can trim it out.

## Credits

- New accounts start with 5 credits. In dev mode (`ENABLE_TEST_TOPUP=true`), a **+10 demo credits** button is shown in the top bar.
- Credits are held before a request runs and only deducted if it succeeds.
- If a request crashes and leaves a lock behind, hit **Unlock credits** in the top bar.

## API endpoints

All routes live under `/api`. Protected routes expect `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/auth/register` | Create account |
| `POST` | `/auth/login` | Log in |
| `GET` | `/auth/me` | Current user |
| `POST` | `/credits/topup` | Add demo credits |
| `POST` | `/credits/unlock` | Clear stuck credit lock |
| `POST` | `/ai/generate` | Generate image (Pollinations.ai) |
| `POST` | `/ai/remove-background` | Remove background (rembg) |
| `POST` | `/ai/upscale` | 2x upscale (sharp) |
| `GET/POST` | `/assets` | List or upload assets |
| `GET` | `/assets/:id/file` | Download asset |
| `DELETE` | `/assets/:id` | Delete asset |
| `GET/POST/PUT/DELETE` | `/designs/:id` | Manage saved designs |

The default MongoDB database name is `canvas-ai` (kept as-is so existing local databases stay intact).

## Production notes

- Run behind HTTPS and enable `trust proxy` if using a reverse proxy.
- Swap `services/storage.js` to S3, R2, or similar instead of local disk.
- Move the JWT from `localStorage` to an HttpOnly cookie if you need tighter XSS protection.
- Replace the in-memory rate limiter with Redis if running multiple server instances.
- Set `ENABLE_TEST_TOPUP=false` or `NODE_ENV=production`.

## Layout

```
backend/src/
  config.js              env and rembg settings
  server.js              server startup and hold cleanup loop
  app.js                 Express app setup
  routes/                auth, credits, ai, assets, designs
  middleware/            auth, errors, rateLimit, upload
  models/                User, Asset, Design
  services/
    credits.js           hold/charge logic
    storage.js           local disk storage
    assets.js            asset helpers
    images.js            image validation/normalization
    ai/
      index.js           active provider export
      pollinations.js    generate, removeBackground, upscale

frontend/src/
  pages/                 StudioPage, GalleryPage, AuthPage
  components/            TopBar, Sidebar, CanvasStage, PropertiesPanel, ...
  editor/                draw.js, geometry.js, history.js, elements.js
  api.js                 fetch wrapper and timeouts
  auth.jsx               AuthContext
```
