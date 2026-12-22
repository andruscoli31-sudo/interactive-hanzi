// GitHub Pages: 404.html uguale a index.html, così gli indirizzi interni si aprono anche al primo accesso.
import { copyFileSync, writeFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/404.html');
writeFileSync('dist/.nojekyll', '');
