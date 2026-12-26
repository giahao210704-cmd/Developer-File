FROM node:22-alpine
WORKDIR /app
COPY --chmod=444 server.mjs ./
COPY --chmod=444 *.json ./
USER node
ENV PORT=8080 BIND=0.0.0.0 METRICS_BIND=0.0.0.0
EXPOSE 8080 9091
HEALTHCHECK --interval=10s --timeout=4s --retries=6 CMD ["node","-e","fetch('http://127.0.0.1:8080/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server.mjs"]
