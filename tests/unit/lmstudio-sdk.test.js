import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('LM Studio SDK sends chat and images and releases the client', () => {
  execFileSync(process.execPath, ['--experimental-test-module-mocks', fileURLToPath(new URL('../fixtures/lmstudio-sdk-test.mjs', import.meta.url))], { stdio: 'pipe' });
});
