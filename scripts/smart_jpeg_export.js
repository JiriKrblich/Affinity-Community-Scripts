/**
 * name: Smart JPEG Export
 * description: Exports all/selected artboards, spreads or docs with max. size limit
 * version: 1.1.1
 * author: JiriKrblich
 */

const { Dialog, DialogResult } = require('/dialog');
const { Document, FileExportOptions, FileExportArea } = require('/document');
const { app } = require('/application');
const { File, FileSystemApi } = require('/fs');

function bytesFromUnit(value, unit) {
  if (unit === 0) return value * 1024;
  if (unit === 2) return value * 1024 * 1024 * 1024;
  return value * 1024 * 1024;
}

function getFileSize(path) {
  try { return File.size(path); } catch(e) { return 0; }
}

const JPEG_PRESETS = [
  'JPEG (Best quality)',
  'JPEG (High quality)',
  'JPEG (Medium quality)',
  'JPEG (Low quality)',
];

function writeJpeg(doc, preset, area, path) {
  const options = FileExportOptions.createWithPresetName(preset);
  const records = doc.export(path, options, area, null).all;
  const bytes = getFileSize(path);
  if (!records.length || records.some(r => !r.isSuccess) || !bytes)
    throw new Error('Could not write ' + path);
  return bytes;
}

function exportBestFit(doc, area, maxBytes, path, dir) {
  if (FileSystemApi.exists(path)) throw new Error('Already exists: ' + path);
  let best = null;
  let lastError;
  for (const preset of JPEG_PRESETS) {
    const tmp = dir + '/jpeg-check-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.jpg';
    if (FileSystemApi.exists(tmp)) continue;
    try {
      const size = writeJpeg(doc, preset, area, tmp);
      if (!best || size < best.size) best = { preset, size };
      if (size <= maxBytes) break;
    } catch (e) {
      lastError = e;
    } finally {
      if (FileSystemApi.exists(tmp)) FileSystemApi.remove(tmp);
    }
  }
  if (!best) throw lastError || new Error('No usable JPEG preset.');
  if (FileSystemApi.exists(path)) throw new Error('Already exists: ' + path);
  const size = writeJpeg(doc, best.preset, area, path);
  return { size, warning: size > maxBytes };
}

const doc = Document.current;
if (!doc) {
  app.alert('No document is open.', 'Export with File Size Limit');
} else {
  const desktopPath = app.userDesktopPath || app.getUserDesktopPath;
  const hasArtboards = doc.hasArtboards;

  const dlg = Dialog.create('Export JPEG with File Size Limit');
  dlg.initialWidth = 420;
  const col = dlg.addColumn();

  const grpSize = col.addGroup('Maximum file size');
  const txtSize = grpSize.addTextBox('Value', '2');
  const cmbUnit = grpSize.addComboBox('Unit', ['KB', 'MB', 'GB'], 1);

  const grpScope = col.addGroup('Export scope');
  const scopeOptions = hasArtboards
    ? ['Whole document', 'All artboards', 'Selected artboards only']
    : ['Whole document'];
  const cmbScope = grpScope.addComboBox('Scope', scopeOptions, 0);

  const grpDest = col.addGroup('Destination folder');
  const txtDest = grpDest.addTextBox('Path', desktopPath || '');
  txtDest.isFullWidth = true;

  const grpInfo = col.addGroup('Note');
  grpInfo.addStaticText('', 'Uses the highest JPEG quality preset that fits the limit. If none fits, saves the smallest result with a warning.').isFullWidth = true;

  // runModal() throws ABORTED on Cancel; treat that as "not OK".
  let ok = false;
  try { ok = dlg.runModal().value === DialogResult.Ok.value; } catch (e) { ok = false; }

  if (ok) {
    const rawVal   = Number(txtSize.text.trim().replace(',', '.'));
    if (!Number.isFinite(rawVal) || rawVal <= 0) {
      app.alert('Enter a positive file size.', 'Export with File Size Limit');
    } else {
      const unitIdx  = cmbUnit.selectedIndex;
      const maxBytes = bytesFromUnit(rawVal, unitIdx);
      const scopeIdx = cmbScope.selectedIndex;
      const destDir  = (txtDest.text || '').trim() || desktopPath;
      const docTitle = (doc.title || 'export').replace(/\.[^.]+$/, '').replace(/[^a-z0-9_\-]/gi, '_');
      const unitNames = ['KB', 'MB', 'GB'];

      let exported = 0, errors = 0, warnings = [];

      function doOne(exportArea, outPath, label) {
        try {
          const res = exportBestFit(doc, exportArea, maxBytes, outPath, destDir);
          exported++;
          if (res.warning) warnings.push(`${label}: smallest available output exceeds limit (${Math.round(res.size/1024)} KB)`);
        } catch(e) { errors++; warnings.push(label + ": " + (e.message || e)); }
      }

      if (scopeIdx === 0 || !hasArtboards) {
        doOne(FileExportArea.createForWholeDocument(), `${destDir}/${docTitle}.jpg`, docTitle);
      } else if (scopeIdx === 1) {
        let idx = 0;
        for (const ab of doc.artboards) {
          const abName = (ab.description || `artboard_${idx+1}`).replace(/[^a-z0-9_\-]/gi, '_');
          doOne(FileExportArea.createForArtboard(ab), `${destDir}/${docTitle}_${abName}.jpg`, abName);
          idx++;
        }
      } else {
        let found = 0;
        for (const node of doc.selection.nodes) {
          const abInt = node.artboardInterface;
          if (abInt && abInt.isArtboardEnabled) {
            const abName = (abInt.description || `artboard_${found+1}`).replace(/[^a-z0-9_\-]/gi, '_');
            doOne(FileExportArea.createForArtboard(abInt), `${destDir}/${docTitle}_${abName}.jpg`, abName);
            found++;
          }
        }
        if (found === 0)
          app.alert('No artboards are selected.\nPlease select artboards and run the script again.', 'Export with File Size Limit');
      }

      if (exported > 0 || errors > 0) {
        let msg = `Export complete\n\nSuccessful: ${exported}  |  Failed: ${errors}\nMax size: ${rawVal} ${unitNames[unitIdx]}\nFolder: ${destDir}`;
        if (warnings.length > 0) msg += '\n\nWarnings:\n' + warnings.join('\n');
        app.alert(msg, 'Export with File Size Limit');
      }
    }
  }
}
