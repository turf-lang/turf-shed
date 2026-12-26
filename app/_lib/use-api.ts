"use client";

import { useEffect, useState } from "react";
import { ApiError } from "./api.ts";

export type ApiState<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "failed"; reason: "signed-out" | "not-linked" | "not-found" | "unavailable" };

const REASONS = { 401: "signed-out", 403: "not-linked", 404: "not-found" } as const;

/** `load` must keep its identity between renders, or it runs again. */
export function useApi<T>(load: (signal: AbortSignal) => Promise<T>): ApiState<T> {
  const [state, setState] = useState<ApiState<T>>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    load(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ status: "ready", data }),
      (error) => {
        if (controller.signal.aborted) return;
        const reason = error instanceof ApiError ? REASONS[error.status as keyof typeof REASONS] : undefined;
        setState({ status: "failed", reason: reason ?? "unavailable" });
      },
    );
    return () => controller.abort();
  }, [load]);

  return state;
}
