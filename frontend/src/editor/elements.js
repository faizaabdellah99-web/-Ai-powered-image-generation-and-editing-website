export const PRESETS = [
  { label: 'Instagram post', width: 1080, height: 1080 },
  { label: 'Instagram story', width: 1080, height: 1920 },
  { label: 'Poster', width: 1200, height: 1800 },
  { label: 'Presentation', width: 1920, height: 1080 },
  { label: 'Social banner', width: 1500, height: 500 },
];
export const FONTS = ['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS', 'Impact'];
export const SHAPES = ['rect', 'ellipse', 'triangle', 'star'];

export const blankDesign = (width = 1080, height = 1080) => ({
  id: null, name: 'Untitled design', width, height, background: '#ffffff', elements: [],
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

export function imageElement(design, asset) {
  const scale = Math.min((design.width * 0.8) / asset.width, (design.height * 0.8) / asset.height);
  return {
    ...base(design, asset.width * scale, asset.height * scale),
    type: 'image',
    assetId: asset.id,
    ...DEFAULT_FILTERS,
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
