# Retrieval evaluation

The original 28 Spanish questions in [recall-es/v1](tests/queries.es.v1.json) are a development regression set. The [v2 fixture](tests/evidence.v2.json) adds **80 new queries** over 34 synthetic observations. It includes serials, similar objects, negations, changed locations, explicit corrections, time cutoffs, difficult paraphrases, missing evidence and mixed Spanish, English and Portuguese.

## Reproduce

Use a complete checkout with the baseline commits. Node 24+ runs the text-only evaluation on any supported platform.

```sh
node tests/benchmark.cjs
node tests/evaluate.cjs --development
node tests/evaluate.cjs --details
```

On macOS with Swift and installed Natural Language sentence models, also run the following command. No model files are requested or downloaded. Languages without complete vectors are excluded. If no model is available this optional command reports failure.

```sh
node tests/evaluate.cjs --apple --details
```

The Swift helper reads the same synthetic texts for every provider in one batch. The runner compares the previous engine at `1002668` with the current source, using the same records, queries and model outputs on both sides. The v2 cases and split were committed at `864667f` before scoring. The retrieval changes were committed at `0feed24` before evaluating the reserved questions. Both splits share the record corpus. The labels were written by the developer, with no independent human review. Reusing these results to tune the next revision requires a new held-out set.

## Measured on 1 January 2027

Apple Silicon Mac, macOS 27, Node 26.13.0 and Swift 6.4.2. Each split has 29 answerable questions and 11 without evidence. Recall@5 averages the fraction of labelled records present in the first five. MRR averages the reciprocal rank of the first relevant record. Both use the answerable questions only. A false positive is any returned record on a question with no evidence. A contradictory note can itself be relevant evidence.

| Text retrieval | Recall@5 | MRR | False positives | Ranking p50 / p95, ms |
| --- | ---: | ---: | ---: | ---: |
| Development, previous | 0.5517 | 0.5517 | 5/11 | 0.0456 / 0.0703 |
| Development, revised | 0.9138 | 0.9310 | 0/11 | 0.0581 / 0.1394 |
| Reserved, previous | 0.6207 | 0.6034 | 4/11 | 0.0460 / 0.0840 |
| Reserved, revised | 0.7931 | 0.7759 | 2/11 | 0.0501 / 0.1004 |

The earlier engine accepted an adapter with the wrong colour or serial when the other terms matched. The revised engine requires the specified colour, size and numeric identifiers. It also recognises common English and Portuguese question words, translated concepts and travel follow-ups. The app skips model inference when there are no indexed entries to compare.

### Installed sentence models

Each row adds real Apple sentence vectors from a single language model to the revised engine. A model always encodes both records and questions. All rows use the same **reserved** questions. All three kept Recall@5 at **0.7931** and false positives at **2/11**.

| Apple model | Dimensions | MRR | Warm inference p50 / p95, ms | Estimated combined p50 / p95, ms | Additional V8 bytes | Additional JSON bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Spanish rev. 1 | 640 | 0.7759 | 1.6765 / 2.9746 | 1.9490 / 3.2094 | 199,206 | 488,146 |
| English rev. 1 | 512 | 0.7586 | 1.7657 / 3.1795 | 1.8802 / 3.2759 | 160,038 | 352,631 |
| Portuguese rev. 1 | 640 | 0.7931 | 2.4747 / 4.8523 | 2.6058 / 4.9532 | 199,206 | 490,376 |

The 34 record vectors took 107.9, 116.5 and 138.0 ms respectively to compute, excluding model initialization. Storage overhead measures the difference between serializing all 34 unindexed records and the same records plus model metadata and vectors. V8 binary serialization and UTF-8 JSON are estimates of payload size. Browser IndexedDB allocation, media storage and filesystem overhead were not measured. Exported backups strip vectors.

Ranking uses ten passes after five warm-ups. Swift measures five warm query passes with a monotonic clock. For the estimated combination, the evaluator adds each inference duration to the corresponding warm ranking duration before taking percentiles. These figures exclude process startup, the native bridge, storage reads and UI. They vary by machine, installed model revision and load. The Mac measurements establish no iPhone or glasses performance.

### What still fails

| Reserved category | Questions | Revised text Recall@5 | Revised text MRR |
| --- | ---: | ---: | ---: |
| Ambiguous objects | 6 | 1.0000 | 1.0000 |
| Contradictions | 3 | 1.0000 | 1.0000 |
| Dates | 4 | 1.0000 | 1.0000 |
| Difficult paraphrases | 7 | 0.4286 | 0.3571 |
| Multilingual | 9 | 0.7778 | 0.7778 |

Two unanswered queries still produced misleading candidates. A search for spare prescription glasses found ordinary glasses. A rental motorcycle query found a rental car. The paraphrase about protection from rain missed the raincoat. Open the dated note to check the claim. Dates in the benchmark are explicit UTC cutoffs. UI tests separately check interpretation of the departure date and the selected object.

Text retrieval remains the browser default. The best sentence-model MRR gain on this small set amounts to a change in ordering on one question. It does not justify increasing storage and inference costs for everyone. Keep the optional local model path, evaluate new paraphrases independently and measure real WebKit quota usage in a disposable profile.

## Storage verification

`tests/book.cjs` uses simulated IndexedDB to interrupt indexing twice across restarts, replace an incompatible provider and dimension, verify one index per version, delete a middle version, clear storage, restore a portable backup into another profile and abort an import on the last write. `tests/flow.cjs` exercises the generated HTML, including a direct demo that rejects any access to a notebook or model. The real browser checks remain a separate gate.
