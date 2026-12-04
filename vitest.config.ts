import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'src/test/', '*.config.ts', '*.d.ts']
    }
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer'),
      '@main': resolve(__dirname, 'src/main'),
      // Node builtins are left to resolve natively: Vitest externalizes them for SSR, so
      // src/main tests get the real `fs/promises`/`path`/`crypto`. The only module that must
      // never load is onnxruntime-node (native binary, only used inside the transcriber worker).
      'onnxruntime-node': resolve(__dirname, 'src/renderer/lib/vite-stubs/onnxruntime-node-stub.ts')
    }
  },
  server: {
    // `desktopCapturer`/`screen` reach here only through type-only imports, which are erased — but
    // any future value import from `electron` in a test would fail with a confusing "No such
    // builtin" error. Fail loudly and specifically instead.
    deps: {
      external: [/^electron$/]
    }
  }
})