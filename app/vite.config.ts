import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({ base:'./', plugins: [react()], server: { proxy: { '/api/stocks': { target: 'https://api.coinbase.com', changeOrigin: true, rewrite: () => '/v1/tokenized-stocks?page_size=500&include_zero_supply=false' } } } })
