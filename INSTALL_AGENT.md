# Installing PrismDeck via AI Agent

Run the idempotent installer with zero interactive prompts:

```bash
node cli/install-plugin.mjs
```

For a read-only dry run:

```bash
node cli/install-plugin.mjs --dry-run
```

Then verify:
1. `npm test` passes cleanly.
2. `dist/PrismDeck.exe` exists and launches the native WebView2 Studio.
3. `http://127.0.0.1:19430/api/health` returns `{"ok": true}`.
