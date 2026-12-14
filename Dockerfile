FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim-bookworm
WORKDIR /bearing
COPY pyproject.toml ./
COPY app ./app
COPY config ./config
RUN pip install --no-cache-dir . && useradd --create-home bearing
COPY --from=frontend /build/dist ./frontend/dist
USER bearing
EXPOSE 8000
CMD ["python", "-m", "app", "--public-samples", "--bind-public"]
