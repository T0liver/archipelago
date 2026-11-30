import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRelayServer } from './server.ts';

async function main(): Promise<void> {
  const port = Number(process.env.PORT ?? '4318');
  const host = process.env.HOST ?? '127.0.0.1';
  const defaultWebDist = fileURLToPath(new URL('../../web-app/dist', import.meta.url));
  const staticDir = process.env.STATIC_DIR ?? defaultWebDist;
  const hasStaticBundle = fs.existsSync(staticDir);

  const server = await createRelayServer({
    port: Number.isFinite(port) && port >= 0 ? port : 4318,
    host,
    staticDir: hasStaticBundle ? staticDir : undefined,
  });

  // eslint-disable-next-line no-console
  console.log(
    `[archipelago/focus-relay] Listening at ${server.httpUrl} (WS: ${server.wsUrl})` +
      (hasStaticBundle ? ` · Serving web bundle from ${staticDir}` : ' · API & WS mode')
  );

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

void main().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error('[archipelago/focus-relay] Fatal startup error:', err);
  process.exit(1);
});
