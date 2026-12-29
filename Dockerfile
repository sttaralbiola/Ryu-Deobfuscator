FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends nodejs python3 curl unzip git ca-certificates
RUN git clone https://github.com/caomod2077/Deobfuscator-Luraph-V15 /engine && git -C /engine checkout d941f25ccc8c6d0cd519aeaf00433dbba96c554b \
 && curl -sSL -o /tmp/l.zip https://github.com/luau-lang/luau/releases/download/0.751/luau-ubuntu.zip \
 && unzip -o /tmp/l.zip luau luau-ast -d /engine/bin && chmod +x /engine/bin/luau*
WORKDIR /app
COPY server.js ./
COPY public ./public
RUN useradd -m app
USER app
ENV ENGINE_DIR=/engine
CMD ["node","server.js"]
