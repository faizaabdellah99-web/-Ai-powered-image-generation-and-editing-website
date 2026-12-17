// Local-disk file storage. Swap these three functions for S3/GridFS in production.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';

const fullPath = (key) => path.join(config.uploadDir, path.basename(key));

export async function saveFile(buffer, mimeType) {
  await fs.mkdir(config.uploadDir, { recursive: true });
  const key = `${crypto.randomUUID()}.${mimeType.split('/')[1]}`;
  await fs.writeFile(fullPath(key), buffer);
  return key;
}

export const readFile = (key) => fs.readFile(fullPath(key));
export const deleteFile = (key) => fs.rm(fullPath(key), { force: true });
