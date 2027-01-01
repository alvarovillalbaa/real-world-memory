# Real World Memory

[Guía en español](README.es.md) · [Local model setup in Spanish](SEMANTIC.md) · [Evaluation](EVALUATION.md) · [Contributing](CONTRIBUTING.md)

Where did I leave the adapter? And where was it before the trip? Real World Memory opens the original dated observation behind each answer. You can compare versions, inspect photos and listen to your own recordings. Your notebook stays in the current browser profile.

## Try it in one command

From the repository root, use Python 3.11 or later. No package install, account, API key, model or glasses are required.

```sh
python3 -B serve.py
```

Open the [interactive synthetic demo](http://127.0.0.1:8765/#demo). The interface is in Spanish. The demo skips both the user's database and embedding providers.

1. Open the **adaptador USB blanco** result. The January 22 note places it in a backpack in Colombo. Close the detail with **Cerrar**.
2. Enter **Where was it before the trip?** and press **Buscar**. The departure date is January 22. The January 19 note puts the same adapter in a workshop box next to the robot.
3. Press **Restablecer** and try **adaptador negro**. That is a different object.

![Generated evidence trace comparing the white USB adapter in the backpack on January 22 and in a box on January 19](examples/adapter.svg)

The diagram comes from the same [fictional records](public/examples.js) and ranking code as the app. Reproduce the two observations with `node examples/adapter.cjs`. Run `node examples/adapter.cjs --svg` to print the diagram.

Open [the local notebook](http://127.0.0.1:8765/) when you want to save records. Stop the server with Ctrl+C. Keep the same host, port and browser profile between sessions. If the port is occupied, stop the other process you own or explicitly choose another port with `--port`. A different origin starts a separate notebook.

## Five ways to use it

| Task | What to do | What to check |
| --- | --- | --- |
| Tell two objects apart | Add colour, size and an identifier such as B-18 in **Pistas**. Search for **USB B-18**. | The identifier must match. Read the original description before acting. |
| Trace an object through a move | Choose **Actualizar** on its existing card. Set **Hasta** to a date before the move. | The earlier version reappears. **Ver anteriores** reveals the full history. |
| Resume an interrupted observation | Add a photo with **Adjuntar foto** or a voice clip with **Grabar audio**. Wait for **Borrador guardado**, then reopen the page. | **Retomar** reopens the draft. Only **Guardar en este dispositivo** adds it to search. |
| Check a contradiction | Open a note containing “no está en la puerta” and compare **Ver versión anterior**. | A warning points out the negation. The last record cannot confirm a current location. |
| Move to another profile | Use **Privacidad y datos → Exportar cuaderno**. In the new profile choose **Restaurar copia**, review and confirm. | Check dates and attachments. A second identical import adds zero records. Backups exclude drafts and vectors. |

## Storage and privacy

IndexedDB holds notes, reduced JPEG images, audio, draft revisions and optional vectors. Browser or WebKit eviction, private browsing and deleting an app can destroy the only copy. Back up before switching profiles. Keep external files private. The app supplies no encryption or cloud sync. Clearing a notebook leaves downloaded files and other origins untouched.

- **Exportar** on a single card creates `memory/v1`. A notebook backup uses `memory/backup-v1`. Backups support up to 64 MiB and 10,000 versions. A restore rejects conflicting IDs or the same capture from the same source under different record IDs. The whole import commits atomically. Exporting a record does not grant training consent.
- If another tab changes the evidence while you are reviewing it, reload before exporting or deleting. Save any edits first. Rebuilding the optional vector index does not invalidate your view.
- A draft survives only after its write completes. Hidden pages interrupt microphone capture. Photos and audio require review. The app performs no face recognition, transcription or continuous recording.
- Text search uses Spanish, English and Portuguese vocabulary with limited coverage. The optional local embedding path sends only the query or the note text, place and tags to the selected local provider. The default browser server runs without a model.

## Architecture

```mermaid
flowchart LR
  Input["Text, photo or audio"] --> Draft["Local draft"]
  Kit["Optional Wearables Kit v1"] -->|matched request| Draft
  Draft -->|review and save| Store[("IndexedDB per origin")]
  Store --> Search["Dates, terms and concepts"]
  Store -->|optional text only| Model["Local Ollama or Apple"]
  Model -->|compatible vectors| Search
  Search --> Evidence["Original note and history"]
  Store -->|explicit export| File["Private JSON"]
  File -->|review and import| Store
```

The Python server binds to loopback and serves an allowlist of shell assets. The service worker caches the shell. Let the first online load complete before testing offline. The optional Ollama route uses a fixed local endpoint. The standalone build and native container have no Python model endpoint.

```sh
python3 -B build.py
```

Open `dist/memory.html` in a modern browser or package the same bytes in a compatible Wearables Kit container. File-origin storage and microphone permissions vary. The app needs IndexedDB, Web Crypto and a browser capable of decoding your photo format. Camera and audio support depend on hardware, permissions and the host application.

## Evidence and limits

On 40 reserved synthetic questions, text retrieval improved Recall@5 from 0.6207 to 0.7931. Two of 11 questions without evidence still returned a result. The installed Apple sentence models added latency without increasing recall. [Read the methods, per-model results and failures](EVALUATION.md). These measurements concern a local Mac and synthetic data.

For test commands and CI see [CONTRIBUTING.md](CONTRIBUTING.md). For privacy reports see [SECURITY.md](SECURITY.md).

## Roadmap

- **P0.** Test quota exhaustion, delayed permissions, deletion, cold restart and restoration with actual WebKit profiles. Verify a separate iPhone container before field use.
- **P1.** Measure hard paraphrases and object substitutions on a new independently labelled set. Track false positives and storage costs before changing the optional ranking policy.
- **P2.** Explore portable, incremental backups for larger collections. Require a clean-profile restore test before relying on them.

## Distribution review

The [AGPL-3.0-only text](LICENSE) is a proposal awaiting ownership and distribution review. No public release is represented here. The copied bridge retains its [MIT notice](LICENSE.wearables-kit). See [attribution and review boundaries](NOTICE.md).
