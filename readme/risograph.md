# Risograph 2

Select one piece of artwork (image, vector or group), or select two or three sibling layers to assign one ink to each. Choose **Screen print** for solid colors or **Mixed** for halftone and stochastic shading in the midtones. OK hides the source and adds one image layer per ink in Multiply mode. Move each separation or adjust its opacity in Layers. One Undo restores the original. Cancel removes the preview.

## Separations

- **Spot inks** assigns dark, cool and warm tones. With two inks, cool tones share the shadow plate. **Custom inks** lets you choose individually from 22 approximate display colors. These are visual simulations, not calibrated spot-color proofs.
- With a single source, enable **Map source colors** in Screen print or Mixed. Enter up to three six-digit RGB hex colors, one per destination ink. Empty fields use automatic separation. The closest match within the RGB distance tolerance goes to the chosen ink at full coverage before density and texture.
- With multiple layers the dialog shows one entry per selection. Alpha mode prints opaque areas at full strength including white. Turn it off to use darkness for grayscale plates. With **Overprint** on, overlaps combine in Multiply mode. With it off, the first nonempty plate in dialog order wins. On single artwork Overprint adds the dark key ink to shaded colors.
- **Export B&W plates** writes one grayscale-looking RGB PNG per ink to the Desktop when you click OK. Black represents full coverage. The files share pixel dimensions and origin. They include the simulated texture and edges but omit stock and registration shifts. Undo does not delete exported files. Confirm physical size, resolution and screening requirements with your printer.

## Press controls

- **Trapping** expands ink toward adjacent printed areas to reduce gaps. Try 1 with a small registration offset. **Ink bleed** spreads a softer edge, while **Rough edges** varies the contour. Distances are relative to an 800 px long edge.
- **Dry ink** simulates incomplete coverage. **Ink pressure variation** varies density across the sheet. **Scratches & roller marks** adds local wear and horizontal bands. These controls and trapping use the spot or layer separation path.
- **Grain** controls fine texture. **Paper fibers** adds directional texture to Warm and White stock. Transparent omits the paper layer and lets the inks mix with underlying artwork.
- **Misregistration** shifts the plates. Zero aligns the plates. Change **Seed** to vary the direction and texture.
- **Long edge** sets the output resolution (800, 1600 or 2400 pixels). Fine dots and grain can differ from the 640 px preview.

## Other screens

Round dots, Lines, Stochastic grain and Solid ink retain the original one-image channel separation workflow. Select a preset or choose three custom inks. With multiple selection, the selected layers supply the plate masks.
