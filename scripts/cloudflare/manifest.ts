export const assetPrefix = '/cloudflare-data';
export const pieceSize = 4 * 1024 * 1024;

export interface BinaryAsset {
  type: string;
  size: number;
  sha256: string;
  path: string;
  encoded?: Partial<Record<'br' | 'gzip', { path: string; size: number }>>;
}

export type Deployment = {
  binaries: Record<string, BinaryAsset>;
  manifests: Record<string, string>;
  unity: Record<
    string,
    { type: string; gzip: { path: string; size: number }; br?: { path: string; size: number } }
  >;
};
