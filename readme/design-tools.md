# Six Affinity scripts

Each JavaScript file runs independently in Affinity. Start with a copy of your document. For scripts with a live preview, Cancel clears the preview and OK applies the result.

## Font Compatibility

Select live text, a text range or text frames. Choose a source family and an installed replacement. Match the lowercase x, capital H or original size. The second dialog previews height and horizontal compensation. Width uses a sample of the selected text and a correction limit. Verify line endings, glyph coverage and missing weights before export. A caret without a range targets the frame.

## Smart Negative Space

Select a row or column of 2–60 objects with overlapping projections. The script samples 41 cross-sections per adjacent pair. Silhouette influence blends bounding-box spacing and the median gap between closed contours. The map adds editable bars and labels in pixels. Balance fixes the endpoints. Set optical gap keeps the first object fixed. Strokes, shadows and masks are not simulated.

## Magnetic Layout

Select 2–120 movable objects on one page or artboard. Choose the fixed magnet, by default the largest box. Cluster pulls toward it, Ring places objects in orbit, Stream uses a second fixed endpoint, and Contour follows the longest closed outline. Scatter is repeatable. Clearance uses axis-aligned boxes. Increase the available area if the preview reports a tight fit.

## Artboard tools

Use single-spread documents. On a plain page these tools first move the original layers into an Original artboard. Creating multiple boards can produce multiple undo steps.

- **Design DNA** scans selected layers or the current spread. Review solid RGB colors, font sizes, strokes, corners, nearest gaps and a grid estimate. The editable sheet lists the most frequent entries. Color counts include text characters. The grid estimate is based on repeated intervals. Text sampling stops at 30,000 characters.
- **Responsive Layout** copies a selected artboard or loose objects into up to six formats. Enter pixel sizes separated by commas. Choose edge anchoring, proportional centers or group fit. Priority scales one object. Full-bleed backgrounds stretch to fill the board. Review overlaps, cropped images and text wrapping.
- **Optical Logo Master** takes closed solid vector shapes. Expand strokes and outline lettering first. It creates editable polygonal approximations with stronger outer contours and independently enlarged counters at small sizes. Inspect sharp joins, narrow details and nested holes. Keep the original Bézier master for large formats.
