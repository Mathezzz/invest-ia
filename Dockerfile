FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    LANGGRAPH_RUNTIME_EDITION=inmem

WORKDIR /app

# Dependencies first for better layer caching.
COPY pyproject.toml langgraph.json ./
COPY backend/ ./backend/
COPY serve.py ./

RUN pip install --no-cache-dir -e .

EXPOSE 8080
CMD ["python", "serve.py", "--host", "0.0.0.0", "--port", "8080", "--config", "langgraph.json", "--no-reload"]
