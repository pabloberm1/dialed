import { describe, expect, it } from 'vitest';
import { imageError } from '../src/app/images';

describe('image upload messages', () => {
  it('names HEIC, non-images and unreadable files', () => {
    expect(imageError(new File([''], 'IMG_0001.HEIC', { type: 'image/heic' }))).toMatch(/HEIC/);
    expect(imageError(new File([''], 'IMG_0001.heic', { type: '' }))).toMatch(/HEIC/);
    expect(imageError(new File([''], 'notes.pdf', { type: 'application/pdf' }))).toMatch(/isn’t a picture/);
    expect(imageError(new File([''], 'fake.png', { type: 'image/png' }))).toMatch(/Couldn’t read/);
  });
});
