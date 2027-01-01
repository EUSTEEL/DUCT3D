import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    chunkSizeWarningLimit: 750,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-three',
              test: /node_modules[\\/]three[\\/]/,
              priority: 35,
            },
            {
              name: 'vendor-r3f',
              test: /node_modules[\\/](@react-three|three-stdlib|troika-|maath|suspend-react|zustand|its-fine|react-use-measure|camera-controls)/,
              priority: 30,
            },
            {
              name: 'vendor-dxf',
              test: /node_modules[\\/]@tarikjabiri[\\/]dxf/,
              priority: 25,
            },
            {
              name: 'vendor-icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
})
