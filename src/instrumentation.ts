import type { Instrumentation } from "next";

/** Logs every unhandled server error as structured JSON (visible in Vercel logs). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const e = error as { name?: string; message?: string; digest?: string; code?: string };
  console.error(
    JSON.stringify({
      level: "error",
      event: "server.exception",
      ts: new Date().toISOString(),
      path: request.path.split("?")[0],
      method: request.method,
      routeType: context.routeType,
      routePath: context.routePath,
      errorName: e?.name,
      errorCode: e?.code,
      errorMessage: e?.message?.slice(0, 200),
      digest: e?.digest,
    }),
  );
};
