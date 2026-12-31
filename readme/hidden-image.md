# Hidden Image

Use typography to carry two messages. Read the words up close, then zoom out to see the picture.

1. Select one RGB/8 pixel layer in Affinity. A high-contrast portrait with a simple background works well. For placed, rotated, cropped or masked art, rasterize a copy of the visible result first.
2. Optionally select a text frame as well. Expand dynamic filler text first. The script reads plain text from the frame, leaving it untouched.
3. Run Hidden Image. Type a sentence or paste a passage under **Repeat**, or enable **Use selected text instead**. The script collapses whitespace and repeats the text across rows. Line breaks can split words.
4. Start with **90 characters per line**. Use more for finer detail. Set **Minimum ink** around 20% if you want to read the lightest areas. Raise contrast to separate dark and light tones. Turn on **Invert tones** for a light subject on dark paper.
5. Compare **Actual layout**, **From a distance** (32% scale) and **Original image**. Click OK from any view for the full-size result.

The new group contains a paper rectangle and one editable artistic text layer per row. Hide the group to see the source. Undo removes the entire group in one step. Editing text later does not recalculate its tones.

The script samples raw layer pixels, ignoring layer effects and masks. It supports images up to 40 megapixels and layouts up to 350 rows and 30,000 character cells. Monospaced fonts are recommended for Latin text. Wide symbols, font fallback and complex scripts can affect alignment.
