# Dependency security review

Review date: 2 December 2026. This record covers the patched package versions from PR #85, the runtime dependency cleanup in PR #87, and the compatible transitive updates for the staging browser findings. It is a call-path assessment, not a claim that the installed graph has no advisories or that a deployment is accepted.

React Router and its dev/node/serve packages now use the patched 7.18.5 family. Vite stays on major 6 at 6.4.5; PostCSS is 8.5.32. Compatible transitive updates remove the reported critical findings and the applicable Router Framework Mode risks, including [unbounded manifest expansion](https://github.com/remix-run/react-router/security/advisories/GHSA-8x6r-g9mw-2r78). React 18 remains unchanged. No peer checks are bypassed and no dependency override is used.

The initial full npm audit reported 54 affected package entries: 3 low, 18 moderate, 25 high and 8 critical. The November integration reduced that to 19, with zero production entries after moving both Firebase SDKs to development tools. The fresh 2 December audit of the published release then reported 23 entries: 16 moderate, five high and two critical, including one high production entry in `ws`. After the compatible updates below, the fresh full audit reports 19 entries: 15 moderate and four high, with no critical or low entries. The production-only audit reports zero. These are package and dependency-chain counts, not independent exploits.

On 27 December 2026 both Firebase SDKs were removed with the last commands that used them (issue #67). That removed 184 packages and changed no other version. The full audit went from 21 entries (17 moderate, four high) to nine, all moderate. The production-only audit still reports zero. The nine entries refer to the six advisories below.

## Compatible updates on 2 December

| Package | Prior → current version | Reason |
| --- | --- | --- |
| `ws` | 8.21.3 → 8.23.1 | Removes the automatic-pong memory-exhaustion advisory from the production libSQL client dependency. |
| `cross-spawn` | 7.0.6 → 7.1.2 | Removes the Windows batch-file command-injection advisory in the development glob chain. |
| `websocket-driver` | 0.7.5 → 0.8.3 | Removes the malformed-frame/header and memory-exhaustion advisories in the development Firebase Realtime Database chain. Its required `websocket-extensions` updates from 0.1.4 to 0.3.0. |
| `fast-xml-parser` | 5.12.0 → 5.12.1 | Removes the XMLValidator attribute-scanning advisory in development Google Storage tooling. Its compatible dependencies update `fast-xml-builder` 1.3.1 → 1.3.2 and `xml-naming` 0.3.0 → 0.3.1. |

The last two packages left with the Firebase SDKs on 27 December. All updates satisfy the existing parent dependency ranges. No direct dependency, SDK major, peer bypass or override is added. Clean installation and `npm ls --all` resolve the graph. These version changes do not enable a WebSocket service. The installed libSQL client still selects HTTP for the configured `libsql:` URLs. Tests and built-runtime evidence are recorded separately for the candidate; a local patched lock does not update an existing deployment.

The project has no Firebase package or import. Inspect both the installed production graph and the freshly built client/server imports before release; a package classification alone does not establish build isolation.

## Remaining advisories

The disposition is **not applicable to the current operations** for each row. The packages remain affected according to npm. Do not treat these dispositions as permission to introduce the affected operations.

| Advisory and affected operation | Installed path and inspected caller | Disposition and recheck trigger |
| --- | --- | --- |
| [esbuild development server CORS](https://github.com/evanw/esbuild/security/advisories/GHSA-67mh-4wv8-2f99): a website reads the esbuild serving API | Drizzle Kit 0.31.11 uses @esbuild-kit/esm-loader → core-utils → esbuild 0.18.20. Core-utils calls `transform` and `transformSync`, not `serve` or `context().serve`. The exposed project command is `drizzle-kit generate`. Vite uses patched esbuild 0.25.12; tsx uses 0.28.2. | The vulnerable server is not started. Local-only serving would not be a sufficient control. Recheck before adding a serving command, changing the loader or using another Drizzle command. Do not downgrade Drizzle Kit to satisfy npm's suggested fix. |
| [glob cancellation bypass](https://github.com/isaacs/node-glob/security/advisories/GHSA-3g3m-2fjr-6pw4): a canceled attacker-influenced traversal continues in the background | glob 10.5.0 is only under Sucrase 3.35.0, a Tailwind dev dependency. Sucrase's CLI imports glob. Tailwind's config loader imports Sucrase's transform API, whose entry point does not import that CLI. No project command invokes the Sucrase CLI or exposes glob traversal to requests. | The affected traversal is not part of the build or runtime path. Recheck before adding the CLI, globbing, request-controlled patterns, directory trees or cancellation budgets. |
| [minimatch pattern amplification](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249): attacker-controlled preprocessing patterns expand with optimization level 2 or higher | minimatch 9.0.9 is only under that glob/Sucrase CLI path. npm flags 7.x–11.0.0; the maintainer describes a 10.2.6 example. This disposition does not depend on that version-range difference: the CLI path is not invoked and no public pattern reaches it. | Recheck before exposing pattern matching, invoking the CLI, changing optimization options or moving this tooling into runtime. |
| [minimatch literal escaping](https://github.com/isaacs/minimatch/security/advisories/GHSA-c859-jr93-m5j4): `escape()` can produce patterns that match more or less than the supplied literal | The same development-only minimatch 9.0.9 copy remains affected. The project has no `minimatch.escape()` call and no request-controlled glob pattern. The Sucrase CLI path is not invoked. The maintainer's patched 11.0.8 is outside glob 10's `^9.0.4` range. | The affected escaping operation is absent. Recheck before consuming escaped patterns, exposing traversal to untrusted input, or changing the glob/Sucrase chain. Do not force an incompatible minimatch major through an override. |
| [postcss-selector-parser CPU use](https://github.com/advisories/GHSA-67xj-gfww-g738): a very long untrusted CSS selector blocks the process | postcss-selector-parser 6.1.5 is only under Tailwind and its postcss-nested. They parse this repository's own CSS during a build. | No untrusted selector reaches it. Version 6.1.6 fixes it; take it with the next dependency update. |
| [semver range parsing](https://github.com/advisories/GHSA-rfgr-cjwv-66j6): a very long untrusted version range blocks the process | semver 6.3.1 is only under `@babel/core`, used by the React Router build tool. The other copies are patched. | No untrusted range reaches it. Version 6.3.2 fixes it; take it with the next dependency update. |

The nine npm entries are the Drizzle loader chain (four), glob/minimatch/Sucrase (three), `postcss-selector-parser` and `semver`. No package entry is omitted from this disposition.

## Release check

The release maintainer must rerun `npm audit --json`, `npm audit --omit=dev --json` and `npm ls --all` against the exact release lock before promotion. Inspect every new advisory and every changed caller. An applicable defect blocks release; a package's severity alone does not establish its reachable operation. Refresh this record when a trigger above occurs. Do not replace the record with a blanket audit exclusion or an incompatible major override.

Verification for this change includes clean `npm ci`, peer validation, tests, typecheck, build, local migration/import/replay, preserved values and PDF bytes, built HTTP document and private queue checks, and browser hydration checks. Local results and independent review evidence are recorded separately. Live staging isolation, deployment and explicit user acceptance remain required under [develop acceptance](develop-acceptance.md).
