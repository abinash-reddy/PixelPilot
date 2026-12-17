"use client";

import type { PipelineEvent } from "@/lib/types";

export class ClientApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly stage?: string,
    readonly retryable?: boolean,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

async function toError(response: Response): Promise<ClientApiError> {
  let body: { error?: { message?: string; code?: string; stage?: string; retryable?: boolean } } = {};
  try {
    body = await response.json();
  } catch {
    /* non-JSON error body */
  }
  if (response.status === 401 && typeof window !== "undefined") {
    // A hard navigation is intended: the session is gone, so client state must be discarded.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
  return new ClientApiError(
    body.error?.message ?? `Request failed (${response.status}).`,
    response.status,
    body.error?.code ?? "http_error",
    body.error?.stage,
    body.error?.retryable,
  );
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ClientApiError("Could not reach the server. Check your connection and try again.", 0, "network", undefined, true);
  }
  if (!response.ok) throw await toError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** POST and consume an NDJSON stream of pipeline events. Resolves when the stream ends. */
export async function streamEvents(path: string, body: unknown, onEvent: (event: PipelineEvent) => void, signal?: AbortSignal): Promise<void> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}), signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ClientApiError("Could not reach the server. Check your connection and try again.", 0, "network", undefined, true);
  }
  if (!response.ok || !response.body) throw await toError(response);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const flush = (line: string) => {
    if (!line.trim()) return;
    try {
      onEvent(JSON.parse(line) as PipelineEvent);
    } catch {
      console.warn("[pixelpilot] dropped malformed stream line");
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      flush(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
    }
  }
  flush(buffer + decoder.decode());
}
