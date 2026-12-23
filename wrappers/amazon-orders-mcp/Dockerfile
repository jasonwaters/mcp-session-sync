ARG UPSTREAM_TAG=3.0.5
FROM alexdlaird/amazon-orders-mcp:${UPSTREAM_TAG}

COPY --chown=1000:1000 session_sync_server.py /app/session_sync_server.py

ENTRYPOINT ["python", "/app/session_sync_server.py"]
