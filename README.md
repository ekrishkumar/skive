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
├── icon-512.png
├── folio/
├── fonts/
└── vendor/
