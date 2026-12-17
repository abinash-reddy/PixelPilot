import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <main id="main" className="dot-grid grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <div className="flex justify-center"><Logo /></div>
        <p className="label-mono mt-10">404 / Off the map</p>
        <h1 className="mt-3 font-display text-5xl leading-none">This page isn’t on the flight plan.</h1>
        <p className="mt-4 text-muted">The link may be old, or the project may belong to a different account.</p>
        <Link href="/projects" className="mt-8 inline-flex h-10 items-center rounded-lg bg-fg px-4 text-sm font-medium text-ink">Back to projects</Link>
      </div>
    </main>
  );
}
