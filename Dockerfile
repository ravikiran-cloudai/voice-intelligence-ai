FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# The release workflow passes the version in; "dev" for local builds
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

# Install the latest Debian security fixes
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
# Upgrade the packaging tools that come with the base image
RUN pip install --no-cache-dir --upgrade pip setuptools wheel

COPY requirements.txt .

# Install the app's libraries, then remove pip: the running app never needs it
RUN pip install --no-cache-dir -r requirements.txt \
 && pip uninstall -y pip

COPY app ./app

RUN mkdir -p /app/storage

EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
