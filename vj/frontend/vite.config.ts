import { defineConfig } from "vitest/config";
import glsl from "vite-plugin-glsl";

// NOTE: vite-plugin-glsl lets scenes/*.frag be imported as strings, e.g.
//   import frag from "./myscene.frag";
// This is not used yet in the Scaffold milestone but is wired up now so the
// Scenes milestone can start writing shaders without touching build config.
export default defineConfig({
  plugins: [glsl({ compress: false })],
  test: {
    environment: "node",
  },
});
