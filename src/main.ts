import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/anton/400.css';
import './style.css';
import { App } from './app';

// canvas text needs the web fonts loaded before the first HUD / glyph atlas draw
await Promise.all([
  document.fonts.load('400 12px "JetBrains Mono"'),
  document.fonts.load('700 12px "JetBrains Mono"'),
  document.fonts.load('400 12px Anton'),
]).catch(() => undefined);

// exposed for console debugging
(window as unknown as { app: App }).app = new App();
