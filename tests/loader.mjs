import { registerHooks } from "node:module";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/paynix_test";
process.env.SESSION_SECRET ||= "test-session-secret-at-least-32-characters-long";
process.env.NEXT_PUBLIC_APP_URL ||= "http://localhost:3000";
delete process.env.TRUSTED_PROXY_HOPS;
delete process.env.TRUSTED_DEVICE_TTL_SECONDS;
delete process.env.SESSION_IDLE_TIMEOUT_SECONDS;

const projectRoot = path.resolve(import.meta.dirname, "..");
const srcRoot = path.join(projectRoot, "src");
const serverOnlyStub = pathToFileURL(path.join(projectRoot, "tests", "stubs", "server-only.mjs")).href;

function resolveFile(candidate) {
  for (const suffix of ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx", "/index.js"]) {
    const full = candidate + suffix;
    if (existsSync(full) && statSync(full).isFile()) return pathToFileURL(full).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: serverOnlyStub, shortCircuit: true };
    }
    if (specifier === "next/server") {
      return { url: pathToFileURL(path.join(projectRoot, "node_modules", "next", "server.js")).href, shortCircuit: true };
    }
    if (specifier === "next/headers") {
      return { url: pathToFileURL(path.join(projectRoot, "node_modules", "next", "headers.js")).href, shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const url = resolveFile(path.join(srcRoot, specifier.slice(2)));
      if (url) return { url, shortCircuit: true };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentPath = fileURLToPath(context.parentURL);
      const url = resolveFile(path.resolve(path.dirname(parentPath), specifier));
      if (url) return { url, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
