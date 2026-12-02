import { describe, expect, it } from 'vitest';
import { PRIVATE_FILE_RE, USER_FACE_RE, privateFileFromUrl, privateFileKey, readFileUpload, sniffFile } from './files';

const WS = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('private files', () => {
  it('knows JPEG, PNG and PDF by their bytes, nothing else', () => {
    expect(sniffFile(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toEqual({ mime: 'application/pdf', ext: 'pdf' });
    expect(sniffFile(new TextEncoder().encode('<svg></svg>'))).toBeNull();
    expect(sniffFile(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull();
  });

  it('serves only its own shape of path, and says whose it is', () => {
    const path = `ws/${WS}/receipt/0123456789abcdef0123456789abcdef.jpg`;
    expect(privateFileKey(path)).toEqual({ key: `private/${path}`, workspaceId: WS });
    expect(PRIVATE_FILE_RE.test(`ws/${WS}/logo/0123456789abcdef0123456789abcdef.jpg`)).toBe(false);
    expect(privateFileKey(`ws/${WS}/receipt/../../public/x.jpg`)).toBeNull();
    expect(privateFileKey(`ws/${WS}/ticket/0123456789abcdef0123456789abcdef.pdf`)?.workspaceId).toBe(WS);
  });

  it('reads the app path back to its key, use and space, and nothing else', () => {
    const url = `/api/files/ws/${WS}/receipt/0123456789abcdef0123456789abcdef.jpg`;
    expect(privateFileFromUrl(url)).toEqual({ key: `private/ws/${WS}/receipt/0123456789abcdef0123456789abcdef.jpg`, workspaceId: WS, use: 'receipt' });
    expect(privateFileFromUrl('https://example.org/x.jpg')).toBeNull();
    expect(privateFileFromUrl(null)).toBeNull();
  });

  it('a face (ADR-327) is a small JPEG, in a space or in your own folder', async () => {
    const jpeg = (side: number) =>
      new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, side >> 8, side & 0xff, side >> 8, side & 0xff, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0, 0, 0, 1, 0]);
    const up = (bytes: Uint8Array<ArrayBuffer>) => readFileUpload(new Request('https://x.test', { method: 'POST', body: bytes }), 'face');
    expect(await up(jpeg(256))).toBeInstanceOf(Uint8Array);
    expect(await up(jpeg(2048))).toBe('unsupported');
    expect(await up(png)).toBe('unsupported');
    expect(privateFileKey(`ws/${WS}/face/0123456789abcdef0123456789abcdef.jpg`)?.workspaceId).toBe(WS);
    expect(USER_FACE_RE.test(`u/${WS}/face/0123456789abcdef0123456789abcdef.jpg`)).toBe(true);
    expect(USER_FACE_RE.test(`u/${WS}/receipt/0123456789abcdef0123456789abcdef.jpg`)).toBe(false);
    expect(USER_FACE_RE.test(`u/${WS}/face/0123456789abcdef0123456789abcdef.png`)).toBe(false);
  });
});
