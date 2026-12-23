import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { downloadBlob, loadAsset } from '../assetCache.js';
import CanvasStage from '../components/CanvasStage.jsx';
import Sidebar from '../components/Sidebar.jsx';
import PropertiesPanel from '../components/PropertiesPanel.jsx';
import BeforeAfterModal from '../components/BeforeAfterModal.jsx';
import { DEFAULT_TITLE, blankDesign, imageElement, isDefaultTitle, titleFromFilename, titleFromPrompt } from '../editor/elements.js';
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
  const [justSaved, setJustSaved] = useState(false);
  const [compare, setCompare] = useState(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState('png');
  const [exportQuality, setExportQuality] = useState(92);
  // Eraser tool state
  const [eraserActive, setEraserActive] = useState(false);
  const [eraserSize, setEraserSize] = useState(40);
  const [eraserHardness, setEraserHardness] = useState(0.7);
  const dirty = design !== saved;
  const handledRequest = useRef(null);
  const failedAssets = useRef(new Set());
  const latest = useRef(design);
  latest.current = design;
  const userRenamedRef = useRef(false);
  const firstTitleHintRef = useRef('');

  const selected = design.elements.find((e) => e.id === selectedId);
  const change = useCallback((update, tag) => {
    setJustSaved(false);
    dispatch({ type: 'change', update, tag, at: Date.now() });
  }, []);
  const fail = (err) => setMessage({ text: err.message, error: true });
  const note = (text) => setMessage({ text, error: false });

  useEffect(() => {
    if (dirty && justSaved) setJustSaved(false);
  }, [dirty, justSaved]);

  // Fetch any images the design references (elements + background image) that aren't loaded yet.
  useEffect(() => {
    for (const assetId of designAssetIds(design)) {
      if (images.has(assetId) || failedAssets.current.has(assetId)) continue;
      loadAsset(assetId).then(
        ({ image }) => setImages((m) => (m.has(assetId) ? m : new Map(m).set(assetId, image))),
        () => {
          failedAssets.current.add(assetId);
          setMessage({ text: "Missing an image from this design. It may have been deleted.", error: true });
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

  const applyAutoTitle = useCallback((d, candidate) => {
    if (!candidate) return d;
    if (!firstTitleHintRef.current) firstTitleHintRef.current = candidate;
    if (userRenamedRef.current || !isDefaultTitle(d.name)) return d;
    return { ...d, name: candidate };
  }, []);

  const addElement = useCallback((factory, autoTitle) => {
    const id = crypto.randomUUID();
    change((d) => {
      const withEl = { ...d, elements: [...d.elements, { ...factory(d), id }] };
      return applyAutoTitle(withEl, autoTitle);
    });
    setSelectedId(id);
  }, [change, applyAutoTitle]);

  const renameDesign = (value) => {
    userRenamedRef.current = value.trim().length > 0;
    change((d) => ({ ...d, name: value }), 'name');
  };

  const confirmDiscard = () => !dirty || window.confirm('Discard your unsaved changes?');

  function open(next) {
    failedAssets.current.clear();
    userRenamedRef.current = !isDefaultTitle(next.name);
    firstTitleHintRef.current = '';
    setCompare(null);
    setCompareOpen(false);
    setJustSaved(false);
    dispatch({ type: 'load', design: next });
    setSaved(next);
    setSelectedId(null);
    setMessage({ text: '', error: false });
  }
  const newDesign = (width, height) => confirmDiscard() && open(blankDesign(width, height));

  useEffect(() => {
    if (!request || handledRequest.current === request.nonce) return;
    handledRequest.current = request.nonce;
    if (request.type === 'addAsset') {
      const hint = request.payload.prompt ? titleFromPrompt(request.payload.prompt) : '';
      addElement((d) => imageElement(d, request.payload), hint);
    } else if (confirmDiscard()) {
      api.design(request.payload).then((r) => open(r.design), fail);
    }
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  async function runAi(label, call, apply) {
    setMessage({ text: '', error: false });
    setBusy(label);
    try {
      const { asset, credits } = await call();
      setCredits(credits);
      apply(asset);
      setLibraryVersion((v) => v + 1);
      note('Saved to your library.');
    } catch (err) {
      if (typeof err.credits === 'number') setCredits(err.credits);
      if (err.status === 503 || err.status === 504) {
        setMessage({ text: err.message, error: false, retryable: true });
      } else {
        fail(err);
      }
    } finally {
      setBusy('');
    }
  }
  function editImage(operation) {
    if (!selected || selected.locked) return;
    const { id, assetId: beforeAssetId } = selected;
    const label = operation === 'upscale' ? 'Upscaling...' : 'Removing background';
    runAi(label, () => api[operation](beforeAssetId), (asset) => {
      change(patchElement(id, (e) => ({ ...e, assetId: asset.id, height: (e.width * asset.height) / asset.width })));
      setCompare({ beforeAssetId, afterAssetId: asset.id, operation, elementId: id });
      setCompareOpen(true);
    });
  }

  // Apply eraser strokes to the selected image, upload the result as a new
  // asset, and patch the element's assetId so undo/redo works normally.
  async function applyErase(circles) {
    if (!selected || selected.type !== 'image') return;
    const elementId = selected.id;
    setBusy('Erasing...');
    setMessage({ text: '', error: false });
    try {
      const { image } = await loadAsset(selected.assetId);

      // Render the original image into an offscreen canvas at natural resolution.
      const oc = document.createElement('canvas');
      oc.width  = image.naturalWidth;
      oc.height = image.naturalHeight;
      const octx = oc.getContext('2d');
      octx.drawImage(image, 0, 0);

      // Burn each circle as destination-out (transparent hole).
      octx.globalCompositeOperation = 'destination-out';
      for (const { imgX, imgY, imgR } of circles) {
        const grad = octx.createRadialGradient(imgX, imgY, 0, imgX, imgY, imgR);
        grad.addColorStop(eraserHardness, 'rgba(0,0,0,1)');
        grad.addColorStop(1,              'rgba(0,0,0,0)');
        octx.fillStyle = grad;
        octx.beginPath();
        octx.arc(imgX, imgY, imgR, 0, Math.PI * 2);
        octx.fill();
      }
      octx.globalCompositeOperation = 'source-over';

      // Export as PNG to preserve transparency.
      const erasedBlob = await new Promise((res, rej) =>
        oc.toBlob((b) => (b ? res(b) : rej(new Error('Export failed'))), 'image/png'),
      );
      const file = new File([erasedBlob], 'erased.png', { type: 'image/png' });
      const { asset } = await api.upload(file, 'upload');

      // Load the new asset into the images map before patching so the canvas
      // redraws immediately without a flicker.
      const { image: newImage } = await loadAsset(asset.id);
      setImages((m) => new Map(m).set(asset.id, newImage));

      // Single undo step for the stroke.
      change(patchElement(elementId, (e) => ({ ...e, assetId: asset.id })));
      setLibraryVersion((v) => v + 1);
      note('Erased. Press Ctrl+Z to undo.');
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  }

  async function upload(file) {
    try {
      const { asset } = await api.upload(file);
      addElement((d) => imageElement(d, asset), titleFromFilename(file.name));
      setLibraryVersion((v) => v + 1);
      note('');
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  }

  async function save() {
    setBusy('Saving...');
    setJustSaved(false);
    let snapshot = latest.current;
    const trimmed = snapshot.name.trim();
    const resolvedName = isDefaultTitle(trimmed)
      ? (firstTitleHintRef.current || DEFAULT_TITLE)
      : trimmed;
    if (resolvedName !== snapshot.name) {
      snapshot = { ...snapshot, name: resolvedName };
      latest.current = snapshot;
      dispatch({ type: 'saved', design: snapshot });
    }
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
        setJustSaved(true);
      } else {
        dispatch({ type: 'saved', design: { ...latest.current, id: result.design.id } });
      }
      note('Saved.');
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  }

  async function exportDesign() {
    const fmt = EXPORT_FORMATS[exportFormat] || EXPORT_FORMATS.png;
    setBusy('Exporting...');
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
          note(`Exported ${fmt.label} and saved to gallery.`);
        } catch (err) {
          fail(new Error(`Downloaded, but couldn't save to gallery: ${err.message}`));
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
        else if (eraserActive) setEraserActive(false);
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
        busy={busy} credits={user.credits} libraryVersion={libraryVersion} userId={user.id} />

      <main className="workspace">
        <div className="toolbar">
          <input
            className="title-input"
            aria-label="Design name"
            placeholder={DEFAULT_TITLE}
            value={design.name}
            maxLength={100}
            onChange={(e) => renameDesign(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
                if (dirty && !busy) save();
              }
            }}
          />
          <button onClick={() => dispatch({ type: 'undo' })} disabled={!history.past.length}>Undo</button>
          <button onClick={() => dispatch({ type: 'redo' })} disabled={!history.future.length}>Redo</button>
          <button disabled={!design.elements.length}
            onClick={() => { change((d) => ({ ...d, elements: [] })); setSelectedId(null); }}>Clear</button>
          <div className="spacer" />
          <button
            className={justSaved && !dirty ? 'save-btn saved' : 'save-btn'}
            onClick={save}
            disabled={Boolean(busy)}
          >
            {busy === 'Saving...' ? 'Saving...' : dirty ? 'Save *' : justSaved ? 'Saved' : 'Save'}
          </button>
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
        <div
          className={`status ${message.error ? 'error' : message.retryable ? 'rembg-offline' : ''}`}
          role="status"
        >
          {busy || message.text}
          {message.retryable && !busy && (
            <button
              type="button"
              className="retry-btn"
              onClick={() => { setMessage({ text: '', error: false }); editImage('removeBackground'); }}
            >
              Retry
            </button>
          )}
        </div>
        <CanvasStage
          design={design}
          images={images}
          selectedId={selectedId}
          onSelect={(id) => { setEraserActive(false); setSelectedId(id); }}
          dispatch={dispatch}
          eraserEl={eraserActive && selected?.type === 'image' ? selected : null}
          eraserImage={eraserActive && selected ? images.get(selected.assetId) ?? null : null}
          eraserSize={eraserSize}
          eraserHardness={eraserHardness}
          onEraseDone={applyErase}
          onEraserCancel={() => setEraserActive(false)}
        />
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
        eraserActive={eraserActive}
        eraserSize={eraserSize}
        eraserHardness={eraserHardness}
        onEraserToggle={() => setEraserActive((v) => !v)}
        onEraserSize={setEraserSize}
        onEraserHardness={setEraserHardness}
      />
      {compareOpen && <BeforeAfterModal compare={compare} onClose={() => setCompareOpen(false)} />}
    </div>
  );
}