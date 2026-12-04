# Deployment

The project is two pieces:

| Piece | Where it runs | Why |
| --- | --- | --- |
| `app/` (React + Vite) | GitHub Pages, static | No server needed, built by `.github/workflows/deploy-pages.yml` |
| `server/` (FastAPI) | Any container host, e.g. Render | SSE chat streaming and edge-tts need a long-lived process, not serverless |

GitHub Pages alone can only serve files, so the frontend has to call the backend over HTTPS from a
different origin. That is why the API base is injected at build time and the backend must allow the
Pages origin through CORS.

## 1. Frontend — GitHub Pages (automated)

Every push to `main` that touches `app/**` or the deployment workflow runs the workflow. It derives
`VITE_BASE` from the repository name and publishes `app/dist`.

- Repository: <https://github.com/Marcinho11-dort/IWishthiseds>
- URL: <https://marcinho11-dort.github.io/IWishthiseds/>
- The repository's Pages source must be **GitHub Actions** (`build_type: workflow`), not
  *Deploy from a branch*. With the branch source, Jekyll renders `README.md` as the homepage and
  overwrites the app on every push.
- `VITE_API_BASE` comes from the repository variable of the same name
  (Settings → Secrets and variables → Actions → Variables). When it is empty the app calls `/api`
  on its own origin, which only works behind the dev proxy.
- `app/scripts/spa-fallback.mjs` copies `index.html` to `404.html` so deep links such as
  `/IWishthiseds/map` still boot the router (Pages answers them with a 404 status but the app renders).

## 2. Backend — Render (one-time, ~2 minutes)

`render.yaml` is a blueprint for the Docker image in `Dockerfile`.

1. Open <https://dashboard.render.com/blueprints> and sign in with GitHub.
2. **New Blueprint Instance** → choose the `Marcinho11-dort/IWishthiseds` repository → **Apply**.
3. Wait for the first build (a few minutes). The service URL looks like
   `https://agropulse-uz-api-jdfq.onrender.com`.
4. Check it: `https://<service>.onrender.com/api/health` must return `{"ok":true,...}`.
5. Optional: add `GEMINI_API_KEY` in the service's Environment tab to enable live AI chat,
   vision and speech-to-text. Without it the assistant runs as an explicit test double.

Free plan notes:

- The instance sleeps after ~15 minutes of inactivity; the first request afterwards takes
  ~30–60 s. Open the API URL once before a demo to warm it up.
- The container filesystem is ephemeral: `server/storage` (TTS cache, field visits) resets on
  restart. Dataset files are baked into the image, so nothing important is lost.

## 3. Connect the two

The backend is live at `https://agropulse-uz-api-jdfq.onrender.com` and the workflow already builds the
frontend against it (the `VITE_API_BASE` fallback in `.github/workflows/deploy-pages.yml`).

To point the frontend at a different backend, set the repository variable `VITE_API_BASE`
(Settings → Secrets and variables → Actions → Variables) — it overrides the default — and re-run the
workflow (Actions → *Deploy app to GitHub Pages* → Run workflow).

The backend must list the Pages origin in `CORS_ORIGINS`. `render.yaml` includes
`https://marcinho11-dort.github.io` and the previous `https://stich101.github.io` origin.

## Local development

The Vite dev server proxies `/api` to `http://127.0.0.1:8000`, so no CORS setup is needed:

```bash
cd server && .venv/Scripts/python -m uvicorn app.main:app --reload --port 8000
cd app && npm run dev
```
