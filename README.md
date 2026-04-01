# Zotero to NotebookLM

A free, open-source Chrome extension that sends items from your Zotero library directly to Google NotebookLM as sources — no backend required, everything runs client-side.

---

## What it does

| Situation | What the extension sends |
|-----------|--------------------------|
| Item has a PDF attached in Zotero | Downloads the PDF and uploads it to NotebookLM |
| Item has no PDF but is Open Access | Fetches the OA PDF (via Unpaywall) or the OA landing page URL |
| Item is paywalled, has a PMID | Adds the PubMed abstract page as a URL source |
| Item has only a DOI | Adds the DOI landing page (`doi.org/…`) |
| Item has none of the above | Adds the item's URL if present |

Supports both individual items and entire collections (respects NotebookLM's 50-source limit).

---

## Quick start

### 1. Install dependencies and build

```bash
npm install
npm run build
```

### 2. Load the extension in Chrome

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `dist/` folder inside this project

### 3. Configure the extension

Open the extension options (click the extension icon → *Options*, or go to `chrome://extensions/` → Details → Extension options):

| Setting | Where to get it |
|---------|-----------------|
| **Zotero API Key** | [zotero.org/settings/keys](https://www.zotero.org/settings/keys) — create a key with read-only access |
| **Zotero User ID** | Shown on the same API settings page |
| **Unpaywall email** | Any valid email (used only for Unpaywall rate-limiting, never shared) |

### 4. Use it

1. Log in to [zotero.org](https://www.zotero.org) and [notebooklm.google.com](https://notebooklm.google.com) in the same Chrome profile
2. Navigate to any Zotero item or collection page
3. Click the **"Send to NotebookLM"** button that appears on the page
4. Choose a destination notebook (or create a new one)
5. Done — the source appears in your NotebookLM notebook

---

## Architecture

```
dist/                        ← built extension (load this in Chrome)
src/
  background/
    service-worker.ts        ← coordinates everything; handles fetches
  content/
    zotero.ts                ← injects buttons on zotero.org
    notebooklm.ts            ← receives messages, runs DOM automation on notebooklm.google.com
  popup/                     ← extension popup UI
  options/                   ← settings page
  services/
    zotero/
      ZoteroApiClient.ts     ← Zotero Web API v3 wrapper
      ZoteroMetadataExtractor.ts
      ZoteroAttachmentResolver.ts
      ZoteroPageDetector.ts  ← parses zotero.org URLs to identify page type
    notebooklm/
      NotebookProvider.ts    ← abstract interface (swap for official API when available)
      NotebookLMWebAdapter.ts ← DOM automation logic  ⚠️ FRAGILE
      NotebookLMSelectors.ts ← ALL CSS selectors in one place  ⚠️ MAINTENANCE POINT
    oa/
      OpenAccessResolver.ts  ← Unpaywall API integration
    pipeline/
      SourceResolutionPipeline.ts ← priority logic (PDF → OA → PubMed → DOI → URL)
    naming/
      FileNamingService.ts   ← generates clean, safe filenames
    batch/
      BatchImportService.ts  ← sequential processing with progress reporting
  utils/
    Logger.ts
    storage.ts               ← chrome.storage wrapper
    timeout.ts               ← withTimeout, sleep, waitUntil helpers
  types/
    index.ts                 ← all shared TypeScript types
```

### Message flow

```
zotero.org (content script)
  → background service worker
      → Zotero API (fetch metadata + attachments)
      → Unpaywall API (if OA resolution needed)
      → fetch PDF blob (if applicable)
      → notebooklm.google.com (content script)
            → DOM automation (add source)
  ← result sent back to content script / popup
```

---

## Development

```bash
npm run dev      # webpack in watch mode — reloads dist/ on save
npm test         # run all tests
npm run lint     # ESLint
npm run format   # Prettier
```

After making changes with `dev` mode, click the **↻** reload button on `chrome://extensions/`.

---

## ⚠️ Fragile layer: NotebookLM automation

NotebookLM has no public API. The extension automates its web UI via DOM selectors. **This is the most brittle part of the project.**

### Where the fragility lives

| File | What breaks if Google changes the UI |
|------|---------------------------------------|
| `src/services/notebooklm/NotebookLMSelectors.ts` | All CSS selectors for buttons, dialogs, inputs |
| `src/services/notebooklm/NotebookLMWebAdapter.ts` | Interaction logic (click, fill, wait) |

### How to fix when it breaks

1. Open `https://notebooklm.google.com` in Chrome DevTools
2. Inspect the element that should be targeted (e.g., the "Add source" button)
3. Update the corresponding selector array in `NotebookLMSelectors.ts`
4. Each selector array uses priority order — first match wins

### Design choices that reduce fragility

- All selectors are in **one file** (`NotebookLMSelectors.ts`), not scattered
- `queryFirst()` tries multiple selectors in order (resilient to partial changes)
- The `NotebookProvider` interface means you can swap out the adapter without touching anything else

---

## Limitations (MVP)

- NotebookLM automation requires the user to be **already logged in** on `notebooklm.google.com`
- Zotero PDF download requires a **valid Zotero API key** with file access
- Batch collection import processes items **sequentially** (no parallelism, to avoid rate limits)
- If a collection has >50 items, only the first `batchLimit` (configurable, default 50) are sent
- NotebookLM UI changes may break automation until `NotebookLMSelectors.ts` is updated

---

## Privacy

- All processing is **local to your browser** — no data is sent to any third-party server other than:
  - Zotero API (`api.zotero.org`) — authenticated with your own API key
  - Unpaywall API (`api.unpaywall.org`) — only your email and the article DOI are sent
  - NotebookLM (`notebooklm.google.com`) — uses your existing Google session

---

## Roadmap (future versions)

- [ ] Attach attachments per-item during batch (currently batch skips Zotero PDFs)
- [ ] Support for multiple batches when collection > 50 items (create multiple notebooks)
- [ ] Firefox support (WebExtension API compatibility)
- [ ] Replace DOM automation with official NotebookLM API when/if released
- [ ] Zotero local API support (for users running Zotero Desktop)
- [ ] OpenAlex / Semantic Scholar as additional OA resolvers
- [ ] Drag-and-drop notebook selection
- [ ] Per-item status UI in the Zotero collection view

---

## Contributing

Pull requests welcome. Please run `npm test` and `npm run lint` before submitting.

---

## License

MIT — see [LICENSE](./LICENSE)
