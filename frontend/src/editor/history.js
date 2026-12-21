// Undo/redo. "preview" updates live during a drag; "commit" turns the whole drag into one undo step.
const LIMIT = 100;
const push = (past, design) => [...past.slice(-(LIMIT - 1)), design];

export const initHistory = (design) => ({ past: [], present: design, future: [], base: null });

export function historyReducer(state, action) {
  const { past, present, future, base } = state;
  switch (action.type) {
    case 'change': {
      const next = action.update(present);
      if (next === present) return state;
      // Rapid edits with the same tag (typing, dragging a slider) share one undo step.
      const merge = action.tag && action.tag === state.tag && action.at - state.at < 1000;
      return { past: merge ? past : push(past, present), present: next, future: [], base: null, tag: action.tag, at: action.at };
    }
    case 'preview':
      return { ...state, present: action.update(present), base: base ?? present };
    case 'commit':
      return base && base !== present ? { past: push(past, base), present, future: [], base: null } : { ...state, base: null, tag: undefined };
    case 'undo':
      return past.length ? { past: past.slice(0, -1), present: past.at(-1), future: [present, ...future], base: null } : state;
    case 'redo':
      return future.length ? { past: push(past, present), present: future[0], future: future.slice(1), base: null } : state;
    case 'saved': // record the server id without adding an undo step
      return { ...state, present: action.design };
    case 'load':
      return initHistory(action.design);
    default:
      return state;
  }
}

export const patchElement = (id, patch) => (design) => {
  if (!design.elements.some((e) => e.id === id)) return design;
  return { ...design, elements: design.elements.map((e) => (e.id === id ? patch(e) : e)) };
};

export function moveLayer(id, direction) {
  return (design) => {
    const from = design.elements.findIndex((e) => e.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= design.elements.length) return design;
    const elements = [...design.elements];
    [elements[from], elements[to]] = [elements[to], elements[from]];
    return { ...design, elements };
  };
}

// Reorder an element inside design.elements from one array index to another.
export function reorderLayer(draggedId, targetId, placeAbove) {
  return (design) => {
    if (!draggedId || !targetId || draggedId === targetId) return design;
    const from = design.elements.findIndex((e) => e.id === draggedId);
    if (from < 0) return design;
    const elements = [...design.elements];
    const [moved] = elements.splice(from, 1);
    const targetIdx = elements.findIndex((e) => e.id === targetId);
    if (targetIdx < 0) return design;
    // Higher array index = drawn on top (higher visual layer).
    elements.splice(placeAbove ? targetIdx + 1 : targetIdx, 0, moved);
    return { ...design, elements };
  };
}
