export interface PrecacheManifest {
  version: string;
  assets: string[];
  totalBytes: number;
}

export interface PrecacheConfig {
  version: string;
  buildId: string;
  assets: string[];
}

export function buildPrecacheManifest(outDir: string): PrecacheManifest;
export function injectPrecacheConfig(swSource: string, config: PrecacheConfig): string;
export function swPrecachePlugin(options: { buildId: string }): {
  name: string;
  apply: "build";
  configResolved(config: { root: string; build: { outDir: string } }): void;
  closeBundle(): void;
};
