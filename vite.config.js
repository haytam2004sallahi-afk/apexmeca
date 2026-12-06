import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'path';
import translateHandler from './api/translate.js';

function localTranslateApi() {
  return {
    name: 'local-translate-api',
    configureServer(server) {
      server.middlewares.use('/api/translate', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 500_000) {
              res.statusCode = 413;
              res.end(JSON.stringify({ error: 'Translation request is too large.' }));
              return;
            }
            chunks.push(chunk);
          }
          req.body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          res.status = (status) => {
            res.statusCode = status;
            return res;
          };
          res.json = (body) => {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(body));
            return res;
          };
          await translateHandler(req, res);
        } catch (error) {
          server.config.logger.error(`[local-translate-api] ${error.message}`);
          if (!res.headersSent) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: 'Invalid translation request.' }));
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const serverEnv = {
    SUPABASE_URL: env.SUPABASE_URL || env.VITE_SUPABASE_URL,
    SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY,
    DEEPL_AUTH_KEY: env.DEEPL_AUTH_KEY,
    DEEPL_API_URL: env.DEEPL_API_URL,
  };
  Object.entries(serverEnv).forEach(([key, value]) => {
    if (!process.env[key] && value) process.env[key] = value;
  });

  return {
    plugins: [localTranslateApi()],
    root: '.',
    build: {
      outDir: 'dist',
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          admin: resolve(__dirname, 'admin.html'),
          blog: resolve(__dirname, 'blog.html'),
        },
      },
    },
    server: {
      port: 5173,
      open: true,
    },
  };
});
