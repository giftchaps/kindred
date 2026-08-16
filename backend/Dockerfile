FROM python:3.12-slim

WORKDIR /app

# Install dependencies first (layer-cached unless requirements change)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY app/ app/

# Non-root user for principle of least privilege
RUN adduser --disabled-password --gecos "" kindred
USER kindred

EXPOSE 8000

# Bind to 0.0.0.0 so the container port is reachable; PORT env overrides if host sets it
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 2"]
