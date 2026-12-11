import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Builds everything (including the RDKit WebAssembly file) into one HTML file
// that opens by double-click, with no server and no internet needed.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: {
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 50_000,
    cssCodeSplit: false,
  },
})
