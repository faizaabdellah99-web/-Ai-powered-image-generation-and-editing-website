import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { downloadBlob, loadAsset } from '../assetCache.js';
import CanvasStage from '../components/CanvasStage.jsx';
import Sidebar from '../components/Sidebar.jsx';
import PropertiesPanel from '../components/PropertiesPanel.jsx';
import { blankDesign, imageElement } from '../editor/elements.js';
import { fitText, renderToBlob } from '../editor/draw.js';
import { historyReducer, initHistory, moveLayer, patchElement, reorderLayer } from '../editor/history.js';

async function loadImages(design) {
  const ids = [...new Set(design.elements.filter((e) => e.type === 'image').map((e) => e.assetId))];
  const loaded = await Promise.all(ids.map(async (id) => [id, (await loadAsset(id)).image]));
  return new Map(loaded);
}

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
  const dirty = design !== saved;
  const handledRequest = useRef(null);
  const failedAssets = useRef(new Set());
  const latest = useRef(design);
  latest.current = design;

  const selected = design.elements.find((e) => e.id === selectedId);
  const change = useCallback((update, tag) => dispatch({ type: 'change', update, tag, at: Date.now() }), []);
  const fail = (err) => setMessage({ text: err.message, error: true });
  const note = (text) => setMessage({ text, error: false });

  // Fetch any images the design references that aren't loaded yet.
  useEffect(() => {
    for (const el of design.elements) {
      if (el.type !== 'image' || images.has(el.assetId) || failedAssets.current.has(el.assetId)) continue;
      loadAsset(el.assetId).then(
        ({ image }) => setImages((m) => (m.has(el.assetId) ? m : new Map(m).set(el.assetId, image))),
        () => {
          failedAssets.current.add(el.assetId);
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
    const { id } = selected;
    const label = operation === 'upscale' ? 'Upscaling…' : 'Removing background…';
    runAi(label, () => api[operation](selected.assetId), (asset) =>
      change(patchElement(id, (e) => ({ ...e, assetId: asset.id, height: (e.width * asset.height) / asset.width }))));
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
      const thumbnail = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(thumb);
      });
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

  async function exportImage(type, extension) {
    setBusy('Exporting…');
    try {
      const blob = await renderToBlob(design, await loadImages(design), { type });
      const name = design.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'design';
      downloadBlob(blob, `${name}.${extension}`);
      try {
        await api.upload(new File([blob], `${name}.${extension}`, { type }), 'export');
        setLibraryVersion((v) => v + 1);
        note('Downloaded and saved to your gallery');
      } catch (err) {
        fail(new Error(`Downloaded, but not saved to gallery: ${err.message}`));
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
        if (inTextInput) target.blur();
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
          <button className="primary" onClick={() => exportImage('image/png', 'png')} disabled={Boolean(busy)}>Export PNG</button>
          <button onClick={() => exportImage('image/jpeg', 'jpg')} disabled={Boolean(busy)}>JPG</button>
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
        toggleLayer={(id, patch) => change(patchElement(id, (e) => ({ ...e, ...patch })))}
        reorderLayer={(draggedId, targetId, placeAbove) => change(reorderLayer(draggedId, targetId, placeAbove))}
        update={(patch) => change(patchElement(selectedId, (e) => fitText({ ...e, ...patch })), `${selectedId}:${Object.keys(patch)}`)}
        layer={(direction) => change(moveLayer(selectedId, direction))}
      />
    </div>
  );
}
