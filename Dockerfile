FROM node:20-alpine

RUN apk add --no-cache python3 py3-pip py3-pillow font-dejavu php openjdk21-jdk ffmpeg \
 && ln -sf "$(command -v python3)" /usr/local/bin/python3 \
 && ln -sf "$(command -v php || command -v php84 || command -v php83)" /usr/local/bin/php \
 && ln -sf /usr/lib/jvm/java-21-openjdk/bin/java /usr/local/bin/java \
 && ln -sf /usr/lib/jvm/java-21-openjdk/bin/javac /usr/local/bin/javac \
 && python3 -c 'print(1)' && php -r 'echo 1;' && javac -version \
 && pip3 install --break-system-packages --no-cache-dir whatsapp-chat-exporter \
 && wtsexporter --help >/dev/null

ARG BACALHAU_VERSION=v1.9.9
RUN arch="$(uname -m)" \
 && case "$arch" in \
      x86_64) bacalhau_arch=amd64 ;; \
      aarch64|arm64) bacalhau_arch=arm64 ;; \
      *) echo "Unsupported Bacalhau architecture: $arch" && exit 1 ;; \
    esac \
 && wget -qO /tmp/bacalhau.tar.gz "https://get.bacalhau.org/releases/stable/${BACALHAU_VERSION}/bacalhau_${BACALHAU_VERSION}_linux_${bacalhau_arch}.tar.gz" \
 && tar -xzf /tmp/bacalhau.tar.gz -C /tmp \
 && install -m 0755 /tmp/bacalhau /usr/local/bin/bacalhau \
 && rm -f /tmp/bacalhau.tar.gz /tmp/bacalhau \
 && bacalhau version

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
RUN npm ci --include=dev --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 8080

CMD ["node", "server/index.js"]
