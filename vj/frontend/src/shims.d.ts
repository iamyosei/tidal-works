/**
 * Ambient module declaration for `.frag` imports (vite-plugin-glsl, wired up
 * in vite.config.ts, turns `import frag from "./scene.frag"` into the
 * shader's source text at build/dev time). Declared locally rather than
 * relying on vite-plugin-glsl's own `ext.d.ts` so this doesn't depend on
 * that package's internal file layout being reachable from tsconfig's
 * `include`.
 */
declare module "*.frag" {
  const source: string;
  export default source;
}
