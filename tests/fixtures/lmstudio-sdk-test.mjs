import assert from 'node:assert/strict';
import { mock } from 'node:test';

let disposed = false;
mock.module('@lmstudio/sdk', { namedExports: {
  LMStudioClient: class {
    constructor(options) {
      assert.equal(options.baseUrl, 'ws://localhost:1234');
      this.files = { prepareImageBase64: async (name, data) => {
        assert.equal(data, 'YWJj');
        return { name };
      } };
      this.llm = { model: async name => {
        assert.equal(name, 'test-model');
        return { respond: async messages => {
          assert.equal(messages[0].role, 'system');
          assert.equal(messages[0].content, 'instructions');
          assert.equal(messages[1].content, 'describe');
          assert.equal(messages[1].images.length, 1);
          return { content: 'answer' };
        } };
      } };
    }
    async [Symbol.asyncDispose]() { disposed = true; }
  },
} });
globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'answer' } }] }) });
const { sendLmstudioRequest } = await import('../../src/features/chat/api/lmstudioApi.ts');
assert.equal(await sendLmstudioRequest({ lmstudioModelName: 'test-model' }, [
  { role: 'system', content: 'instructions' },
  { role: 'user', content: 'describe', images: ['YWJj'] },
]), 'answer');
assert.equal(disposed, true);
