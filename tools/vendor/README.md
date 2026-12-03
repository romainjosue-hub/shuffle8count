# Bibliothèques embarquées (public/vendor)

- `mediabunny.js` : Mediabunny 1.66.5 (MPL-2.0), réduit aux fonctions utilisées (`mb-entry.js`), global `Mediabunny`.
- `mediabunny-aac-encoder.js` : @mediabunny/aac-encoder 1.66.5 (LGPL, FFmpeg en WASM), chargé seulement si le navigateur n'encode pas l'AAC.

Reconstruire :
```
npm i mediabunny@1.66.5 @mediabunny/aac-encoder@1.66.5 esbuild
npx esbuild tools/vendor/mb-entry.js --bundle --minify --format=iife --global-name=Mediabunny --target=safari15 --outfile=public/vendor/mediabunny.js
cp node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.min.js public/vendor/mediabunny-aac-encoder.js
```
Garder la même version pour les deux paquets.
