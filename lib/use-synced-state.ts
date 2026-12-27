"use client";

import { useState } from "react";

/**
 * useState for rows that came from the server: starts over from `initial` whenever the server sends a new one.
 * Next keeps visited pages mounted (cacheComponents), so with plain useState a page you come back to would go on
 * showing the rows it first loaded. Filters and other UI state on the page are left alone.
 */
export function useSyncedState<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setValue(initial);
  }
  return [seen !== initial ? initial : value, setValue] as const;
}
