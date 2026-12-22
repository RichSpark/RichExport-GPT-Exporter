# Brand assets — what the MIT License does not cover

The root `LICENSE` is the MIT License and it covers the **software** in this
repository. It does not cover the RichExport or RichOS brand.

**The RichExport name, the RichOS name, the RichExport mark and the RichExport
app icon (with the RichOS R) are not licensed under the MIT License. All rights
in them are reserved unless separately authorized in writing by the copyright
holder.**

This is the same position RichOS takes for its own brand
(<https://github.com/RichSpark/RichOS>, `docs/legal/BRAND-ASSETS.md`). You may
take the software; you may not take the identity and present your build as
RichExport or as part of the RichOS suite.

Without this document a visitor reads a root MIT License and reasonably
concludes the grant covers the icons too, because a license file at the root of
a repository says nothing about scope on its own.

## What is excluded, exactly

Every path below is excluded from the MIT grant **as brand material**. This list
is complete for the brand: if a file is not named here, it is not withheld on
brand grounds. It does not follow that everything else is MIT: this repository
also carries work by other authors under their own licenses, listed in
[`LICENSING.md`](LICENSING.md). **Three categories, not two**: the software
under the MIT License, the brand material listed here and third-party work
under its own terms.

### Image and vector files

| Path | What it is |
|---|---|
| `richexport/extension/icons/icon.svg` | The RichExport mark (cloud and down arrow) on its tile, vector master of the 16, 32 and 48 px extension icons |
| `richexport/extension/icons/icon16.png` | The extension icon, 16 px: the RichExport mark (cloud and down arrow) on its tile |
| `richexport/extension/icons/icon32.png` | The extension icon, 32 px: the RichExport mark (cloud and down arrow) on its tile |
| `richexport/extension/icons/icon48.png` | The extension icon, 48 px: the RichExport mark (cloud and down arrow) on its tile |
| `richexport/extension/icons/icon128.png` | The extension icon, 128 px: the RichExport app icon, with the RichOS R |
| `richexport/extension/icons/icon256.png` | The extension icon, 256 px: the RichExport app icon, with the RichOS R (the same file as `popup/richexport-app-icon@2x.png`) |
| `richexport/extension/popup/richexport-app-icon@2x.png` | The RichExport app icon, with the RichOS R, in the popup's title row |

### Artwork embedded in source files

None. The small drawings inside `richexport/extension/popup/popup.html` (the open-in-a-window arrow
and the row chevrons) are plain interface glyphs, not brand artwork, and stay
under the MIT License with the rest of the file.

### The names

**RichExport** is the name of this extension and **RichOS** is the name of the
suite it belongs to. The MIT License grants no rights in either name, and
neither does this document. Names this extension used internally before it was
renamed (storage keys, file names, the default folder) are kept unchanged so
existing users keep their export history; they carry no brand.

## What you may do with the excluded files

You may:

- **View them** in the repository, on GitHub or in a clone.
- **Build and run the extension unmodified** for yourself, with its own
  branding intact. That is what the artwork is there for.
- **Fork the repository** on GitHub. A fork necessarily copies these files and
  that is fine.
- **Reproduce the icon to refer to the project**, in an article, a review, a
  comparison or a list of tools.

You may not, without separate written permission:

- **Distribute a modified extension carrying the RichExport or RichOS name,
  mark or icons**, including in a browser extension store. Rebrand it: a user
  must be able to tell whether the thing in front of them came from here.
- **Use the names or the mark for your own product, service or organization**,
  or in a way that suggests endorsement by or affiliation with RichExport or
  RichOS.
- **Register either name or a confusingly similar one** as a trademark, domain,
  package name or store listing.
- **Use the artwork for anything unrelated to RichExport.**

If you want to do something this document does not permit, ask. The answer is
often yes.

## For anyone adding artwork

A new file carrying the RichExport or RichOS mark gets a row in the table above
in the same commit.
