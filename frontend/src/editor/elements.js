export const PRESETS = [
  { label: 'Instagram post', width: 1080, height: 1080 },
  { label: 'Instagram story', width: 1080, height: 1920 },
  { label: 'Poster', width: 1200, height: 1800 },
  { label: 'Presentation', width: 1920, height: 1080 },
  { label: 'Social banner', width: 1500, height: 500 },
];
export const FONTS = ['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS', 'Impact'];
export const SHAPES = ['rect', 'ellipse', 'triangle', 'star'];

export const GRADIENT_PRESETS = [
  { label: 'Purple', value: 'linear-gradient(135deg, #6c4cf1, #ff7eb3)' },
  { label: 'Sunset', value: 'linear-gradient(135deg, #ff6b6b, #ffd93d)' },
  { label: 'Ocean', value: 'linear-gradient(135deg, #2193b0, #6dd5ed)' },
  { label: 'Mint', value: 'linear-gradient(135deg, #11998e, #38ef7d)' },
  { label: 'Peach', value: 'linear-gradient(135deg, #f6d365, #fda085)' },
  { label: 'Midnight', value: 'linear-gradient(135deg, #0f2027, #2c5364)' },
  { label: 'Berry', value: 'linear-gradient(135deg, #8e2de2, #4a00e0)' },
  { label: 'Clean', value: 'linear-gradient(135deg, #f5f7fa, #c3cfe2)' },
];

export const DEFAULT_TITLE = 'Untitled';

export function isDefaultTitle(name) {
  const clean = (name || '').trim().toLowerCase();
  return !clean || clean === 'untitled' || clean === 'untitled design' || /^draft\s*\d*$/.test(clean);
}

function cleanTitle(raw, maxLen = 42) {
  const collapsed = String(raw || '').replace(/\s+/g, ' ').replace(/^["'`.,:;!?-]+|["'`.,:;!?-]+$/g, '').trim();
  if (!collapsed) return '';
  let cut = collapsed;
  if (cut.length > maxLen) {
    cut = cut.slice(0, maxLen).replace(/\s+\S*$/, '').trim() || cut.slice(0, maxLen).trim();
  }
  return cut.charAt(0).toUpperCase() + cut.slice(1);
}

export function titleFromPrompt(prompt) {
  return cleanTitle(prompt, 42);
}

export function titleFromFilename(filename) {
  const base = String(filename || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  return cleanTitle(base, 42);
}

export const blankDesign = (width = 1080, height = 1080) => ({
  id: null, name: DEFAULT_TITLE, width, height, background: '#ffffff', backgroundAssetId: null, elements: [],
});

const base = (design, width, height) => ({
  id: crypto.randomUUID(),
  x: design.width / 2,
  y: design.height / 2,
  width,
  height,
  rotation: 0,
  opacity: 1,
  hidden: false,
  locked: false,
});

export const DEFAULT_FILTERS = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  grayscale: 0,
};

export const DEFAULT_CROP = {
  cropShape: 'none',
  cropRadius: 12,
  cropTop: 0,
  cropRight: 0,
  cropBottom: 0,
  cropLeft: 0,
};

export function imageElement(design, asset) {
  const scale = Math.min((design.width * 0.8) / asset.width, (design.height * 0.8) / asset.height);
  return {
    ...base(design, asset.width * scale, asset.height * scale),
    type: 'image',
    assetId: asset.id,
    ...DEFAULT_FILTERS,
    ...DEFAULT_CROP,
  };
}

export function shapeElement(design, shape) {
  const size = Math.min(design.width, design.height) * 0.3;
  return { ...base(design, size, size), type: 'shape', shape, fill: '#6c4cf1' };
}

export function textElement(design) {
  const fontSize = Math.round(design.width / 14);
  return {
    ...base(design, design.width * 0.7, fontSize * 1.2), type: 'text', text: 'Your text here',
    fontFamily: 'Arial', fontSize, color: '#111111', bold: true, italic: false, align: 'center',
  };
}
