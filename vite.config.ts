import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  // Netlify serves the app at the domain root; GitHub Pages serves it
  // from /story-studio/. Use a dedicated mode for the Pages build.
  base: mode === "github-pages" ? "/story-studio/" : "/",
  plugins: [react()],
}));
