import express from "express";
import path from "path";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { setupMockApi } from "./mockApi";

function parseCliArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function resolvePort(): number {
  const raw = parseCliArg("--port");
  if (raw) {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return parsed;
  }
  return 3000;
}

function resolveHost(): string {
  return parseCliArg("--host") || "0.0.0.0";
}

function startServer() {
  const app = express();
  const PORT = resolvePort();
  const HOST = resolveHost();

  setupMockApi(app);

  let viteServer: ViteDevServer | null = null;

  if (process.env.NODE_ENV !== "production") {
    const viteReady = createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    }).then((server) => {
      viteServer = server;
      return server;
    });

    app.use((req, res, next) => {
      if (viteServer) {
        viteServer.middlewares(req, res, next);
        return;
      }
      viteReady
        .then((server) => server.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`\n  ➜  Local:   http://localhost:${PORT}/`);
    console.log(`  ➜  Network: http://127.0.0.1:${PORT}/\n`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      if (viteServer) {
        void viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
  };

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

startServer();
