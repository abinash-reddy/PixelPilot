"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <p className="label-mono">Something broke</p>
        <h1 className="mt-3 font-display text-4xl leading-none">We hit turbulence.</h1>
        <p className="mt-4 text-muted">An unexpected error stopped this page from loading. Your saved work is not affected.</p>
        {error.digest && <p className="mt-2 font-mono text-xs text-faint">Reference: {error.digest}</p>}
        <button onClick={reset} className="mt-8 inline-flex h-10 items-center rounded-lg bg-fg px-4 text-sm font-medium text-ink">Try again</button>
      </div>
    </main>
  );
}
