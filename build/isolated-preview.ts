// OpenAI-Codex: bundle the desktop preview as a self-contained, opaque-origin document.
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';

const virtualId = 'virtual:isolated-preview';
const resolvedId = '\0' + virtualId;

function watchTree(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? watchTree(path) : [path];
  });
}

export function isolatedPreview(): Plugin {
  let root = process.cwd();
  return {
    name: 'isolated-desktop-preview',
    configResolved(config) { root = config.root; },
    resolveId(id) { if (id === virtualId) return resolvedId; },
    async load(id) {
      if (id !== resolvedId) return;
      for (const file of watchTree(resolve(root, 'preview'))) this.addWatchFile(file);
      const result = await build({
        configFile: false,
        root,
        base: './',
        publicDir: false,
        plugins: [svelte(), tailwindcss()],
        define: { __APP_VERSION__: JSON.stringify('4.3.31') },
        build: {
          write: false,
          emptyOutDir: false,
          target: 'es2021',
          modulePreload: false,
          cssCodeSplit: false,
          assetsInlineLimit: Number.MAX_SAFE_INTEGER,
          rollupOptions: {
            input: resolve(root, 'preview/frontend/src/main.ts'),
            output: { codeSplitting: false },
          },
        },
      });
      if (!('output' in result)) throw new Error('Unexpected preview build result');
      const scripts = result.output.filter((item) => item.type === 'chunk');
      const assets = result.output.filter((item) => item.type === 'asset');
      if (scripts.length !== 1 || assets.some((item) => !item.fileName.endsWith('.css'))) {
        throw new Error('Preview must contain one script and inlineable CSS only');
      }
      // Block navigation and file drops even when browser defaults would handle them.
      const guard = `document.addEventListener('click',e=>{if(e.target instanceof Element && e.target.closest('a[href]'))e.preventDefault()},true);document.addEventListener('submit',e=>e.preventDefault(),true);for(const name of ['dragover','drop'])document.addEventListener(name,e=>e.preventDefault(),true);document.addEventListener('paste',e=>{if(e.clipboardData?.files.length)e.preventDefault()},true);`;
      const script = (guard + '\n' + scripts[0].code).replace(/<\/script/gi, '<\\/script');
      const css = assets.map((item) => typeof item.source === 'string' ? item.source : Buffer.from(item.source).toString('utf8')).join('\n').replace(/<\/style/gi, '<\\/style');
      const hash = createHash('sha256').update(script).digest('base64');
      const csp = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'`;
      const html = `<!doctype html><html lang="en"><head><title>Multimedia Downloader — Interactive preview</title><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${css}</style></head><body><div id="app"></div><script type="module">${script}</script></body></html>`;
      return `export default ${JSON.stringify(html)}`;
    },
  };
}
