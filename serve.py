"""Entrypoint for the LangGraph API server (in-memory runtime, Cloud Run friendly).

Mirrors what ``langgraph dev`` runs, without reload/browser/tunnel:
    python serve.py --host 0.0.0.0 --port 8080 --config langgraph.json --no-reload
"""
from langgraph_api.cli import main

if __name__ == "__main__":
    main()
