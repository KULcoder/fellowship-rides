# --- frontend build ---
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# The browser key ends up in public JS by design (restrict it by HTTP referrer in Google Cloud).
ARG VITE_GOOGLE_BROWSER_KEY=""
ENV VITE_GOOGLE_BROWSER_KEY=$VITE_GOOGLE_BROWSER_KEY
# Temporary: shows the "load demo data" button on the roster page when set to 1.
ARG VITE_TEST_TOOLS=""
ENV VITE_TEST_TOOLS=$VITE_TEST_TOOLS
RUN npx vite build

# --- backend runtime ---
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv
WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/app/venv
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/app ./app
COPY --from=web /web/dist /app/frontend/dist
ENV PATH=/app/venv/bin:$PATH \
    FRONTEND_DIST=/app/frontend/dist \
    DB_PATH=/app/data/rides.db
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
