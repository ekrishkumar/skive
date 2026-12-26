# Skive —— Analytical Spreadsheet & Visual Report 

A client-side editorial, analysis, and document-composition web application hosted on GitHub Pages.

**Live Demo:** https://ekrishkumar.github.io/skive/

## Overview

Skive bundles data ingestion, analysis, visualization, and publication-style layout modules directly into a static front-end package—including SheetJS (`vendor/xlsx.core.min.js`) for spreadsheet handling, editorial folio styling, and self-hosted web fonts for offline/consistent rendering.

## Core Modules & Capabilities

- **Application & Worker Core:** `index.html`, `app.js`, `engine.js`, and `worker.js`
- **Ingestion, Analysis & Visuals:** `ingest.js`, `analyze.js`, `semantics.js`, `stats.js`, `charts.js`, `insights.js`, `sample.js`
- **Composition & Export:** `compose.js`, `pages.js`, `opening.js`, `brand.js`, `pdf.js`, `pptx.js`, and `vendor/xlsx.core.min.js`
- **Editorial & Domain Layouts:** `folio.js`, `folio.css`, `folio-assets.css`, `book.js`, `plates.js`, `recipes.js`, `everyday.js`
- **Bundled Media & Typography:** `folio/*.webp`, `thumb.jpg`, PWA icons (`icon-180.png`, `icon-192.png`, `icon-512.png`), and local `.woff2` font families under `fonts/` (with `fonts/LICENSES.txt` and `vendor/SHEETJS-LICENSE.txt`)

## Repository Structure

```text
skive/
├── index.html
├── worker.js
├── app.js
├── engine.js
├── ingest.js
├── analyze.js
├── semantics.js
├── stats.js
├── charts.js
├── insights.js
├── compose.js
├── pages.js
├── opening.js
├── brand.js
├── pdf.js
├── pptx.js
├── folio.js
├── folio.css
├── folio-assets.css
├── book.js
├── plates.js
├── recipes.js
├── everyday.js
├── sample.js
├── thumb.jpg
├── icon-180.png
├── icon-192.png


I have published Skive, a client-side editorial, analytical, and document-composition web application deployed on GitHub Pages. Rather than treating publishing, data parsing, and visual formatting as fragmented stages managed across remote servers, Skive consolidates these operations into a self-contained front-end architecture engineered for deterministic execution, typographic fidelity, and inspectable static delivery.

Architectural Thesis
Modern browser workflows frequently incur unnecessary latency and infrastructural coupling when routine ingestion, statistical summarization, and layout assembly are offloaded to transient backend services. Skive is structured around a contrary premise: a bounded, static bundle—comprising 62 entries and approximately 3.84 MB uncompressed—can sustain substantive analytical and editorial work directly within the client runtime. By anchoring execution in local JavaScript modules, Web Worker isolation, and bundled assets, the application reduces round-trip fragility while preserving a clear boundary between raw inputs and composed output.

Functional Scope & Subsystem Inventory
The archive manifest delineates a modular front-end topology rather than a monolithic script:

Execution & Concurrency: index.html, app.js, engine.js, and worker.js establish the application shell, orchestration layer, and off-thread worker boundary so compute-intensive routines do not needlessly contend with interface responsiveness.

Ingestion & Tabular Parsing: ingest.js and sample.js govern data intake and baseline fixtures, complemented by a vendored SheetJS build (vendor/xlsx.core.min.js) for client-side spreadsheet parsing without requiring server-side conversion pipelines.

Analytical & Semantic Layer: analyze.js, semantics.js, stats.js, insights.js, and charts.js provide the structural hooks for quantitative inspection, semantic categorization, summary metrics, and graphical rendering, paired with thumb.jpg for preview representation.

Composition & Serialization: compose.js, pages.js, opening.js, and brand.js organize multi-section layout construction, title/opening treatments, and identity styling, alongside dedicated pdf.js and pptx.js modules oriented toward portable document and presentation outputs.

Editorial & Domain Templates: folio.js, folio.css, folio-assets.css, book.js, plates.js, recipes.js, and everyday.js encode distinct print-inspired and domain-specific presentation grammars.

Typography, Surface Media & Installability: Self-hosted .woff2 fonts under fonts/ (accompanied by fonts/css / fonts.css declarations), tactile folio/*.webp surfaces (flower.webp, printtop.webp, linen.webp), and PWA icon assets (icon-180.png, icon-192.png, icon-512.png) insulate rendering against third-party CDN drift.

Because this overview is derived from the Skive.zip manifest and repository structure rather than exhaustive runtime instrumentation or source-level execution audits, individual module depth should be read as architectural intent and surface capability rather than a guarantee of every edge case.

Governance, Provenance & Licensing Discipline
A credible engineering artifact accounts for its dependencies as explicitly as its interfaces. Skive retains fonts/LICENSES.txt alongside vendor/SHEETJS-LICENSE.txt inside the distribution so typographic and spreadsheet-library obligations remain co-located with the build. Static hosting on GitHub Pages further enforces transparent provenance: visitors can inspect the published surface immediately while maintainers retain auditable versioned artifacts.

Deployment & Attribution
Live deployment: https://ekrishkumar.github.io/skive/

Authorship and credit: Krish Kumar
├── icon-512.png
├── folio/
├── fonts/
└── vendor/
