# Testing

Run `npm test` for deterministic unit tests. These use mocked providers and Chrome APIs; they do not establish that a real model or browser works.

After `npm run build`, run `node scripts/smoke-extension.mjs <browser-binary>` to test the extension in Chrome against a controlled page and a local mock provider. Add `--upgrade` to test upgrading from the pre-WXT extension in Git history. The upgrade check requires commit `3fa84d9` and its parent to be available locally. Both checks require a browser supporting Chrome's extension debugging protocol and loopback access.

Live provider checks are optional and make real network requests that may incur charges. Supply an API key through `GEMINI_API` or `OPENROUTER_API_KEY` and explicitly choose the provider and model:

```sh
node --env-file=.env scripts/verify-live-agent.mjs gemini <model-id>
node --env-file=.env scripts/verify-live-agent.mjs openrouter <model-id>
```

The JSON report separates ordinary chat, a required single tool call, two sequential tool calls, and an agent task using simulated browser operations. A failed check exits nonzero. These checks do not exercise a real browser, image understanding, or streaming; test those separately. Provider capabilities and results apply only to the exact model and endpoint tested.
