# Contributing to Real World Memory

Use fictional observations and a fresh browser profile. Never attach a real notebook, recorded voice, private image or embedding vector to a review. Preserve the Spanish UI and user manual. Update the English entry point when startup, portability or compatibility changes.

## Reproduce the checks

Use a full Git checkout with the preview history, Python 3.11+ and Node 24+. Run from the repository root. Current checks use the Python standard library and built-in Node test runner unless noted.

```sh
python3 -B build.py
node examples/adapter.cjs --svg | diff -u examples/adapter.svg -
node tests/rank.cjs
node tests/benchmark.cjs
node tests/evaluate.cjs
python3 -B -m unittest discover -s tests -p test_semantic.py
```

The last command needs a temporary loopback port. In restricted environments, `python3 -B tests/http_memory.py` runs the same HTTP handlers and parser with a simulated byte transport. Record the distinction. The benchmark loads the original search code from Git, so a shallow checkout can lack the required revisions.

Install test-only dependencies in an isolated folder. This step requires npm access and pins the direct dependencies. Transitive versions may vary. The standalone HTML uses neither package.

```sh
npm install --prefix .test-deps --ignore-scripts --no-save --no-audit --no-fund --no-package-lock fake-indexeddb@6.2.5 jsdom@20.0.2
NODE_PATH="$PWD/.test-deps/node_modules" node --test tests/rank.cjs tests/book.cjs tests/flow.cjs
```

For browser checks prepare a disposable Python environment. Install browser binaries only when they are needed. You can set `CHROMIUM` to an existing executable. The last test also requires WebKit.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install playwright==1.55.0
.venv/bin/python -m playwright install chromium webkit
.venv/bin/python -B tests/browser.py dist/memory.html
.venv/bin/python -B tests/semantic_web.py
.venv/bin/python -B tests/recovery.py
```

Use `--out dist/recovery` on the final command to retain synthetic screenshots in a new directory. Inspect 320, 390 and 1,280 pixel widths, keyboard focus, touch targets, empty states and long captions. Browser tests simulate capture and local providers. Physical hardware and actual Apple models require separate checks.

## Before requesting review

1. Reproduce the defect with a small synthetic example and add a regression test. Keep every accepted backup format readable or document a migration.
2. For IndexedDB changes test two tabs, failure mid-transaction, version deletion and restoration after closing the profile. For ranking changes keep development and evaluation sets separate and report unanswered queries.
3. Keep the bridge byte-identical to the reviewed Wearables Kit revision. Include its MIT notice when shipping copies. Update the service worker cache version if shell assets change.
4. Run the [CI commands](.github/workflows/check.yml), inspect `git diff --check` and review all staged files. Exclude generated HTML, real exports, user paths, caches and credentials. Describe what you ran, what you simulated and any remaining blockers.
5. The license and public distribution decision are pending. Keep reviews private until the project owner confirms both.
