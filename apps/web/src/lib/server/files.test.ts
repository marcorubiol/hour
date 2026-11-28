import { describe, expect, it } from 'vitest';
import { PRIVATE_FILE_RE, privateFileFromUrl, privateFileKey, sniffFile } from './files';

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
});
