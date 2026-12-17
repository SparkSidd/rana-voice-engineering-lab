# syntax=docker/dockerfile:1
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

ARG UID=10001
RUN adduser \
    --disabled-password \
    --gecos "" \
    --home "/home/appuser" \
    --shell "/sbin/nologin" \
    --uid "${UID}" \
    appuser

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    ca-certificates \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

USER appuser
WORKDIR /app

ENV PATH="/home/appuser/.local/bin:${PATH}"

# Install production Python dependencies first to leverage Docker layer caching
COPY --chown=appuser:appuser agent/requirements.txt ./agent/requirements.txt
RUN python -m pip install --user --no-cache-dir -r agent/requirements.txt

# Copy repository root package metadata and agent source
COPY --chown=appuser:appuser pyproject.toml ./pyproject.toml
COPY --chown=appuser:appuser agent/ ./agent/

# Pre-download Silero VAD and turn-detector model weights at build time
RUN python agent/agent.py download-files

CMD ["python", "agent/agent.py", "start"]
