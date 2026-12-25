import assert from 'node:assert/strict';
import test from 'node:test';
import { runTogether } from '../scripts/check';

test('the combined check passes only when every command passes, and shows why one failed', async () => {
  const lines: string[] = [];
  const log = (line: string) => { lines.push(line); };
  assert.equal(await runTogether(['node -e ""', 'node -e "console.error(\'broken type\'); process.exit(2)"'], log), false);
  assert.match(lines.join('\n'), /broken type/);
  assert.equal(await runTogether(['node -e ""', 'node -e "console.log(\'quiet\')"'], log), true);
  assert.doesNotMatch(lines.join('\n'), /^quiet/m);
});
