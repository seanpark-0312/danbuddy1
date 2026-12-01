"use client";

import { useEffect, useRef } from "react";

/**
 * While `active` is true, time it; when it turns false, the component unmounts,
 * or the tab is closed/hidden for good (pagehide), call `onEnd(seconds)` once.
 * `onEnd` can change between renders; the latest one is used.
 */
export function useTimed(active: boolean, onEnd: (seconds: number) => void) {
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      end.current(Math.max(1, Math.round((Date.now() - started) / 1000)));
    };
    window.addEventListener("pagehide", finish);
    return () => {
      window.removeEventListener("pagehide", finish);
      finish();
    };
  }, [active]);
}
