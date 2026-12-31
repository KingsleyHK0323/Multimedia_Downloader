// OpenAI-Codex: build the website and its isolated desktop preview for GitHub Pages.
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { isolatedPreview } from './build/isolated-preview.ts';

export default defineConfig({
  base: '/Multimedia_Downloader/',
  plugins: [svelte(), isolatedPreview()],
  build: { outDir: 'dist', emptyOutDir: false },
});
