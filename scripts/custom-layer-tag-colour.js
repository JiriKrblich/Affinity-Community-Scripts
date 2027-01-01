'use strict';

// Custom layer tag colour: pick any colour and set it as the tag of the selected layers.

const { Colour } = require('/colours.js');
const { Dialog, DialogResult } = require('/dialog.js');
const { Document } = require('/document.js');

// Your presets: change the names and hex codes, or add more lines.
const Presets = [
    ['Hot pink', '#FF69B4'],
    ['Coral', '#FF6F59'],
    ['Mustard', '#DBBD55'],
    ['Lime', '#9ACD32'],
    ['Teal', '#009688'],
    ['Sky blue', '#4FC3F7'],
    ['Deep purple', '#3C0096'],
];

function fromHex(hex) {
    const v = parseInt(hex.slice(1), 16);
    return Colour.createRGBA8({ r: v >> 16 & 255, g: v >> 8 & 255, b: v & 255, alpha: 255 });
}

function isOk(result) {
    return (result?.value ?? result) == DialogResult.Ok.value;
}

function main() {
    const doc = Document.current;
    if (!doc) {
        alert("Open a document first.");
        return;
    }
    if (doc.selection.nodes.toArray().length == 0) {
        alert("Select one or more layers first.");
        return;
    }

    const dlg = Dialog.create("Custom layer tag colour");
    const group = dlg.addColumn().addGroup("Tag");
    const own = Presets.length;
    const removeIndex = own + 1;
    const items = Presets.map(p => p[0] + '  ' + p[1]).concat(['My own colour (picker below)', 'Remove the tag']);
    const choice = group.addRadioGroup("Choose", items, 0);
    const picker = group.addColourPicker("My own colour", fromHex('#00B4D8'));
    dlg.initialWidth = 340;

    const selection = doc.selection;
    // Remember the old tags so that Cancel can put them back.
    const originals = selection.nodes.toArray().map(node => ({ node: node, colour: node.tagColour }));
    const update = () => {
        const index = choice.selectedIndex;
        let colour = null;
        if (index < own)
            colour = fromHex(Presets[index][1]);
        else if (index != removeIndex)
            colour = picker.value;
        doc.setTagColour(colour, selection);
    };

    dlg.onControlValueChangedHandler = () => update();
    update();
    if (!isOk(dlg.runModal())) {
        for (const original of originals)
            doc.setTagColour(original.colour, original.node);
    }
}

main();
