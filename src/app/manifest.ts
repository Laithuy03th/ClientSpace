import type { MetadataRoute } from 'next';
/** Installable shell only. public/sw.js handles push only and has no fetch handler, so no private media or money is cached offline. */
export default function manifest(): MetadataRoute.Manifest { return { name: 'ClientSpace', short_name: 'ClientSpace', start_url: '/app', display: 'standalone', background_color: '#f1f8f2', theme_color: '#f1f8f2', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] }; }
