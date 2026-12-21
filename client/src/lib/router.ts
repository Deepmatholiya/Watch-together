import { useEffect, useState } from 'react';

/** A tiny history-API router: just "/" and "/r/:roomId". */
export function usePath() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return path;
}

export function navigate(to: string, state: unknown = null) {
  window.history.pushState(state, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
