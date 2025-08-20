# Qenani Chat • Full v3

Features:
- Signup/Login (JWT + bcrypt)
- Global chat + Direct Messages
- Live updates via WebSocket (no refresh needed)
- Unread counters (global + DMs)
- Online presence (heartbeat)
- Admin: create users, block/unblock users, delete messages, see overview
- Superuser bootstrap via env
- Deploy-ready (Heroku/Railway/Docker)

## Run locally
```bash
pip install -r requirements.txt
# optional: export envs (or use defaults)
uvicorn server:app --host 0.0.0.0 --port 8000
# then open http://localhost:8000
```

## Deploy
- Heroku: push repo, it will use Procfile/runtime.txt automatically.
- Railway: set envs (JWT_SECRET, SUPERUSER_*), deploy.
- Docker: `docker build -t qenani-chat . && docker run -p 8000:8000 qenani-chat`

## Admin
- On first boot, call `POST /api/superuser/init` to create admin from env if missing.
- Admin endpoints are under `/api/admin/*` and require admin JWT.
