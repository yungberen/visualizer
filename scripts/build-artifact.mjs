// Builds dist/artifact: the site as a claude.ai artifact.
// Camera and the output window cannot work in that sandbox. A microphone needs a capability
// that can block public sharing. So the page leaves all three out.
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const out = 'dist/artifact';
execSync(`npx vite build --base=./ --outDir ${out} --emptyOutDir`, { stdio: 'inherit' });
rmSync(`${out}/mediapipe`, { recursive: true, force: true });
for (const f of readdirSync(`${out}/assets`)) if (f.startsWith('worker-')) rmSync(`${out}/assets/${f}`);

let html = readFileSync(`${out}/index.html`, 'utf8');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`index.html changed, not found: ${from}`);
  html = html.replace(from, () => to);
};
swap(
  '<title>VISUALIZER</title>',
  `<title>Visualizer</title>
    <meta name="claude:search" content="Audio-reactive music visualizer with dozens of full-screen WebGL scenes: pinball, living tattoos, dividing cells, paintings, carpets and more. Pick the built-in demo beat or your own audio file, then switch scenes with the keyboard or the side panel, or let the automatic director cut to the beat. Turkish interface, dark look. Also: VJ tool, müzik görselleştirici.">
    <style>#start [data-src=input],fieldset:has(#camOn),#outWin{display:none}</style>`,
);
swap('<link rel="stylesheet" crossorigin', '<link rel="stylesheet"');
swap('Ses kaynağını seç. Kamerayı panelden açabilirsin.', 'Ses kaynağını seç.');
swap('<dt>C</dt><dd>Kamera</dd>', '');
swap(
  '</body>',
  `<script>
      {
        const sel = document.getElementById('audioSrc');
        new MutationObserver(() => sel.querySelectorAll('option[value^="in:"]').forEach((o) => o.remove())).observe(sel, { childList: true });
      }
    </script>
  </body>`,
);
writeFileSync(`${out}/index.html`, html);
