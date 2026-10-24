#!/bin/sh
set -eu

: "${BACKEND_URL:?BACKEND_URL environment variable is required (LangGraph API URL)}"
: "${INVESTIA_API_KEY:?INVESTIA_API_KEY environment variable is required}"

envsubst '${BACKEND_URL} ${INVESTIA_API_KEY}' \
    < /etc/nginx/conf.d/default.conf.template \
    > /etc/nginx/conf.d/default.conf

exec nginx -g 'daemon off;'
