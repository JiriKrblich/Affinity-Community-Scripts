/**
 * name: Export PDF as Separate Pages
 * description: Exports each page of the current document as its own PDF, using any PDF export preset. English and Italian interface.
 * version: 1.0.0
 * author: Rubrika
 */
'use strict';
(function () {
const { Document, FileExportOptions, FileExportArea } = require('/document.js');
const { Dialog, DialogResult } = require('/dialog.js');
const { Application } = require('/application.js');
const { fs } = require('/fs.js');

const EN = {
    title: 'Export PDF as Separate Pages',
    noDoc: 'Open a document first.',
    noPresets: 'No PDF export preset found.',
    group: 'Export',
    preset: 'Export preset',
    pages: 'Pages (empty = all)',
    name: 'File name',
    helpTitle: 'Need custom settings?',
    help: [
        '1. In File > Export > PDF, change the settings you need.',
        '2. Open the arrow menu at top right and create a preset.',
        '3. Include "PDF" in its name, then cancel the export.',
        '4. Run this script again and pick your preset above.'
    ],
    badRange: max => 'Invalid page range. Example: 1-3, 5 (last page: ' + max + ').',
    done: (n, total, dir) => n + ' of ' + total + ' PDFs exported to:\n' + dir,
    failed: 'not exported',
    warning: 'warning'
};
const IT = {
    title: 'Esporta PDF a pagine separate',
    noDoc: 'Apri prima un documento.',
    noPresets: 'Nessun set di impostazioni PDF trovato.',
    group: 'Esportazione',
    preset: 'Set di impostazioni',
    pages: 'Pagine (vuoto = tutte)',
    name: 'Nome file',
    helpTitle: 'Vuoi impostazioni personalizzate?',
    help: [
        '1. In File > Esporta > PDF modifica i valori che ti servono.',
        '2. Freccia in alto a destra > Crea set di impostazioni.',
        '3. Dagli un nome che contenga "PDF", poi annulla l\'esportazione.',
        '4. Rilancia questo script e scegli il set qui sopra.'
    ],
    badRange: max => 'Intervallo non valido. Esempio: 1-3, 5 (ultima pagina: ' + max + ').',
    done: (n, total, dir) => n + ' di ' + total + ' PDF esportati in:\n' + dir,
    failed: 'non esportato',
    warning: 'avviso'
};

function parseRange(text, max) {
    const t = text.trim();
    const out = new Set();
    if (t === '') {
        for (let i = 1; i <= max; i++) out.add(i);
        return [...out];
    }
    for (const part of t.split(',')) {
        const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
        if (!m) return null;
        const a = Number(m[1]), b = Number(m[2] ?? m[1]);
        if (a < 1 || b > max || a > b) return null;
        for (let i = a; i <= b; i++) out.add(i);
    }
    return [...out].sort((x, y) => x - y);
}

function main() {
    const presets = FileExportOptions.allPresetNames.filter(n => /pdf/i.test(n));
    // Built-in preset names follow the app language, so they reveal it
    const italian = presets.indexOf('PDF (per stampa)');
    const T = italian >= 0 ? IT : EN;

    const doc = Document.current;
    if (!doc) { Application.alert(T.noDoc, T.title); return; }
    if (!presets.length) { Application.alert(T.noPresets, T.title); return; }

    const baseName = doc.title.replace(/\.(af|afpub|afdesign|afphoto)$/i, '').replace(/[\/\\:]/g, '-');
    const dlg = Dialog.create(T.title);
    dlg.initialWidth = 520;
    const col = dlg.addColumn();
    const grp = col.addGroup(T.group);
    const defaultPreset = Math.max(0, italian, presets.indexOf('PDF (for print)'));
    const preset = grp.addComboBox(T.preset, presets, defaultPreset);
    const range = grp.addTextBox(T.pages, '');
    const name = grp.addTextBox(T.name, baseName);
    const help = col.addGroup(T.helpTitle);
    for (const line of T.help) help.addStaticText('', line).setIsFullWidth(true);
    if (!dlg.runModal().equals(DialogResult.Ok)) return;

    const total = doc.pageCount;
    const items = parseRange(range.text, total);
    if (!items) { Application.alert(T.badRange(total), T.title); return; }

    // Affinity scripts can only create folders on the Desktop
    const stem = name.text.trim().replace(/[\/\\:]/g, '-') || baseName;
    const root = Application.userDesktopPath + '/' + stem + '-PDF';
    let dir = root;
    for (let n = 2; fs.exists(dir); n++) dir = root + '-' + n;
    fs.createDirectories(dir);

    const options = FileExportOptions.createWithPresetName(presets[preset.selectedIndex]);
    const digits = Math.max(2, String(total).length);
    const problems = [];
    let done = 0;
    for (const i of items) {
        const file = stem + '-' + String(i).padStart(digits, '0') + '.pdf';
        try {
            const records = doc.export(dir + '/' + file, options, FileExportArea.createForPages(String(i))).all;
            if (records.length && records.every(r => r.isSuccess)) done++;
            else problems.push(file + ': ' + (records.map(r => r.errorMessage).join(' ') || T.failed));
            for (const r of records) if (r.isSuccess && r.hasWarnings) problems.push(file + ' (' + T.warning + '): ' + r.warningMessage);
        } catch (e) {
            problems.push(file + ': ' + e.message);
        }
    }
    Application.alert(T.done(done, items.length, dir) + (problems.length ? '\n\n' + problems.join('\n') : ''), T.title);
}
main();
})();
