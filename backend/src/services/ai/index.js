// Every provider implements: generate({prompt, aspectRatio}), removeBackground(buffer), upscale(buffer).
// Each resolves to an image Buffer or throws. Add new providers here.
import { config } from '../../config.js';
import * as mock from './mock.js';
import * as stability from './stability.js';

export const ai = config.aiProvider === 'stability' ? stability : mock;
export const ASPECT_RATIOS = ['1:1', '16:9', '9:16', '2:3', '3:2', '4:5'];
