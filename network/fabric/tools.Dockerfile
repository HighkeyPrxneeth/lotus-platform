# Fabric command-line tools (cryptogen, configtxgen, osnadmin, peer) for the pinned Fabric release.
# Fabric 3.x publishes no tools image, so the official release binaries are verified by checksum
# and layered onto the official peer image, which already provides `peer` and a glibc userland.
ARG FABRIC_VERSION=3.1.5

FROM node:22.23.4-alpine3.24 AS download
ARG FABRIC_VERSION
RUN set -eu; \
    case "$(uname -m)" in \
      x86_64) arch=amd64; sum=b9c31fd490991e76f8acb1835dee09fc19fee5428cb13e190ee6e0bdd2c37858 ;; \
      aarch64) arch=arm64; sum=4a42cad740a7e0373eda6bf1e27c86e9b06132f9bb751daf7f0f7dc1d1bbfed9 ;; \
      *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;; \
    esac; \
    file="hyperledger-fabric-linux-$arch-$FABRIC_VERSION.tar.gz"; \
    wget -q "https://github.com/hyperledger/fabric/releases/download/v$FABRIC_VERSION/$file"; \
    echo "$sum  $file" | sha256sum -c -; \
    mkdir /fabric; \
    tar -xzf "$file" -C /fabric bin/cryptogen bin/configtxgen bin/osnadmin

FROM hyperledger/fabric-peer:${FABRIC_VERSION}
COPY --from=download /fabric/bin/ /usr/local/bin/
ENV FABRIC_LOGGING_SPEC=warn HOME=/tmp
WORKDIR /state
