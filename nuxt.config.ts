import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  modules: ['@nuxtjs/supabase', '@pinia/nuxt', '@vueuse/nuxt', '@nuxtjs/color-mode', '@nuxt/eslint'],
  // StackBoard is a private, per-user workspace: it renders in the browser, Nitro serves the API.
  ssr: false,
  components: [{ path: '~/components', pathPrefix: false }],
  devtools: { enabled: true },
  app: {
    head: {
      title: 'StackBoard',
      titleTemplate: '%s',
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'StackBoard is a calm, real-time project management workspace.' },
        { name: 'application-name', content: 'StackBoard' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-title', content: 'StackBoard' },
        { property: 'og:site_name', content: 'StackBoard' },
        { property: 'og:title', content: 'StackBoard' },
        { name: 'theme-color', content: '#f4f2ee', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#141517', media: '(prefers-color-scheme: dark)' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
    },
  },
  experimental: {
    // Links preload their page when pointed at or focused, not merely because they are on screen. Otherwise the
    // view tabs alone made every board download the calendar and table libraries.
    defaults: { nuxtLink: { prefetchOn: { visibility: false, interaction: true } } },
  },
  css: ['~/assets/css/main.css'],
  colorMode: { classSuffix: '', preference: 'system', fallback: 'light', storageKey: 'stackboard-theme' },
  runtimeConfig: {
    resendApiKey: '',
    emailFrom: '',
    cronSecret: '',
    public: { appUrl: 'http://localhost:3000' },
  },
  routeRules: {
    '/**': {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
      },
    },
    // Browsers must always be able to fetch a newer service worker.
    '/sw.js': { headers: { 'Cache-Control': 'no-cache' } },
  },
  compatibilityDate: '2026-12-01',
  vite: {
    plugins: [tailwindcss()],
    $client: {
      build: {
        rolldownOptions: {
          output: {
            // Everything needed at start-up goes in one file (as Nuxt does by default), except the Supabase
            // client: it is a third of that code and only changes when upgraded, so it stays cached across releases.
            codeSplitting: {
              groups: [
                { name: 'supabase', test: /node_modules[\\/](@supabase|iceberg-js)[\\/]/, priority: 2 },
                { name: 'entry', tags: ['$initial'], priority: 1 },
              ],
            },
          },
        },
      },
    },
  },
  typescript: { strict: true },
  eslint: { config: { stylistic: false } },
  supabase: {
    types: '~~/shared/types/database.types.ts',
    redirectOptions: {
      login: '/login',
      callback: '/confirm',
      exclude: ['/register', '/forgot-password', '/invite/*'],
      saveRedirectToCookie: true,
    },
    cookieOptions: { maxAge: 60 * 60 * 24 * 30, sameSite: 'lax', secure: true },
  },
})
