import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { downloadBlob, loadAsset } from '../assetCache.js';
import CanvasStage from '../components/CanvasStage.jsx';
import Sidebar from '../components/Sidebar.jsx';
import PropertiesPanel from '../components/PropertiesPanel.jsx';
import BeforeAfterModal from '../components/BeforeAfterModal.jsx';
import { blankDesign, imageElement } from '../editor/elements.js';
import { fitText, renderToBlob, renderToSvgBlob } from '../editor/draw.js';
import { historyReducer, initHistory, moveLayer, patchElement, reorderLayer } from '../editor/history.js';

function designAssetIds(design) {
  const ids = design.elements.filter((e) => e.type === 'image').map((e) => e.assetId);
  if (design.backgroundAssetId) ids.push(design.backgroundAssetId);
  return [...new Set(ids)];
}

async function loadImages(design) {
  const loaded = await Promise.all(designAssetIds(design).map(async (id) => [id, (await loadAsset(id)).image]));
  return new Map(loaded);
}

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Failed to read image'));
    reader.readAsDataURL(blob);
  });
}

async function loadImageDataUrls(design) {
  const loaded = await Promise.all(designAssetIds(design).map(async (id) => {
    const { blob } = await loadAsset(id);
    return [id, await blobToDataUrl(blob)];
  }));
  return new Map(loaded);
}

const EXPORT_FORMATS = {
  png:  { label: 'PNG',  mime: 'image/png',     ext: 'png',  lossy: false, saveToGallery: true },
  jpg:  { label: 'JPG',  mime: 'image/jpeg',    ext: 'jpg',  lossy: true,  saveToGallery: true },
  webp: { label: 'WebP', mime: 'image/webp',    ext: 'webp', lossy: true,  saveToGallery: true },
  svg:  { label: 'SVG',  mime: 'image/svg+xml', ext: 'svg',  lossy: false, saveToGallery: false },
};

export default function StudioPage({ active, request }) {
  const { user, setCredits } = useAuth();
  const [history, dispatch] = useReducer(historyReducer, null, () => initHistory(blankDesign()));
  const design = history.present;
  const [selectedId, setSelectedId] = useState(null);
  const [images, setImages] = useState(new Map());
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ text: '', error: false });
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [saved, setSaved] = useState(design);
  const [compare, setCompare] = useState(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState('png');
  const [exportQuality, setExportQuality] = useState(92);
  const dirty = design !== saved;
  const handledRequest = useRef(null);
  const failedAssets = useRef(new Set());
  const latest = useRef(design);
  latest.current = design;

  const selected = design.elements.find((e) => e.id === selectedId);
  const change = useCallback((update, tag) => dispatch({ type: 'change', update, tag, at: Date.now() }), []);
  const fail = (err) => setMessage({ text: err.message, error: true });
  const note = (text) => setMessage({ text, error: false });

  // Fetch any images the design references (elements + background image) that aren't loaded yet.
  useEffect(() => {
    for (const assetId of designAssetIds(design)) {
      if (images.has(assetId) || failedAssets.current.has(assetId)) continue;
      loadAsset(assetId).then(
        ({ image }) => setImages((m) => (m.has(assetId) ? m : new Map(m).set(assetId, image))),
        () => {
          failedAssets.current.add(assetId);
          setMessage({ text: 'An image in this design could not be loaded (was it deleted?)', error: true });
        }
      );
    }
  }, [design, images]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const addElement = useCallback((factory) => {
    const id = crypto.randomUUID();
    change((d) => ({ ...d, elements: [...d.elements, { ...factory(d), id }] }));
    setSelectedId(id);
  }, [change]);

  const confirmDiscard = () => !dirty || window.confirm('Discard unsaved changes to the current design?');

  function open(next) {
    failedAssets.current.clear();
    setCompare(null);
    setCompareOpen(false);
    dispatch({ type: 'load', design: next });
    setSaved(next);
    setSelectedId(null);
    setMessage({ text: '', error: false });
  }
  const newDesign = (width, height) => confirmDiscard() && open(blankDesign(width, height));

  useEffect(() => {
    if (!request || handledRequest.current === request.nonce) return;
    handledRequest.current = request.nonce;
    if (request.type === 'addAsset') addElement((d) => imageElement(d, request.payload));
    else if (confirmDiscard()) {
      api.design(request.payload).then((r) => open(r.design), fail);
    }
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  async function runAi(label, call, apply) {
    // Clear any previous error/success message before each new attempt.
    setMessage({ text: '', error: false });
    setBusy(label);
    try {
      const { asset, credits } = await call();
      setCredits(credits);
      apply(asset);
      setLibraryVersion((v) => v + 1);
      note('Done. Saved to your library.');
    } catch (err) {
      // Re-sync credits from error payload if the backend included them
      // (e.g. 402 out-of-credits carries the real current balance).
      if (typeof err.credits === 'number') setCredits(err.credits);
      // 501 / 503 — service not configured or offline: plain info, not red.
      if (err.status === 501 || err.status === 503) {
        setMessage({ text: err.message, error: false });
      } else if (err.status === 409) {
        // 409 — credit lock stuck from a previous timed-out request.
        // Point the user to the "Unlock credits" button in the top bar.
        setMessage({
          text: err.message + ' Use the "Unlock credits" button in the top bar to clear the lock.',
          error: true,
        });
      } else {
        fail(err);
      }
    } finally {
      // Always release the busy lock — no matter what happened.
      setBusy('');
    }
  }

  function editImage(operation) {
    if (!selected || selected.locked) return;
    const { id, assetId: beforeAssetId } = selected;
    const label = operation === 'upscale' ? 'Upscaling…' : 'Removing background…';
    runAi(label, () => api[operation](beforeAssetId), (asset) => {
      change(patchElement(id, (e) => ({ ...e, assetId: asset.id, height: (e.width * asset.height) / asset.width })));
      setCompare({ beforeAssetId, afterAssetId: asset.id, operation, elementId: id });
      setCompareOpen(true);
    });
  }

  async function upload(file) {
    setBusy('Uploading…');
    try {
      const { asset } = await api.upload(file);
      addElement((d) => imageElement(d, asset));
      setLibraryVersion((v) => v + 1);
      note('');
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  }

  async function save() {
    setBusy('Saving…');
    const snapshot = design;
    try {
      const thumb = await renderToBlob(snapshot, await loadImages(snapshot), {
        type: 'image/jpeg', scale: 320 / Math.max(snapshot.width, snapshot.height),
      });
      const thumbnail = await blobToDataUrl(thumb);
      const { id, ...body } = snapshot;
      const result = await api.saveDesign(id, { ...body, thumbnail });
      if (latest.current === snapshot) {
        const next = { ...snapshot, id: result.design.id };
        dispatch({ type: 'saved', design: next });
        setSaved(next);
      } else {
        // Edited while saving: keep the edits, just remember the id.
        dispatch({ type: 'saved', design: { ...latest.current, id: result.design.id } });
      }
      note('Design saved');
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  }

  async function exportDesign() {
    const fmt = EXPORT_FORMATS[exportFormat] || EXPORT_FORMATS.png;
    setBusy('Exporting…');
    try {
      const blob = fmt.ext === 'svg'
        ? renderToSvgBlob(design, await loadImageDataUrls(design))
        : await renderToBlob(design, await loadImages(design), {
            type: fmt.mime,
            quality: fmt.lossy ? exportQuality / 100 : undefined,
          });
      const name = design.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'design';
      downloadBlob(blob, `${name}.${fmt.ext}`);
      if (fmt.saveToGallery) {
        try {
          await api.upload(new File([blob], `${name}.${fmt.ext}`, { type: fmt.mime }), 'export');
          setLibraryVersion((v) => v + 1);
          note(`Exported ${fmt.label} and saved to your gallery`);
        } catch (err) {
          fail(new Error(`Downloaded, but not saved to gallery: ${err.message}`));
        }
      } else {
        note(`Exported ${fmt.label}`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  }

  function removeSelected() {
    if (!selectedId || selected?.locked) return;
    change((d) => ({ ...d, elements: d.elements.filter((e) => e.id !== selectedId) }));
    setSelectedId(null);
  }

  useEffect(() => {
    if (!active) return undefined;
    function onKey(e) {
      const target = e.target;
      const inTextInput = Boolean(target.closest('textarea, select, input[type="text"], input[type="number"], input[type="email"], input[type="password"], input:not([type])'));
      const inAnyInput = Boolean(target.closest('input, textarea, select'));
      const key = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) {
        if (inTextInput) return;
        e.preventDefault();
        dispatch({ type: key === 'y' || e.shiftKey ? 'redo' : 'undo' });
      } else if ((key === 'delete' || key === 'backspace') && selectedId) {
        if (inAnyInput || selected?.locked) return;
        e.preventDefault();
        removeSelected();
      } else if (key === 'escape') {
        if (compareOpen) setCompareOpen(false);
        else if (inTextInput) target.blur();
        else setSelectedId(null);
      } else if (key.startsWith('arrow') && selectedId) {
        if (inAnyInput || selected?.locked) return;
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const [dx, dy] = { arrowleft: [-d, 0], arrowright: [d, 0], arrowup: [0, -d], arrowdown: [0, d] }[key];
        change(patchElement(selectedId, (el) => ({ ...el, x: el.x + dx, y: el.y + dy })), `nudge:${selectedId}`);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const sidebarProps = useMemo(() => ({ addElement, change }), [addElement, change]);

  return (
    <div className="studio" hidden={!active}>
      <Sidebar {...sidebarProps} design={design} newDesign={newDesign} runAi={runAi} upload={upload}
        busy={busy} credits={user.credits} libraryVersion={libraryVersion} />

      <main className="workspace">
        <div className="toolbar">
          <input aria-label="Design name" value={design.name} maxLength={100}
            onChange={(e) => change((d) => ({ ...d, name: e.target.value }), 'name')} />
          <button onClick={() => dispatch({ type: 'undo' })} disabled={!history.past.length}>Undo</button>
          <button onClick={() => dispatch({ type: 'redo' })} disabled={!history.future.length}>Redo</button>
          <button disabled={!design.elements.length}
            onClick={() => { change((d) => ({ ...d, elements: [] })); setSelectedId(null); }}>Clear</button>
          <div className="spacer" />
          <button onClick={save} disabled={Boolean(busy)}>Save{dirty ? ' •' : ''}</button>
          <div className="export-controls">
            <select
              aria-label="Export format"
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value)}
            >
              {Object.entries(EXPORT_FORMATS).map(([key, fmt]) => (
                <option key={key} value={key}>{fmt.label}</option>
              ))}
            </select>
            {EXPORT_FORMATS[exportFormat]?.lossy && (
              <label className="quality-control" title="Export quality">
                <span>{exportQuality}%</span>
                <input
                  type="range"
                  aria-label="Export quality"
                  min={10}
                  max={100}
                  step={5}
                  value={exportQuality}
                  onChange={(e) => setExportQuality(Number(e.target.value))}
                />
              </label>
            )}
            <button className="primary" onClick={exportDesign} disabled={Boolean(busy)}>
              Export {EXPORT_FORMATS[exportFormat]?.label}
            </button>
          </div>
        </div>
        <div className={`status ${message.error ? 'error' : ''}`} role="status">{busy || message.text}</div>
        <CanvasStage design={design} images={images} selectedId={selectedId} onSelect={setSelectedId} dispatch={dispatch} />
      </main>

      <PropertiesPanel
        elements={design.elements}
        selectedId={selectedId}
        onSelect={setSelectedId}
        element={selected}
        busy={busy}
        credits={user.credits}
        remove={removeSelected}
        editImage={editImage}
        setAsBackground={(assetId) => change((d) => ({ ...d, backgroundAssetId: assetId }))}
        canCompare={Boolean(compare && selected && compare.afterAssetId === selected.assetId)}
        onCompare={() => setCompareOpen(true)}
        toggleLayer={(id, patch) => change(patchElement(id, (e) => ({ ...e, ...patch })))}
        reorderLayer={(draggedId, targetId, placeAbove) => change(reorderLayer(draggedId, targetId, placeAbove))}
        update={(patch) => change(patchElement(selectedId, (e) => fitText({ ...e, ...patch })), `${selectedId}:${Object.keys(patch)}`)}
        layer={(direction) => change(moveLayer(selectedId, direction))}
      />
      {compareOpen && <BeforeAfterModal compare={compare} onClose={() => setCompareOpen(false)} />}
    </div>
  );
}
