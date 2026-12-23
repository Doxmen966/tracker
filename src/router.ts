import { useSyncExternalStore } from 'react';

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

/** Pfad hinter dem #, zerlegt: "#/bereiche/feld/3" → ["bereiche", "feld", "3"] */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

let depth = 0;

export function go(path: string, replace = false) {
  if (replace) location.replace(`#/${path}`);
  else {
    if (location.hash !== `#/${path}`) depth++;
    location.hash = `/${path}`;
  }
}

/** Zurück im Verlauf, oder zur Elternseite, wenn die Seite direkt geöffnet wurde. */
export function back(parent: string) {
  if (depth > 0) {
    depth--;
    history.back();
  } else go(parent, true);
}
