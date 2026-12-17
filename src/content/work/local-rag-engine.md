---
title: Local-First Technical Datasheet RAG Engine
publishDate: 2026-12-16 00:00:00
img: /assets/cover-local-rag-engine.svg
img_alt: Hybrid retrieval and confidence-gated RAG architecture for technical datasheets
description: Air-gapped hybrid retrieval (ChromaDB + BM25 + RRF), BGE cross-encoder confidence gating, and grammar-constrained Ollama citation generation benchmarked against the 150-page Bosch BMI270 datasheet (666 indexed chunks).
role: "Applied AI / ML Systems & Backend Engineer"
status: "Open-Source Harness (103 Passing Tests)"
coreFocus: "Air-Gapped Hybrid Retrieval, Confidence-Gated Abstention, Quantitative Eval Harness"
projectType: "flagship"
visibility: "public"
featured: true
featuredOrder: 5
tags:
  - Python 3.12
  - FastAPI
  - ChromaDB / BM25
  - BGE-Reranker
  - Ollama
  - Open Source
---

**Source Code:** [View Public local-rag-engine Repo on GitHub](https://github.com/Gautam-Builds/local-rag-engine)

---

## 1. Problem Statement & Engineering Constraints

Standard "chat with your PDF" pipelines break down on dense engineering datasheets across three failure modes:

- **Lexical Precision Loss:** Dense embedding models blur exact hardware identifiers (`CHIP_ID`, `PWR_CTRL`, `0x68`), causing conceptual neighbors to outrank exact register definitions.
- **Table Fragmentation:** Fixed-character text splitters slice multi-page register maps and electrical-characteristics tables in half, severing column headers from values.
- **Unconstrained Hallucination:** When asked about unsupported features (for example, asking for a Bosch BMI270 BLE TX power or UART baud rate), an un-gated LLM happily invents plausible-sounding specifications.

The system was engineered around hard operational constraints: **100% local, zero cloud data leakage**, a modular monolith architecture with swappable parsers behind a shared `DocumentParser` ABC, strict Pydantic v2 (`pydantic-settings`) contracts, and quantitative regression testing before claiming retrieval improvements.

## 2. System Architecture

The pipeline separates offline table-atomic ingestion from an online FastAPI `/query` path featuring parallel hybrid retrieval, Reciprocal Rank Fusion (`RRF`), cross-encoder confidence gating, and grammar-constrained local generation.

```mermaid
flowchart TD
    subgraph Offline_Ingestion ["Offline Ingestion Pipeline"]
        PDF["PDF Datasheets<br/>(BMI270, 150 Pages)"]
        ABC["DocumentParser ABC<br/>(PyMuPDFParser | DoclingParser)"]
        CHUNK["MarkdownChunker<br/>(Table-Atomic: 800 / 120, 2500 Max Table)"]
        CHROMA[("ChromaDB<br/>(nomic-embed-text)")]
        BM25[("BM25Okapi JSON<br/>(Tech Regex Tokenizer)")]
        PDF --> ABC --> CHUNK
        CHUNK --> CHROMA
        CHUNK --> BM25
    end

    subgraph Online_Query ["Online Query Pipeline (FastAPI /query)"]
        Q["User Query"]
        DENSE["Dense Retrieval<br/>(top_k = 20)"]
        SPARSE["Sparse BM25<br/>(top_k = 20)"]
        RRF["RRF Fusion<br/>(k=60, w=1.0/1.0, top-20)"]
        BGE["BGE-Reranker-Base<br/>(nn.Identity + Single Sigmoid)"]
        GATE{"Confidence Gate<br/>(τ >= 0.50?)"}
        REFUSE["Short-Circuit Refusal<br/>(0 LLM Calls, 0 Citations)"]
        LLM["Ollama qwen3:4b<br/>(temp=0, JSON Schema)"]
        OUT["Grounded Answer<br/>(filename + page citations, or abstention)"]

        Q --> DENSE
        Q --> SPARSE
        CHROMA -.-> DENSE
        BM25 -.-> SPARSE
        DENSE --> RRF
        SPARSE --> RRF
        RRF --> BGE --> GATE
        GATE -- "Below 0.50" --> REFUSE
        GATE -- "At / Above 0.50" --> LLM --> OUT
    end
```

- **Ingestion Details:** `MarkdownChunker` keeps Markdown tables intact up to `2500` characters (`800` char target / `120` overlap for prose). The `BM25Okapi` index uses a regex technical tokenizer that preserves hyphens, underscores, and hex literals (`0x68`, `PWR_CTRL`).
- **Online Query Path:** Dense (`top_k=20`) and sparse (`top_k=20`) candidates merge via `RRF` (`k=60`, `w=1.0/1.0`, top-20) before scoring with `BAAI/bge-reranker-base`. Queries scoring below `τ=0.50` short-circuit immediately with `0` LLM calls and `0` citations; queries at or above `0.50` proceed to `Ollama` (`qwen3:4b`, `temperature=0`, JSON-schema structured output) producing `[filename, p. N]` citations or an explicit LLM abstention.

## 3. Parser Benchmark: `PyMuPDF4LLM` vs. `Docling`

Benchmarked on **BMI270 pp. 75–85** (11 register/table-heavy pages) with OCR disabled on both parsers, 1 warm-up run followed by 3 measured runs (median timings reported):

| Parser | Median Time | Pages/sec | Characters Extracted | Chunks | Table Chunks |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `PyMuPDF4LLM` | `4,781.11 ms` | `2.30` | `15,729` | `88` | `33` |
| `Docling` | `6,023.64 ms` | `1.83` | `29,577` | `68` | `35` |

- **Takeaway:** `PyMuPDF4LLM` is `1.26x` faster by median parse time, while `Docling` extracted `1.88x` more characters into fewer, denser chunks (`68` vs `88`). Notably, even Docling logged a table-grid warning on that range (`24 of 60` PDF cells unmatched on a `4x8` grid and dropped)—confirming why datasheet ingestion pipelines require parser inspection and swappable abstractions rather than blind trust.

## 4. Retrieval & Reranking Ablation (26-Case Golden Dataset)

**Corpus:** `bmi270.pdf` (`150` pages, `666` indexed chunks).  
**Golden Dataset:** `18` answerable queries (`8` `exact_identifier`, `4` `table_lookup`, `6` `conceptual`) + `8` unanswerable queries (`2` out-of-domain, `6` in-domain traps verified absent across all 150 pages via regex: CAN-FD, BLE, Flash/EEPROM, integrated barometer, USB DFU, UART).

### 4.1 Overall Pipeline Ablation

*Single-session ablation (`TASK-RAG-HARDEN-01` latency baseline; dev workstation with single-query warm-up before timing; `τ = 0.35` baseline vs. `τ = 0.50` default and `τ = 0.72` strict sweep measured in `TASK-RAG-CLOSE-01`):*

| Pipeline Mode | Recall@5 | MRR | Refusal Acc. | FP (Traps Accepted) | FN (Valid Rejected) | Median / Mean Latency (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Dense Only (`ChromaDB`) | `0.667` | `0.597` | `0.692` | `8/8` | `0/18` | `54.64 / 73.74` |
| Hybrid (`ChromaDB + BM25 + RRF`) | `0.889` | `0.690` | `0.692` | `8/8` | `0/18` | `48.14 / 49.29` |
| Hybrid + BGE-Reranker (`τ = 0.35`) | `0.833` | `0.634` | `0.846` | `4/8` | `0/18` | `741.04 / 718.81` |
| Hybrid + BGE-Reranker (`τ = 0.50`, default) | `0.833` | `0.634` | `0.923` | `2/8` | `0/18` | *(separate session: `323.16 / 328.18`)* |
| Hybrid + BGE-Reranker (`τ = 0.72`, strict) | `0.833` pre-gate (`0.778` post-gate) | `0.634` | `0.962` | `0/8` | `1/18` | *(separate session: `323.33 / 327.29`)* |

### 4.2 Per-Category Answerable Breakdown (Recall@5 / MRR)

| Category | Cases | Dense Only | Hybrid (RRF) | Hybrid + Reranker |
| :--- | ---: | :---: | :---: | :---: |
| `exact_identifier` | `8` | `0.625 / 0.625` | `0.875 / 0.698` | `0.750 / 0.667` |
| `table_lookup` | `4` | `0.250 / 0.250` | `0.750 / 0.500` | `0.750 / 0.396` |
| `conceptual` | `6` | `1.000 / 0.792` | `1.000 / 0.806` | `1.000 / 0.750` |

- **Headline Result:** Hybrid retrieval lifted overall Recall@5 by **`+22.2 pp`** (`0.667` → `0.889`) and tripled `table_lookup` Recall@5 (`0.250` → `0.750`) with essentially no latency penalty over Dense-only (`48.14 ms` vs. `54.64 ms` median).

## 5. Post-Mortem: The Double-Sigmoid Failure & Silent Gate Bypass

- **Symptom:** On the initial 11-case benchmark, refusal accuracy stayed flat at `0.818` (`9/11`) across all three pipeline modes—even with the BGE-Reranker confidence gate active.
- **Root Cause:** `CrossEncoder("BAAI/bge-reranker-base")` in `sentence-transformers>=6.3.0` defaults `activation_fn` to `torch.nn.Sigmoid()` for single-logit (`num_labels=1`) models, meaning `predict()` already returned probabilities in `[0, 1]`. Applying `_sigmoid()` a second time compressed every score into `[0.50, 0.731]`, forcing every query above the `0.35` threshold and silently disabling the gate.
- **The Fix:** Explicitly initialized `CrossEncoder` with `activation_fn=nn.Identity()` so raw logits pass through sigmoid once, guarded against pre-activated `nn.Sigmoid` models when injected in tests, and locked the invariant with regression tests in `test_reranker.py`. (A cold-start query warm-up was also added to the harness so Dense-only no longer absorbed initial model-load latency.)

## 6. Calibration Finding: Why In-Domain Traps Changed the Picture

- **Illusion vs. Reality:** When tested only against out-of-domain traps (`oil viscosity`: `0.0170`, `capital of Japan`: `0.0021`), the separation margin looked wide (`+0.8976` on the initial 11-case set).
- **The Overlap:** Adding 6 plausible in-domain traps exposed a **`-0.1547` overlap** (`max trap_in_domain = 0.6989` vs. `min answerable = 0.5442`, `BMI270-013`). Specifically, `TRAP-006` (integrated barometer, `0.6804`—likely overlapping datasheet mentions of external auxiliary pressure sensors via I²C) and `TRAP-008` (UART baud rate/parity, `0.6989`) scored higher than a real current-consumption table lookup.
- **Design Decision:** Cross-encoders measure *topical proximity*, not *strict entailment*, and general-purpose rerankers can slightly demote dense register tables (`Recall@5` `0.889` → `0.833`). Defaulting the gate to **`τ = 0.50`** blocks off-topic and weaker in-domain traps (`CAN-FD` `0.4085`, `BLE` `0.3732`, `Flash` `0.1317`, `USB DFU` `0.0847`) with **`0/18` false rejections**, delegating the two hardest lexical near-misses to the grounded `temperature=0` LLM abstention layer.

## 7. Honest Limitations & Planned Next Steps

- **Single-Datasheet Corpus:** Evaluation currently covers `bmi270.pdf` (`n = 26` eval cases); the next validation step is multi-datasheet cross-document evaluation (e.g., ESP32-S3 + STM32).
- **RRF Top-20 Truncation:** `BMI270-006` (p. 128 I²C lines) ranked `#16` in Dense retrieval but was displaced outside Hybrid's top-20 candidate pool prior to reranking—tunable via a larger `hybrid_top_k` or weighted RRF.
- **End-to-End Generation Eval:** Measuring end-to-end LLM citation faithfulness and abstention accuracy on `TRAP-006` and `TRAP-008` is the next benchmark layer beyond retrieval metrics.

## 8. Engineering Hygiene & Stack

- **Verification:** `pytest` (`103` passing tests covering parsers, chunking, hybrid fusion, double-sigmoid regression, and API contracts) and `ruff` (`0` lint errors).
- **Stack:** Python 3.12, `uv`, FastAPI, Pydantic v2 (`pydantic-settings`), PyMuPDF4LLM, Docling, ChromaDB, `nomic-embed-text`, `rank-bm25`, `BAAI/bge-reranker-base`, Ollama (`qwen3:4b`).
