// Providers: Pollinations.ai (image generation), local rembg (cut-outs), sharp (2x upscale).
import * as pollinations from './pollinations.js';

export const ai = pollinations;
export const ASPECT_RATIOS = ['1:1', '16:9', '9:16', '2:3', '3:2', '4:5'];
