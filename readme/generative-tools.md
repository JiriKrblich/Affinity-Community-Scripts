# Creative Coding Studio and Procedural Transform

Run a standalone script from Script Manager with an Affinity document open. Creative Coding Studio uses a small formula language with no arbitrary JavaScript execution. Edits are temporary until OK. Cancel clears the preview. Cancel discards drafts.

## Procedural Transform 3.1

Select one or more objects and run Procedural Transform. With **Extra copies** at zero, curves progress across the sorted selection as before. Increase the count to repeat the whole set. The start and end values then apply to the first and last sets. **Step X** and **Step Y** are signed offsets per repetition in pixels. Zero offsets stack the copies in place.

Try one ellipse, 10 extra copies, Step X 55, Step Y −5, End Scale 165% and End Rotation 90°. Select the resulting group and run the script again to edit. The original objects remain hidden inside the group. Up to 200 extra sets are available, limited to 1,000 visible items when copying.

## Creative Coding Studio 3.1

Choose **Orbit · timeline** in Source and drag Time to rotate the spiral. Edit the multiline field directly. The Syntax guide shows examples without changing your sketch. Each source keeps a separate draft until the dialog closes.

- **Fix** applies the displayed suggestion for missing punctuation or a simple spelling mistake. Check the line and column if no suggestion is available. Syntax errors leave the last working preview on the canvas.
- **Restore working** recovers the last valid code, seed and sliders for this source after an error. **Indent** aligns existing lines. **Undo tool** reverses the most recent editor button action.
- **OK** stores the code, seed and slider percentages on the resulting group or single object. Select it and run Studio again to edit. Earlier 1.x artwork has no embedded source.
- Regeneration creates new vectors from code in canvas coordinates. Manual changes to the old vectors are not replayed. **Hide input on apply** keeps the previous result as a hidden backup.

### From selection to artwork

Run Creative Coding Studio on a selection and choose a source. To reopen an unbaked sketch, select its group and run Studio again. This also opens sketches saved with the coding mode in Procedural Transform 3.0. Use Bake to convert generated shapes and letters to curves and omit sketch data.

- **Selection · stack** uses vector leaves in selection order. **Selection · orbit** repeats them. Copies use flattened paths and simple colors. Keep originals for gradients, layer effects and masks.
- **Selection · path** follows the first curve by sampled distance. **Selection · image** samples an image into a small color grid that controls size, rotation and fill.
- **Procedural type** uses individual characters and a single font. It does not preserve rich text or complex shaping.
- Turn live preview off to see the input. Lock seed disables Randomize. Frames creates 2–24 artboards in a new document with time from 0 to 1 and zero-based frame numbers. Variations increments the seed instead.
- Save writes a JSON preset to the Desktop. Open loads it in Studio. Review it before sharing because it can contain text, vector coordinates and sampled image colors.

### Modifier stack

Append operations after the repeat block. Edit, remove or reorder the lines to change the result. Try this with several selected shapes.

```js
repeat(objects) { copy(i) }
move(0,30*sin(t*tau+time*tau))
rotate(45*t)
scale(.65+.35*t)
```

- Inside repeat, use `log(r)` to sample a variable. Use `palette(i,190,2)` for a triad. Schemes 0–4 are analogous, complementary, triad, square and split complementary.
- In modifiers, use x, y, i, t, n and distance. ax and ay locate the first selected vector. Try `attract(ax,ay,.25)`, `repel(ax,ay,.2)`, `flow(12,3)`, `along(1)` or `image(.2,90)`. `separate(2)` approximates gaps with bounding circles.
- Try `subdivide(4)`, `delaunay()`, `voronoi()`, `radial(6)`, `mirror(0)` or `kaleido(5)`. Meshes and separation accept up to 220 sites. Each sketch allows 6,000 characters, 1,000 objects and 20,000 segments. A series allows 4,800 objects and 60,000 segment units in total.

### Compact syntax

```js
fn wave(a) = sin(a*tau)
const size = slider(2, 20, 7)
repeat(16) {
  repeat(8) {
    circle(w*(.1+.8*t), h*(.1+.8*u+.03*wave(t)), size)
      .fill(gradient(#8040FF, "#99FF66")).stroke(#223344).weight(1)
      .opacity(.5+.4*noise(t*3,u*3))
  }
}
```

- Use `circle(x,y,radius)`, `rect(x,y,width,height)` or `triangle(x,y,width,height)`. Chain `.rotate(degrees)`, `.fill(color)`, `.stroke(color)`, `.weight(pixels)` and `.opacity(amount)`. Opacity affects each paint separately.
- **Silk** demonstrates `bezier(x,y,x1,y1,x2,y2,x3,y3)` with a start, two control points and an end. Use stroke, weight and opacity for these open curves.
- **Noise field** uses seeded 2D noise. Nested loops expose index, progress and count as `i/t/n`, then `j/u/m`, then `k/v/l`. Use up to three levels, 6,000 characters and 1,000 shapes total. The interpreter also limits computation.
- Define numeric functions above the main loop. Pass variables as arguments. Recursion and arbitrary JavaScript are unsupported.

### Original syntax

Choose a spread or artboard, then start with Sunflower, Wave, Confetti or Orbit. Change the seed to vary random patterns. The sketch uses pixel coordinates relative to the chosen canvas. Shapes are positioned by their centers. Paste this example in the sketch field.

```js
const turns = slider(1, 12, 4)
repeat(100, i => {
  const angle = turns * tau * t
  const d = min(w,h) * 0.4 * t
  circle({
    x: cx + cos(angle) * d,
    y: cy + sin(angle) * d,
    radius: 2 + 9 * t,
    fill: rainbow(i * 3)
  })
})
```

- Declare up to three sliders using literal numbers in the order minimum, maximum, initial. A, B and C map to those ranges as percentages. The readout shows the actual values.
- Use one repeat block with one or more shapes. Use circle with radius, or rect and triangle with width and height. Add optional rotation in degrees, opacity from 0 to 1, and fill as an unquoted hex color such as #8040FF or rainbow(angle) in degrees.
- w and h are canvas dimensions. cx and cy are its center. Zero-size shapes are skipped. The limit is 1,000 shapes per sketch, including skipped shapes.

### Editing selected objects in sketch code

Select whole unlocked layers with the Move Tool before launching Studio. In the same sketch editor, use `selection[0]` for the first object or loop over the current selection. Each selected group counts as one object. Indices follow Affinity's selection order.

```js
repeat(selection.length) {
  selection[i].move(0, 40*sin(t*tau)).rotate(i*15).scale(1+t*.5)
}
```

- `selection[0].move(40,-10)` offsets the object. `.position(cx,cy)` places its center at the canvas center.
- `.rotate(15)` rotates by degrees, `.scale(1.5)` multiplies size and `.opacity(.6)` sets opacity.
- Read original `.x`, `.y`, `.width`, `.height` and `.opacity` in formulas. Coordinates are relative to the selected canvas.
- A sketch can edit originals and create shapes together. Use `copy(i)` for new vector copies. Repeated edits to one original combine into one transform.
- OK edits originals in one undo step. Cancel clears the preview. Save JSON to reuse the code with another selection. Sketches editing originals do not embed code in the result and support only current-canvas output.
- Shape-generating modifiers such as radial and Voronoi require copies instead of direct references.

## Shared math

i starts at zero, n is the count, and t ranges from 0 to 1 (zero for a single item). Use pi, tau, parentheses, +, -, *, /, %, and ^ for powers. Trigonometric functions use radians.

Available functions include sin, cos, tan, atan2, sqrt, abs, round, ceil, floor, log, exp, pow, min, max, clamp(value, low, high), lerp(a, b, t) and random(low, high). The same seed and evaluation order reproduce the same sequence.
