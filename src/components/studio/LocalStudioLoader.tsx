"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Logo } from "@/components/brand/Logo";
import { loadLocalProjectBundle } from "@/lib/local-store";
import { Studio } from "./Studio";

const subscribe = () => () => {};

export function LocalStudioLoader({ projectId }: { projectId: string }) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const bundle = hydrated ? loadLocalProjectBundle(projectId) : undefined;

  if (bundle === undefined) {
    return (
      <main id="main" className="grid min-h-dvh place-items-center bg-ink px-6">
        <p className="font-mono text-xs tracking-wider text-muted">Loading workspace…</p>
      </main>
    );
  }

  if (!bundle) {
    return (
      <main id="main" className="dot-grid grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <Logo />
          <p className="label-mono mt-10">404 / Off the map</p>
          <h1 className="mt-3 font-display text-5xl leading-[0.95]">This page isn’t on the flight plan.</h1>
          <p className="mt-4 max-w-sm text-sm text-muted">The link may be old, or this local project was cleared from browser storage.</p>
          <Link href="/projects" className="mt-8 inline-flex h-10 items-center rounded-lg bg-fg px-5 text-sm font-medium text-ink">
            Back to projects
          </Link>
        </div>
      </main>
    );
  }

  return <Studio initial={bundle} localMode />;
}
