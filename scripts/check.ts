import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Run independent commands at the same time. Prints the full output of each failure and returns whether all passed. */
export async function runTogether(commands: string[], log: (line: string) => void = console.log) {
  const results = await Promise.all(commands.map(command => new Promise<boolean>(resolve => {
    const started = performance.now();
    const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', chunk => { output += chunk; });
    child.on('close', code => {
      const passed = code === 0;
      if (!passed) log(output);
      log(`${passed ? 'pass' : 'FAIL'}  ${command}  ${((performance.now() - started) / 1000).toFixed(1)}s`);
      resolve(passed);
    });
  })));
  return results.every(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!await runTogether(['npm test', 'npm run typecheck', 'npm run build'])) process.exitCode = 1;
}
