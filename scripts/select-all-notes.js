/**
 * Select all notes
 * Select the full text of all Footnotes, Endnotes and/or Sidenotes in the active document for bulk restyling.
 */
const { Document } = require('/document.js');
const { Selection, TextSelection } = require('/selections.js');
const { Dialog, DialogResult } = require('/dialog.js');
const { NodeChildType } = require('affinity:dom');

function selectNotes(doc, opts) {
  const sel = Selection.createEmpty(doc);
  const seen = new Set();
  const counts = { footnotes: 0, endnotes: 0, sidenotes: 0 };

  const add = (node, ranges) => {
    sel.addNode(node); // must precede the text sub-selection
    sel.addSubSelectionForNode(node, TextSelection.create(ranges));
  };

  // Endnote bodies live in their own note story: one range per note.
  const selectEndnotes = (frame) => {
    const story = frame.story;
    const flow = [...frame.textFrameInterface.textFlowNodes];
    if (flow.length && String(flow[0].nodeId) !== String(frame.nodeId)) return;
    const ranges = [];
    let begin = -1;
    for (let i = 0; i < story.length; i++) {
      const g = story.getGlyph(i);
      if (g.isRangenoteBodyGlyph) begin = i + 1;
      else if (g.isRangenoteEndGlyph && begin >= 0) {
        ranges.push({ begin, end: i });
        begin = -1;
      }
    }
    if (ranges.length) {
      add(frame, ranges);
      counts.endnotes += ranges.length;
    }
  };

  const visit = (node) => {
    if (opts.endnotes && node.isFrameTextNode && node.story.isRangenoteBodyStory) selectEndnotes(node);

    // Footnotes and sidenotes are hidden StoryPin children of the host text object.
    for (let pin = node.getFirstChild(NodeChildType.StoryPin); pin; pin = pin.nextSibling) {
      const id = String(pin.nodeId);
      if (seen.has(id)) continue;
      seen.add(id);
      if (pin.isFrameTextNode) {
        // A sidenote sits beside its host frame, a footnote within its width.
        const host = node.spreadBaseBox;
        const box = pin.spreadBaseBox;
        const centre = box.x + box.width / 2;
        const type = (centre < host.x || centre > host.x + host.width) ? 'sidenotes' : 'footnotes';
        if (opts[type]) {
          add(pin, [{ begin: 0, end: pin.story.getText().length }]);
          counts[type]++;
        }
      }
      visit(pin);
    }
    for (const child of node.children) visit(child);
  };

  for (const spread of doc.spreads)
    for (const node of spread.children) visit(node);

  if (sel.length) doc.selection = sel;
  return counts;
}

const doc = Document.current;
if (!doc) {
  alert('No document is open.');
} else {
  const dlg = Dialog.create('Select Notes');
  const group = dlg.addColumn().addGroup('Note types');
  const footnotes = group.addSwitch('Footnotes', true);
  const endnotes = group.addSwitch('Endnotes', true);
  const sidenotes = group.addSwitch('Sidenotes', true);

  const result = dlg.runModal();
  if ((result?.value ?? result) == DialogResult.Ok.value) {
    const c = selectNotes(doc, {
      footnotes: footnotes.value,
      endnotes: endnotes.value,
      sidenotes: sidenotes.value
    });
    alert('Selected\nFootnotes: ' + c.footnotes + '\nEndnotes: ' + c.endnotes + '\nSidenotes: ' + c.sidenotes);
  }
}
