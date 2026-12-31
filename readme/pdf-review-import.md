# PDF Review Import 1.1.1

Open the Affinity layout that was sent for review. Run **PDF Review Import** and select the annotated PDF. The script runs locally. No external PDF reader or separate installation of a JavaScript library is required.

**If Affinity denies file access**, save a local copy on the Desktop or in one of its subfolders and choose it again. Keep the original filename so existing review layers can be recognized. A shortcut to the original location may still be blocked.

1. Choose where the first PDF page belongs. This is useful for partial exports.
2. Choose whether to show comment cards and draw markup. Existing layers with the same PDF filename and page number are skipped unless you explicitly request another copy.
3. Check each annotated page against a document page or named artboard in the mapping dialog. Choose **Skip** for unwanted pages. Each destination can be used once per import. Confirm each batch of up to eight mappings.
4. In Layers, expand **PDF Review**. Each numbered container holds the marker, editable text and any markup. Overflowing cards are kept as hidden text layers. Toggle them to read or edit them.

**Hide or remove PDF Review layers before printing, exporting or sharing.** Visible objects export with the artwork. Hidden layers still contain reviewer names and comments. To discard an import, delete its review layers. Undo may take several steps.

## Review Manager

Run the script again in a document with existing review layers. The manager also recognizes 1.0 layers. Save the Affinity document to keep changes. Leave generated layer names intact because they identify the review, comment, marker and status.

- Choose **Review comments** and filter by source, author, page or artboard, status and text. Confirm to open the matching list. Select a comment to read the thread and choose **Open**, **In Progress** or **Resolved**. Confirm each change before selecting a different comment. **Save and next** advances through the current results. Cancelling leaves previously confirmed changes intact.
- **Save and locate marker** switches to the spread and selects the numbered object. It does not change zoom. Locating a resolved marker reveals it without changing its status. Use **Show active comments** to hide resolved comments again.
- **Hide review layers** hides the entire selected review. **Show active comments** restores open and in-progress layers. These actions apply to the selected review, independent of comment filters.
- **Import another PDF** adds an independent review. Use distinct filenames for separate reviews.

### Revised PDFs

Choose **Update from revised PDF** and select the existing review. Choose the new file and check the page mapping. The review keeps its original source name. Mapped pages replace their previous review layers with fresh copies. Previous layers and manual edits remain hidden under **Archived**. Skipped and missing pages stay untouched. Pages that lost all comments default to Skip. Mapping one explicitly archives the old review for that page.

The manager matches unique PDF annotation IDs first. Without a shared ID it checks page, author, annotation type and normalized text, using position to distinguish repeated comments. New and ambiguous comments start Open. Changes stay in Affinity and are never written back to the PDF.

## Scope

- Supports PDF text notes, free text, replies, highlights, underline, strikeout, simple outlines, lines and ink paths. Some types use simplified geometry or a marker. Review objects are ordinary Affinity layers. There is no live sync, Acrobat thread state or PDF write-back.
- Maps the visible PDF crop box and rotation to each target. Export one PDF page per document page or artboard. Matching dimensions, orientation and bleed give the best results. Facing pages are assumed to have equal dimensions. Artboard mapping assumes axis-aligned rectangular bounds.
- Use unencrypted files up to 64 MiB with at most 1,500 annotations. Flattened marks have no comment objects. Links and form widgets are ignored. Attachments are not opened. A redaction marker does not remove sensitive content.
- The included three-page sample contains five comments and one reply. For an artboard test create two 400 × 600 artboards and one 600 × 400 artboard, then map pages 1–3 in order.

## Development

Edit `tools/pdf-comments/import.js`. Build from the repository root with `node tools/pdf-comments/build.cjs` with pdf-lib 1.17.1 and esbuild 0.28.2 installed in the build environment. The output is a standalone script. It embeds a synchronous read-only subset of pdf-lib with licenses and attribution. Run `node --test tests/pdf-review.test.mjs`.
