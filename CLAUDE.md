# 8-Count (shuffle8count)

Outil web pour apprendre une chorégraphie à partir d'une vidéo : miroir, vitesse 50–100 %, chiffres 1 à 8 sur les temps, export vidéo. Tout tourne dans le navigateur (aucun serveur). Utilisateur principal : Romain, sur iPhone (Safari et app installée sur l'écran d'accueil). Interface en anglais, échanges avec Romain en français.

## Déploiement
- Site : https://shuffle8count.cosyshuffle.workers.dev (Cloudflare Worker à assets statiques, nom `shuffle8count`).
- Cloudflare Workers Builds est relié à ce dépôt : chaque push sur `main` déploie `public/` (via `wrangler.jsonc`, `npx wrangler deploy`). Ne pas renommer le Worker ni le `name` du wrangler.
- Le projet Cloudflare `the-greatest-noel` (calendrier de l'Avent) est sans rapport : ne jamais y toucher.

## Structure
- `src/page.src.html` : interface (HTML, CSS, script de l'app). Contient les marqueurs `/*ANALYSIS*/` et `/*DEMUX*/`.
- `src/analysis.js` : détection du tempo et des temps (enveloppe d'attaques par FFT, autocorrélation, peigne, recalage par moindres carrés, choix parmi les multiples ×2, ÷2, ×3/2…, moitié au-delà de 160 BPM).
- `src/demux.js` : extraction de la piste AAC/MP3 d'un MP4/MOV (y compris fragmenté) vers ADTS, pour Safari qui ne décode pas le son d'un fichier vidéo.
- `src/stretch.js` : ralenti du son sans changer la hauteur (WSOLA), hors ligne, pour l'export. Durée exacte n/r, calage ±20 ms.
- `public/vendor/` : Mediabunny (lecture MP4/MOV, décodage et encodage WebCodecs, écriture MP4) et son encodeur AAC de secours. Chargés à la demande. Recette dans `tools/vendor/README.md`.
- `build.py` : assemble `public/index.html` (marqueurs `/*ANALYSIS*/`, `/*DEMUX*/`, `/*STRETCH*/`). Toujours éditer `src/`, puis `python3 build.py`, puis commit.
- `public/` : ce qui est déployé (index.html, icônes iPhone, manifest).
- `tests/synthetic-beats.test.js` (pistes synthétiques 118–140 BPM) et `tests/stretch.test.js` (ralenti du son) : `node tests/<fichier>`.

## Fonctionnement actuel (v2.4, 3 déc. 2026)
- Lecture : `<video>` caché, rendu dans un `<canvas>` 720×1280 (vidéo + bandeau de comptage, pastilles L/R en miroir). Le son est joué par la vidéo elle-même (`preservesPitch`), sans Web Audio : le navigateur le garde calé sur l'image, écouteurs Bluetooth compris.
- Horloge du compte : `shownTime()` = `mediaTime` de l'image affichée (`requestVideoFrameCallback`), sinon `currentTime`. Le chiffre suit l'image, donc aussi le son.
- Web Audio (`ensureAudio`) n'est branché que pour « Analyze by listening » et l'export de secours. Une fois branché, il l'est jusqu'au rechargement de la page.
- Chargement : `setBusy(true)` cache barre de lecture et boutons ; barre de progression continue (`setLoading(p, cap)` + `tickLoading`), fondu à la fin (`finishLoading`).
- Son pour l'analyse : Mediabunny (`decodeFullMB`, horodatages exacts) → `decodeAudioData` → extraction maison (`demux.js`) → WebCodecs brut → « Analyze by listening ». Le son complet (2 canaux, fréquence d'origine) est gardé dans `S.pcm` pour l'export.
- Vidéos déjà ralenties : `motionScanDecode()` décode les images hors lecture (Mediabunny, 15 images/s sur 36 s max) et mesure la périodicité des mouvements ; repli `motionScanPlay()` (lecture muette 4× sous l'écran de chargement).
- Export (`exportOffline`) : hors temps réel. Image de sortie i (à i/30 s) = image source à i/30·r, dessinée par `drawSceneTo` ; son = `stretchAudio(S.pcm, r)`, durée exacte durée/r ; H.264 3,5 Mb/s + AAC 160 kb/s, MP4. L'écran montre les images au fur et à mesure. Repli : images obtenues par `seek` si le décodeur ne lit pas la vidéo ; `exportRealtime` (ancien `MediaRecorder`) si pas de `VideoEncoder`.
- Enregistrement via `claude.use('downloads')` dans Claude, partage natif iOS (« Enregistrer la vidéo ») sur le site.

## Vérifié le 3 déc. 2026 (Chrome sans écran, vidéos de Romain)
- Export 100 % : son identique à la source (décalage 0 ms), durée exacte. Export 50 % : durée exactement ×2, son calé.
- BPM identiques à la v2.3 sur les 5 vidéos de test.
- Pas encore vérifié sur iPhone : vitesse de l'export, décodage HEVC par WebCodecs, encodeur AAC (natif Safari 26 ou WASM).

## Problèmes signalés par Romain (3 déc. 2026)
1. ~~Son désynchronisé à l'export~~ : export hors temps réel (v2.4). L'ancien export perdait ~0,5 s au début.
2. Comptage qui se décale : horloge = image affichée, son natif (v2.4). À confirmer sur iPhone.
3. ~~Export bloqué à 100 %~~ : nouvel export ; l'ancien a maintenant des délais de garde.
4. ~~Export sans rejouer la vidéo~~ (v2.4).
5. ~~Commandes qui bougent pendant « Finding the beat… »~~ (v2.4).
6. ~~Micro-pause en fin de chargement~~ (v2.4).
7. Sélecteur de photos iOS lent : c'est iOS qui prépare (convertit) la vidéo avant de la donner à la page, rien de réglable côté site de façon fiable.
8. Fluidité : vitesse instantanée (plus de reconstruction des boutons). Reste à juger sur iPhone.
9. À surveiller : l'export à 100 % de Dynamite (fichier `…_shuffle_100.mp4`) est lu à 56 BPM au lieu de 112 (le bandeau de comptage incrusté trompe l'analyse des mouvements) ; même résultat en v2.3.

## Vidéos de test
Romain a fourni des vidéos (Dynamite de BTS à 100 % et à 50 %, captures d'écran de réels déjà ralentis à ~86 BPM, un export v2.3). Lui demander de les renvoyer dans le nouveau chat : elles ne sont pas dans le dépôt. Les captures iPhone sont en HEVC : Chrome sous Linux ne les affiche pas (image noire), c'est normal.
Résultats attendus : Dynamite original ≈ 112 BPM, version 50 % ≈ 56 BPM, réels ralentis ≈ 85–86 BPM, piste test 128 BPM.

## Préférences de Romain
- Interface type app Apple : épurée, très peu de texte, noir, accent orange `#ff9f0a`, polices système (SF Pro / SF Rounded).
- Accueil : logo (cercle de 8 points, le premier orange, sans fond), « 8-Count », « Mirror, slow down, count the beats. », bouton « Choose video ».
- Lecteur : en haut « ‹ New video » / BPM / « Export » ; en bas Miroir, Lecture (au centre), Set 1 ; barre de vitesses 50–100 % avec 100 % par défaut.
- Il n'aime pas : les menus de réglages, les textes explicatifs, les boutons inutiles.
