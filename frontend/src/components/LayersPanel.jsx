import { useState } from 'react';
import { useAssetUrl } from '../assetCache.js';

function LayerThumb({ element }) {
  if (element.type === 'image') return <ImageLayerThumb assetId={element.assetId} />;
  if (element.type === 'text') {
    return (
      <span className="layer-thumb text-thumb" style={{ color: element.color || '#111' }}>
        T
      </span>
    );
  }
  return (
    <span
      className={`layer-thumb shape-thumb shape-${element.shape || 'rect'}`}
      style={{ backgroundColor: element.fill || '#6c4cf1' }}
    />
  );
}

function ImageLayerThumb({ assetId }) {
  const url = useAssetUrl(assetId);
  return (
    <span className="layer-thumb img-thumb">
      {url ? <img src={url} alt="" draggable={false} /> : null}
    </span>
  );
}

function layerLabel(el) {
  if (el.type === 'text') return (el.text || 'Text').replace(/\s+/g, ' ').trim() || 'Empty text';
  if (el.type === 'shape') return el.shape ? el.shape[0].toUpperCase() + el.shape.slice(1) : 'Shape';
  return 'Image';
}

function EyeIcon({ hidden }) {
  if (hidden) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function LockIcon({ locked }) {
  if (locked) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </svg>
  );
}

export default function LayersPanel({ elements, selectedId, onSelect, onReorder, onMove, onToggle }) {
  const [dragId, setDragId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null); // { id, placeAbove }

  const displayList = [...elements].reverse();
  const selectedIndex = elements.findIndex((e) => e.id === selectedId);
  const canMoveUp = selectedIndex >= 0 && selectedIndex < elements.length - 1;
  const canMoveDown = selectedIndex > 0;

  function onDragStart(e, id) {
    setDragId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  }

  function onDragOver(e, id) {
    e.preventDefault();
    if (!dragId || dragId === id) {
      setDropTarget(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const placeAbove = e.clientY < rect.top + rect.height / 2;
    setDropTarget({ id, placeAbove });
    e.dataTransfer.dropEffect = 'move';
  }

  function onDrop(e, id) {
    e.preventDefault();
    const sourceId = dragId || e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== id) {
      const rect = e.currentTarget.getBoundingClientRect();
      const placeAbove = e.clientY < rect.top + rect.height / 2;
      onReorder(sourceId, id, placeAbove);
    }
    setDragId(null);
    setDropTarget(null);
  }

  function onDragEnd() {
    setDragId(null);
    setDropTarget(null);
  }

  return (
    <section className="layers-section" aria-label="Layers">
      <div className="section-head">
        <h3>Layers ({elements.length})</h3>
        <div className="row compact">
          <button
            type="button"
            className="mini-btn"
            disabled={!canMoveUp}
            onClick={() => onMove(1)}
            title="Bring forward"
          >
            ↑
          </button>
          <button
            type="button"
            className="mini-btn"
            disabled={!canMoveDown}
            onClick={() => onMove(-1)}
            title="Send backward"
          >
            ↓
          </button>
        </div>
      </div>

      {!elements.length ? (
        <p className="muted small-note">No layers yet. Add text, shapes, or images.</p>
      ) : (
        <ul className="layers-list">
          {displayList.map((el) => {
            const isSelected = el.id === selectedId;
            const isDragging = el.id === dragId;
            const isDropAbove = dropTarget?.id === el.id && dropTarget.placeAbove;
            const isDropBelow = dropTarget?.id === el.id && !dropTarget.placeAbove;
            const cls = [
              'layer-item',
              isSelected && 'selected',
              el.hidden && 'is-hidden',
              el.locked && 'is-locked',
              isDragging && 'dragging',
              isDropAbove && 'drop-above',
              isDropBelow && 'drop-below',
            ].filter(Boolean).join(' ');

            return (
              <li
                key={el.id}
                className={cls}
                draggable
                onDragStart={(e) => onDragStart(e, el.id)}
                onDragOver={(e) => onDragOver(e, el.id)}
                onDrop={(e) => onDrop(e, el.id)}
                onDragEnd={onDragEnd}
                onClick={() => onSelect(el.id)}
              >
                <span className="drag-grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
                <LayerThumb element={el} />
                <span className="layer-name" title={layerLabel(el)}>{layerLabel(el)}</span>
                <button
                  type="button"
                  className={`icon-btn ${el.hidden ? 'active' : ''}`}
                  aria-label={el.hidden ? 'Show layer' : 'Hide layer'}
                  aria-pressed={Boolean(el.hidden)}
                  title={el.hidden ? 'Show layer' : 'Hide layer'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggle(el.id, { hidden: !el.hidden });
                  }}
                >
                  <EyeIcon hidden={el.hidden} />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${el.locked ? 'active' : ''}`}
                  aria-label={el.locked ? 'Unlock layer' : 'Lock layer'}
                  aria-pressed={Boolean(el.locked)}
                  title={el.locked ? 'Unlock layer' : 'Lock layer'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggle(el.id, { locked: !el.locked });
                  }}
                >
                  <LockIcon locked={el.locked} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
