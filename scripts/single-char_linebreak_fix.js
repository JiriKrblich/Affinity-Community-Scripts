/**
 * name: Single-char linebreak fix
 * description: Replaces spaces after lone single characters with non-breaking spaces (Slavic languages)
 * version: 1.2.0
 * author: JiriKrblich
 */

'use strict';
const { Document } = require('/document');
const { Selection, TextSelection } = require('/selections');
const { Dialog, DialogResult } = require('/dialog');
const { DocumentCommand, CompoundCommandBuilder } = require('/commands');

const NBSP = String.fromCharCode(0x00A0);

function showMessage(msg) {
  const dlg = Dialog.create('No-Orphan Fix');
  dlg.addColumn().addGroup('').addStaticText('', msg);
  // runModal() throws ABORTED when the box is closed via Cancel/X; ignore it.
  try { dlg.runModal(); } catch (e) {}
}

function findOrphanSpaces(text, letters) {
  const matches = [];
  const re = /(?:^|\s)[„“«»"‘‚'([{]*([\p{L}]) +(?=\S)/gu;
  let m;
  while ((m = re.exec(text)) !== null) {
    const end = re.lastIndex;
    const begin = end - m[0].length + m[0].trimEnd().length;
    if (!letters || letters.includes(m[1].toLowerCase())) matches.push({begin, end});
    re.lastIndex = end - 1; // allow consecutive single-letter words
  }
  return matches;
}

function main() {
  const doc = Document.current;
  if (!doc) { showMessage('Open a document first.'); return; }
  const dlg = Dialog.create('Single-char linebreak fix');
  const group = dlg.addColumn().addGroup('Non-breaking spaces');
  const scope = group.addComboBox('Scope', ['Entire document', 'Selected objects'], doc.selection.length ? 1 : 0);
  const preset = group.addComboBox('Letters', ['All single letters', 'Czech', 'Slovak', 'Polish', 'Custom'], 0);
  const custom = group.addTextBox('Custom letters', 'a i k o s u v z');
  custom.isEnabled = false;
  preset.onValueChangedHandler = () => { custom.isEnabled = preset.selectedIndex === 4; };
  try { if (dlg.runModal().value !== DialogResult.Ok.value) return; } catch (e) { return; }
  const letters = ['', 'aikosuvz', 'aikosuvz', 'aiouwz', custom.text.toLowerCase().replace(/\s/g, '')][preset.selectedIndex];
  if (preset.selectedIndex === 4 && !letters) { showMessage('Enter custom letters first.'); return; }
  const stack = scope.selectedIndex ? [...doc.selection.nodes] : [...doc.spreads];
  const compound = CompoundCommandBuilder.create();
  let changed = 0, skipped = 0;
  while (stack.length) {
    const node = stack.pop();
    try {
      if (!node.isSpreadNode && node.isLocked) { skipped++; continue; }
      if (node.isTextNode) {
        const si = node.storyInterface;
        const range = si.storyRange;
        const text = si.story.getText(range.begin, range.end - range.begin);
        // Affinity may include a final story terminator omitted by getText.
        if (![0, 1].includes(range.end - range.begin - text.length)) { skipped++; continue; }
        for (const match of findOrphanSpaces(text, letters).reverse()) {
          const sel = Selection.create(doc, node);
          const span = {begin: range.begin + match.begin, end: range.begin + match.end};
          sel.addSubSelectionForNode(node, TextSelection.create([span]));
          compound.addCommand(DocumentCommand.createSetText(sel, NBSP));
          changed++;
        }
      }
      if (node.children) for (const child of node.children) stack.push(child);
    } catch (e) { skipped++; }
  }
  if (changed) doc.executeCommand(compound.createCommand());
  showMessage('Replacements: ' + changed + '\nSkipped objects: ' + skipped);
}

main();
