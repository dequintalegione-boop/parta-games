import { testMode } from './test-state.js';

const publishedOrigin = 'https://dequintalegione-boop.github.io';
const projectPath = '/parta-games/';
const counter = 'https://dequintalegione.goatcounter.com/count';

export function setupAnalytics() {
  const { origin, pathname } = location;
  if (testMode || origin !== publishedOrigin ||
      (pathname !== projectPath && pathname !== projectPath + 'index.html')) return () => {};

  const referrer = document.referrer ? new URL(document.referrer) : null;
  let previousPath;
  return (section, title) => {
    const path = projectPath + section;
    if (!navigator.onLine || path === previousPath) return;

    const data = new URLSearchParams({ p: path, t: title });
    if (!previousPath && referrer && referrer.origin !== origin && /^https?:$/.test(referrer.protocol)) {
      data.set('r', referrer.origin);
    }
    data.set('s', [screen.width, screen.height, devicePixelRatio].join(','));
    if (navigator.webdriver) data.set('b', '153');
    previousPath = path;

    // GoatCounter's public browser collection endpoint.
    void fetch(counter + '?' + data, {
      mode: 'no-cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    }).catch(() => {});
  };
}
