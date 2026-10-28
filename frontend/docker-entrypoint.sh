#!/bin/sh
set -eu

: "${BACKEND_URL:?BACKEND_URL environment variable is required (LangGraph API URL)}"
: "${INVESTIA_API_KEY:?INVESTIA_API_KEY environment variable is required}"

# Cloud Run/Compute default SA identity token, with the backend URL as audience.
# The ID token expires after ~1h; we refresh it in a loop and reload nginx so the
# proxy Authorization header never goes stale.
METADATA_URL="http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${BACKEND_URL}"
REFRESH_SECONDS="${TOKEN_REFRESH_SECONDS:-600}"

render_config() {
    token="$1"
    BACKEND_URL="$BACKEND_URL" \
    INVESTIA_API_KEY="$INVESTIA_API_KEY" \
    GOOGLE_ID_TOKEN="$token" \
        envsubst '${BACKEND_URL} ${INVESTIA_API_KEY} ${GOOGLE_ID_TOKEN}' \
        < /etc/nginx/conf.d/default.conf.template \
        > /etc/nginx/conf.d/default.conf
}

fetch_token() {
    curl -fsS -H "Metadata-Flavor: Google" "$METADATA_URL"
}

# Initial render: fail fast if we can't obtain a token.
GOOGLE_ID_TOKEN="$(fetch_token)"
render_config "$GOOGLE_ID_TOKEN"

# Start nginx and keep the token fresh in the background.
nginx -g 'daemon off;' &
NGINX_PID=$!

while true; do
    sleep "$REFRESH_SECONDS"
    NEW_TOKEN="$(fetch_token)" || {
        echo "[entrypoint] token refresh failed, keeping previous token" >&2
        continue
    }
    if [ "$NEW_TOKEN" != "$GOOGLE_ID_TOKEN" ]; then
        GOOGLE_ID_TOKEN="$NEW_TOKEN"
        render_config "$GOOGLE_ID_TOKEN"
        kill -HUP "$NGINX_PID"
    fi
done
