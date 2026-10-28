FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
# Opcional: se VITE_LANGGRAPH_API_URL não for definida no build, o frontend
# usa a própria origem (same-origin) e o nginx faz o proxy para o backend.
ARG VITE_LANGGRAPH_API_URL
ENV VITE_LANGGRAPH_API_URL=${VITE_LANGGRAPH_API_URL}
RUN npm run build

FROM nginx:alpine
RUN apk add --no-cache gettext curl
COPY nginx.conf.template /etc/nginx/conf.d/default.conf.template
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
