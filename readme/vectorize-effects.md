# Vectorize Effects

Bake color adjustments or live distortions into editable copies. Color-only edits preserve shapes and supported text. Distortions produce Bézier paths.

1. Save your document. Select a shape, curve, group or text object with a supported effect above it or nested inside it. Selecting a single effect instead processes the visible artwork below it in the same parent or its attached owner.
2. Run **Vectorize Effects**. Review the effects. All active effects in scope are included. Choose a gradient sampling density if applicable.
3. Confirm and inspect the selected **· Baked** copies. The originals are hidden by default. To revert, delete the copies and show the originals. A conversion can use multiple undo steps.

Copies sit above the relevant adjustments to avoid applying them twice. This can change overlaps with intervening layers. Check the result before export.

## New in 1.2

**Live preview.** Toggle the temporary paths on and off for supported top-level distortions, manual tools and experimental effects. Cancel clears the preview. Preview is unavailable for text, clipped filters, color adjustments and some mixed or nested selections. Choose Fewer nodes, Balanced or Fine for deformation tolerances of 0.6, 0.16 or 0.04 spread pixels at sampled positions. The segment count is a guide, not a maximum.

**Manual deformation.** Select one top-level shape or curve without an effect. Choose Perspective, Mesh bend or Wave displacement and move the Strength slider. These apply a new perspective taper, curved bend or sine wave. Existing Perspective, Mesh Warp and Displace parameters cannot be read. The manual tools do not import a displacement map or a custom mesh.

**Text.** Put a distortion above ordinary, unlinked solid text. Affinity converts the copy to glyph outlines. Small text may change visibly because of hinting and antialiasing. Keep the original text for editing.

**Strokes and gradients.** Use one top-level object with the filter above it. A constant-width, solid, centered stroke becomes a separate filled path. Use butt caps for open paths. Expand complex joins, pressure profiles, brushes and arrowheads manually. Linear, radial and elliptical gradients become editable color meshes. Precision changes the mesh resolution. The mesh samples RGB/8 colors and approximates stop transitions. Check tight swirls and avoid this workflow for spot colors or color-critical print work.

### Experimental appearance conversions

Select one opaque, unmasked top-level object with a solid fill, no stroke and one effect. New paths are placed at the top of the stack and can change overlapping artwork. Keep the original for comparison.

| Input | Output and limits |
| --- | --- |
| Outline FX | Solid normal outline. Rectangles use a filled ring. Other shapes support outside outlines using an editable stroke behind the fill. |
| Outer Shadow FX | Offset vector copy. Soft shadows require a plain unrotated rectangle. Use zero spread. Multiply is approximated with transparent color. |
| Gaussian Blur FX or live filter | Transparent gradient mesh approximating the blurred rectangle. Disable Preserve Alpha. |
| Halftone live filter | Black and white vector dots on a plain unrotated rectangle. Use Mono, Cosine and 100% contrast. Limit of 5,000 dots. |

For a live blur or halftone place the filter above the rectangle. Check the preview at final size. Small details can change when the mesh is too coarse.

## Live distortions

Place **Twirl**, **Pinch/Punch**, **Spherical** or **Ripple** above solid shapes, curves or a multicolor group. Keep the filter at 100% opacity with Normal blending. A filter directly inside a shape is clipped to the original outline using a vector intersection. Place it above the shape to allow the silhouette to extend outside it.

The script maps points in spread coordinates and fits new cubic segments. Strong ripples may need many nodes. The conversion stops if subdivision exceeds the safety limit. Results approximate the live filter, especially along antialiased edges and in overlapping groups.

Color adjustments can share a stack with supported distortions on solid objects.

## Color adjustments

- Solid vector fills and strokes, gradient stops and solid text colors.
- Black & White, Brightness / Contrast, Colour Balance, Curves, Exposure, HSL, Invert, Levels, Normals, Posterise, Recolour, Selective Colour, Shadows / Highlights, Split Toning, Threshold, Tone Compression, Tone Stretch, Vibrance and White Balance.
- RGB/8, RGB/16 and CMYK/8 documents. Check print colors against the original before production.

The script asks Affinity to compute each distinct color on a temporary synthetic pixel chart in the document profile. Only the swatches are rendered. The original drawing never enters the temporary document. The script writes the resulting colors to native objects and closes the temporary document.

## Limits

A per-color mapping cannot reproduce every composite. Gradients approximate nonlinear changes. Straight segments permit extra samples, while custom midpoints and smoothing use the existing stops. Hard thresholds, shadows, tone mapping, transparency, unusual blend settings, text decorations and overlaps need visual review. Use ordinary unlinked process colors and independent objects.

Raster artwork, other live filters, unsupported layer FX, painted masks, linked text frames and unsupported adjustment types cannot be baked this way. Select the enclosing group if an outer adjustment would apply twice. Limits per run include 1,500 artwork objects, 48 effects, 32 distinct stacks, 32,768 swatches and 40 MP per adjustment mask.

## Native regression check

Run `node tests/vectorize-effects.fixture.mjs Curves Invert > /tmp/check-effects.js` from the repository. Run the generated script in Affinity with no other automation active. Omit the names for the full suite. Each case renders a disposable RGB/8 test rectangle before and after the conversion, compares an interior pixel and checks the layer structure. This bypasses the confirmation dialog.

Use `node tests/vectorize-effects.fixture.mjs nested stroke gradient gradientExposure multi mixed > /tmp/check-groups.js` for the multicolor suite. It compares a 64-pixel scanline and checks that the original object hierarchy is still present. Inversion keeps the original gradient stops. Other adjustments can add samples.

In the RGB/8 fixtures, nested solid groups, three selected shapes, contrasting fill and stroke, and a four-stop inverted gradient matched exactly along the test row. Exposure on the gradient and a nested gradient with both Invert and Exposure differed by up to 2/255 per channel. A separate half-transparent overlap under Exposure differed by 8/255. These are measurements on these scenes, not guaranteed tolerances.


Run `node tests/vectorize-effects.fixture.mjs Twirl PinchPunch Spherical Ripple clipped warpGroup stacked > /tmp/check-warps.js` for the geometry suite. It checks editable output and compares alpha at every pixel in a disposable 192 × 192 document. The error metric is total absolute alpha difference divided by the original alpha sum. It measures silhouette coverage, not color accuracy.


Run `node tests/vectorize-effects.fixture.mjs fxoutline fxshadow fxblur fxhalf fxstroke fxgradient fxtext > /tmp/check-appearance.js` for the appearance cases. These also measure the absolute premultiplied RGB difference normalized by source coverage. The text test uses 35-unit artistic text. At smaller sizes the relative edge error may be substantially higher.
