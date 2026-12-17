// AI provider: Pollinations.ai for text-to-image (free, no key needed),
// Poof API for background removal (requires POOF_API_KEY), sharp for upscaling.
import * as pollinations from './pollinations.js';

export const ai = pollinations;
export const ASPECT_RATIOS = ['1:1', '16:9', '9:16', '2:3', '3:2', '4:5'];
