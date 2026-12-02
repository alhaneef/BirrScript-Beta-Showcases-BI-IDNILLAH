# BismiLLAH Ar-Rahman Ar-Roheem. birrllm-studio on Render (bun host).
FROM oven/bun:1
WORKDIR /app
COPY . .
ENV PORT=3000
# build the compact knowledge store from jsDelivr-hosted authentic sources at image build
RUN bash tools/build-store.sh || echo "store build skipped; engine still serves curated packs"
EXPOSE 3000
CMD ["bun", "bootstrap.ts"]
