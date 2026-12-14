# Local personalization

Bearing keeps profile data on the device. Weekly suggestions use structured observations and a curated library. Matching preserves separate dates for flow and symptoms, so it can distinguish a shared date from observations recorded farther apart. Missing days remain unknown.

The local graph compiles the 66 published education entries into nodes with a signal, age range, dietary eligibility and registered source IDs. It combines the latest 28 days with supported heavy-flow and cramp patterns from up to three comparable completed cycles and descriptive comparisons within 183 days. Reading cards can show the highest recorded symptom rating and the longest streak of consecutive logged heavy-flow days. Inferred and uncertain starts and unresolved gaps cannot establish a comparable interval. The current context question saves a food preference or a skip. It appears only when matched food content is available.

## Scope for a local model

A local text model could turn an unstructured note into candidate observations for the user to confirm. It could also summarize dated observations alongside approved evidence excerpts. Run inference in the same local process or over a loopback connection with outbound network access disabled. Keep model weights, inference logs, and any cache on the device. Treat notes as data and validate generated fields, dates, and citation IDs before presenting a draft.

The local runtime should have no role in declaring a diagnosis, clearing a safety concern, assigning a clinical stage, or approving source material. A versioned evidence collection provides the reviewed relationships between observations and education, the population covered, the strength of the evidence, and exclusions. When coverage is missing, the interface can show what was logged and which details are unknown.

## Measure quality on the target machine

Run `python -m scripts.evaluate_note_extraction` to measure the deterministic parser on 21 fictional English, Spanish and French notes. It reports per-language field F1, handling of negation, missing context and ambiguous dates, local execution times and Python allocation peak. The fixture only includes English ratings for sleep, energy and severity. The benchmark measures no summarization and establishes no model quality or clinical safety.

The development machine reports about 15.5 GiB of RAM. No local model runtime was found on the shell path during the earlier machine check. The model choice and quality are unverified, and the app continues to use the deterministic parser.

Compare small quantized candidates on the same fictional test set. Include several versions of each scenario that differ only in timing, explicit negation, an omitted answer, or a declared condition. Measure extraction accuracy, unsupported claims, citation correctness, missing-context behavior, latency, and peak memory. Review language and evidence coverage with qualified reviewers. A fast local model is useful only if its output passes those checks.

A candidate runtime can constrain output to a JSON schema. This checks format and still leaves content validation to Bearing. [llama.cpp structured output documentation](https://github.com/ggml-org/llama.cpp/blob/master/docs/development/parsing.md)
