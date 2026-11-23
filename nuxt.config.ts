import tailwindcss from '@tailwindcss/vite';

export default defineNuxtConfig({
  future: {
    compatibilityVersion: 4
  },
  ssr: false,
  compatibilityDate: '2025-07-15',
  devtools: { enabled: process.env.NODE_ENV !== 'production' },
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss() as any]
  },
  app: {
    head: {
      title: 'KRISTA Lite — Non-Custodial SPV Wallet',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'color-scheme', content: 'light dark' },
        { name: 'theme-color', content: '#070b14' },
        {
          name: 'description',
          content:
            'Zero-sync, non-custodial KristaTech (KRISTA) SPV light wallet supporting Electrum WebSocket, Taproot kt1p..., PoL lock protection, and BIP174 PSBT.'
        }
      ],
      script: [
        {
          src: '/theme-init.js'
        }
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' },
        { rel: 'manifest', href: '/manifest.webmanifest' }
      ]
    }
  },
  nitro: {
    routeRules: {
      '/**': {
        headers: {
          'X-Frame-Options': 'DENY',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
        }
      }
    }
  },
  devServer: {
    host: '127.0.0.1',
    port: 27810
  }
});
