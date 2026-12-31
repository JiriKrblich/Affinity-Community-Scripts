# Paper Cut

## Hand cut

Select one object with a transparent background and run Paper Cut. The script samples opacity, then places a polygonal paper backing behind the original. A solid rectangular photo will produce a rectangular cutout. Remove its background first.

- Adjust Paper border, Cut length and Uneven edges. Change Seed to vary the cuts.
- **Simplification** removes corners after fitting the cuts. At 0% the original outline is preserved. At 100% each detailed outer contour becomes an enclosing eight-sided polygon. Short contours keep their existing points. Multiple pieces and holes count separately.
- Raise Alpha threshold to ignore faint edges. Enable Cut out inner holes for large openings.
- Select paper color and shadow strength. Zero shadow leaves a single vector.
- Fine details may disappear in the reduced preview mask. Use the Node Tool to adjust individual corners after applying.

## Layered generator

Run without a selection or enable **Open layered generator instead** on a selected curve. Choose a canvas, then select Organic, Petals or Landscape. To use your own silhouette, select one closed vector before running the script. It accepts up to 1,200 Bézier segments and fits the outline to the canvas. The original remains underneath the generated artwork.

- **Layers** creates 2–18 sheets over a backing. **Opening** sets the overall scale or landscape spacing.
- **Inner opening** and **Twist** control nested contours. **Seed** changes generated shapes.
- **Shadow** adjusts both reach and strength. Set it to zero for clean cutting paths. **Shadow angle** sets the direction.
- Toggle **Live preview** to compare. Cancel removes the preview. OK creates one editable group. Undo removes the group in one step.

Each shadow uses five translucent vector shapes. Disable shadows for physical cutting. After applying, edit individual sheets in Layers or undo and rerun to change generator settings.
