/**
 * Image preprocessing for OCR: denoise, normalize. Runs locally with Sharp.
 */
import sharp from 'sharp';

export async function preprocessForOcr(buffer: Buffer): Promise<Buffer> {
  // DISABLE preprocessing - use raw image for better OCR results
  // The aggressive preprocessing was destroying image quality
  return buffer;
}

export async function preprocessPageImages(buffers: Buffer[]): Promise<Buffer[]> {
  return Promise.all(buffers.map(preprocessForOcr));
}
