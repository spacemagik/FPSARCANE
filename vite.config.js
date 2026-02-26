import { defineConfig } from 'vite'

export default defineConfig({
  assetsInclude: ['**/*.spz', '**/*.wasm'],
  optimizeDeps: {
    exclude: ['@sparkjsdev/spark'],
  },
  server: {
    fs: {
      allow: ['..']
    },
    // Remove COOP/COEP headers if they're causing 431 errors
    // These headers might not be necessary for Spark.js
    // headers: {
    //   'Cross-Origin-Embedder-Policy': 'require-corp',
    //   'Cross-Origin-Opener-Policy': 'same-origin',
    // }
  },
  // Configure MIME types for WebAssembly
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url.endsWith('.wasm')) {
        res.setHeader('Content-Type', 'application/wasm')
      }
      next()
    })
  }
})
