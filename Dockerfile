FROM node:24-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci
COPY . .

# VITE_* is public and must be supplied when the image is built. Never pass
# service-role keys or other server secrets as Docker build arguments.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
    VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY}
RUN test -n "$VITE_SUPABASE_URL" && test -n "$VITE_SUPABASE_ANON_KEY" && npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /app
# Runtime sem node_modules e sem TypeScript: frontend em dist/client e API no bundle
# esbuild autocontido dist/server/vercel-handler.mjs (todas as dependências embutidas).
# api/index.ts é a entrada da Vercel (importa @vercel/functions) e fica fora da imagem.
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/serve.mjs /app/server/run-cron.mjs ./server/
# Smoke de build: falha aqui se o bundle passar a depender de um pacote ausente na imagem.
RUN node -e "import('./dist/server/vercel-handler.mjs').then((m) => { if (typeof m.handleRequest !== 'function') throw new Error('handleRequest ausente no bundle da API'); })"
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e 'fetch("http://127.0.0.1:3000/api/health").then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))'
CMD ["node", "server/serve.mjs"]
