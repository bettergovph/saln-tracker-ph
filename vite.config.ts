import { fileURLToPath } from "node:url";
import { reactRouter } from "@react-router/dev/vite";
import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { cloudflare } from "@cloudflare/vite-plugin";
import { runWorkerFirst } from "./cloudflare/worker-first";

// Only the explicit recovery build packages the verified, read-only projection.
const recovery = process.env.SALN_RECOVERY === "1";

// Cloudflare builds a preview for every other branch, and it has no Archive variables, so the Worker would fail on Turso. Bake in the saved public copy for those builds only.
const savedCopy = !recovery && process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== 'main' && !process.env.ARCHIVE_ADAPTER
  ? { 'process.env.ARCHIVE_ENVIRONMENT': '"preview"', 'process.env.ARCHIVE_ADAPTER': '"local"' }
  : {};

// Build variables live in the Cloudflare dashboard, so give main's build the public PostHog project key here. A value set there wins, and no other build gets one.
if (process.env.WORKERS_CI_BRANCH === 'main') {
  process.env.VITE_PUBLIC_POSTHOG_KEY ||= 'phc_Ouo6B349VA4dmxFH60gI6unsD3ZGOGtbntgw7JbionL';
  process.env.VITE_PUBLIC_POSTHOG_HOST ||= 'https://us.i.posthog.com';
}

export default defineConfig({
  define: {
    'import.meta.env.SALN_RECOVERY': JSON.stringify(recovery),
    'process.env.ARCHIVE_RELEASE_REVISION': JSON.stringify(process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || 'local'),
    ...savedCopy,
  },
  resolve: recovery ? {
    alias: { "../archive/archive.server": fileURLToPath(new URL("./cloudflare/recovery.server.ts", import.meta.url)) },
  } : {},
  css: {
    postcss: {
      plugins: [tailwindcss, autoprefixer],
    },
  },
  plugins: [cloudflare({ viteEnvironment: { name: "ssr" }, config: { assets: { run_worker_first: runWorkerFirst() } } }), reactRouter(), tsconfigPaths()],
  optimizeDeps: {
    include: ["posthog-js/react"],
  },
  ssr: {
    noExternal: ['posthog-js', 'posthog-js/react']
  }
});
