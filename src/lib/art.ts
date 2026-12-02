/** srcSet for the hero posters in public/art: 480 and 800 px WebP, the 1600 px JPEG as the largest. */
export const poster = (n: 1 | 2, sizes: string) => ({ src: '/art/moctra-poster-v' + n + '-800.webp', srcSet: `/art/moctra-poster-v${n}-480.webp 480w, /art/moctra-poster-v${n}-800.webp 800w, /art/moctra-poster-v${n}.jpg 1600w`, sizes });
