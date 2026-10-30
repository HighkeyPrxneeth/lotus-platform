# LOTUS chaincode-as-a-service image. Build context: repository root (see /.dockerignore).
#   docker build -f chaincode/Dockerfile -t lotus/chaincode .

# Package manifests only, so the dependency layer is rebuilt only when they change.
FROM node:22.23.4-alpine3.24 AS manifests
WORKDIR /src
COPY . .
RUN find . -type f ! -name package.json ! -name package-lock.json -delete && find . -type d -empty -delete

FROM node:22.23.4-alpine3.24 AS dependencies
WORKDIR /lotus
COPY --from=manifests /src ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund --workspace chaincode

FROM node:22.23.4-alpine3.24
ENV NODE_ENV=production
WORKDIR /lotus
COPY --from=dependencies /lotus ./
COPY packages/domain packages/domain
COPY packages/zk/src packages/zk/src
COPY packages/zk/artifacts/verification_key.json packages/zk/artifacts/
COPY chaincode/src chaincode/src
USER node
WORKDIR /lotus/chaincode
EXPOSE 9999
CMD ["node", "src/server.ts"]
