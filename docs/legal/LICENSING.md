# Licensing

**The software in this repository is licensed under the MIT License.** The
canonical text is the file `LICENSE` at the root of this repository, where
GitHub's license detection reads it. It is never edited to describe scope.

**That file is the license. This file explains its scope.** Where the two could
ever be read as disagreeing, the `LICENSE` text governs: a scope note cannot
enlarge or shrink a grant, only describe where it applies.

## What the MIT License does NOT cover

### The brand

The RichExport and RichOS names, the RichExport mark and the RichExport app icon
are not licensed under the MIT License; all rights in them are reserved. Every
excluded file is listed by path in [`BRAND-ASSETS.md`](BRAND-ASSETS.md).

### Work by other authors

These are redistributed under the licenses they arrived with. Each license
permits redistribution alongside MIT software.

| Path | What it is | Upstream | License | Terms |
|---|---|---|---|---|
| `richexport/extension/lib/jszip.min.js` | JSZip 3.10.1, which includes pako | <https://github.com/Stuk/jszip> | MIT or GPLv3 (dual), used here under MIT; pako under MIT | The header of the file |
| `richexport/extension/popup/fonts/Inter-Variable.woff2` | The Inter typeface | <https://github.com/rsms/inter> | SIL Open Font License 1.1 | `richexport/extension/popup/fonts/LICENSE-Inter.txt` |
| `richexport/extension/popup/fonts/Newsreader-Regular.woff2` | The Newsreader typeface | <https://github.com/productiontype/Newsreader> | SIL Open Font License 1.1 | `richexport/extension/popup/fonts/LICENSE-Newsreader.txt` |

The fonts are the same files the RichOS app ships. `fake-indexeddb` is a test
dependency installed by `npm install`; it is not part of the extension and is
not in this repository.

## Related documents

- `LICENSE`: the license itself.
- `docs/legal/BRAND-ASSETS.md`: the brand exclusion, file by file.
