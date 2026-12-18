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

## Fonctionnement actuel (v2.18, 18 déc. 2026)
- Aide depuis le lecteur (v2.18) : « How it works » en bas du menu du BPM (`#bpmHelp`), ouvre `#helpSheet`.
- Export, vitesses (v2.18) : on comprenait mal qu'on pouvait en cocher plusieurs. Titre « Speeds · pick one or more », pastilles séparées sur 2 lignes (`.pills`) avec coche et contour orange quand cochées, au lieu d'un sélecteur segmenté.
- Son au déplacement, secours (v2.17) : sur iPhone le contexte Web Audio peut rester interrompu après une lecture de la vidéo (signalé par Romain sur « Santa Tell Me » tutoriel 0,7x). Si `SCRUB.ac.state !== 'running'`, `scrubSoundVideo()` joue le morceau avec la vidéo elle-même (lecture 110 ms, au plus ~7/s, `S.internalPlay`), puis la remet à l'endroit visé ; au relâché, la vidéo est remise en pause à la position du doigt. Débridage aussi au `touchend` de l'onde. Limitation par `performance.now()` (l'horloge audio ne bouge plus quand le contexte est coupé).
- Pastilles L/R (v2.17, choix de Romain) : en haut de la vidéo, à 17 % de sa hauteur (`drawLR`), au lieu d'en bas.
- Rotation (v2.17) : après paysage → portrait, iPhone laissait la page décalée/zoomée (touchers à côté des boutons). `afterRotate()` (sur `orientationchange` et `resize`) remet le défilement à 0 et redessine canvas, bandeau et onde ; viewport `maximum-scale=1` ; `body { position: fixed; inset: 0 }` ; manifest `"orientation": "portrait"` pour l'app de l'écran d'accueil.
- Vidéo « Santa Tell Me » (tutoriel 0,7x, 25,7 s) : l'app lit 148 BPM ; l'autocorrélation donne 74 (pulsation la plus forte) puis 148. Si Romain trouve que ça compte 2× trop vite : Half (74), gardé ensuite par les réglages de la vidéo.
- Réglages gardés par vidéo (v2.16) : localStorage `8count.videos`, clé = nom|taille|durée×10 (`videoKey`). On garde T, 1er temps, instant du 1, `manual`, `amps`, vitesse, miroir (60 vidéos max). Sauvegarde automatique toutes les secondes si quelque chose a changé (`saveSettings`). Au rechargement d'une vidéo connue : son décodé (pour l'onde et l'export) mais analyse du tempo et des mouvements sautée (`applySettings`), toast « Settings restored ». `S.A` reste vide dans ce cas (Half/Double ne recale pas).
- Export à plusieurs vitesses (v2.16, choix de Romain : une vidéo par vitesse) : rangée « Speeds » dans `#exSetup` (`S.exSpeeds`, au moins une), « Export N videos » ; les vidéos sont faites l'une après l'autre (`doExport`), `S.results` ; « Save N Videos » les partage toutes d'un coup sur iPhone (`navigator.share({files})`).
- Onde discrète (v2.15, choix laissé à Claude par Romain) : au repos, barres grises et à 60 % de hauteur ; blanches et pleine hauteur pendant qu'on la touche (`scrubbing`). Pour que les 8 points restent le repère principal.
- Moitié de tempo par le mouvement (v2.14) : `motionSaysHalf` exige aussi `a2 > 0.25`. Mesures a2 : NSYNC 0,5x 0,33 (diviser) ; danseurs 112 BPM 0,21 et vidéo du 12 déc. 0,18 (garder).
- Tempo (v2.14) : dans `analyseSignal`, un multiple qui n'est pas une octave (×3/4, ×4/3, ×2/3, ×3/2) doit faire 1,2× mieux que le meilleur (au lieu de 1,04×). Cas réel : vidéo de Romain « ScreenRecording_12-12-2026_00-33-29 » (musique syncopée, 105 BPM) lue 140 BPM.
- Première image (v2.14) : iPhone n'affiche rien avant une 1re lecture ; `makePoster()` décode la 1re image avec Mediabunny et le canvas la montre tant que la vidéo n'a jamais été lue et reste au début (`S.poster`, `S.sawFrame`).
- Son au déplacement (v2.14) : `unlockAudio()` débloque le contexte audio au premier `touchend` / `click` (iOS refuse sur `pointerdown`), donc le son marche dès la 1re fois, sans passer par Lecture.
- Onde (v2.14) : gestes faits à la main sur `#wavebox` (le range est caché). Toucher = aller à cet endroit ; glisser = déplacer ; doigt à 50 / 110 / 170 px sous l'onde = vitesse ½ / ¼ / fine, avec l'étiquette iOS (« Half-speed scrubbing »…). Met en pause pendant le geste et relance si ça jouait.
- Aide (v2.14) : le doigt animé est retiré (jugé pas clair). À la place, les 3 premières fois après Set 1, les petits points pulsent en orange ~3,5 s (`S.ampPulse`). Feuille « How it works » (`#helpSheet`), ouverte depuis « Help » en bas de l'accueil ; après une mise à jour elle s'ouvre seule une fois en « What's new », avec une étiquette New sur les lignes dont `data-since` est plus récent que la dernière version vue (`8count.seen`). À chaque nouvelle fonction : ajouter / mettre à jour une ligne `.hitem` avec `data-since`.
- Export (v2.14) : « Bottom / Center / Both » (`S.countPos`, `8count.pos`). Le chiffre du centre est net sur le temps puis s'efface vers 6 % en ~0,25 s ; l'intro (avant le 1) s'affiche aussi, plus pâle.
- Choix de Romain sur les maquettes (page Design « 8-Count v2.12 – pistes d'interface ») : lecteur A, aide C, export A en plus petit.
- Barre de lecture en forme d'onde (v2.13) : canvas `#wave` sous le `<input type=range>` rendu invisible (toute la logique du curseur est gardée). Barres = RMS de `S.pcm` (`wavePeaks`), partie jouée en blanc, tête de lecture orange (`drawWave`, appelé depuis `updateUI`). Temps en dessous. Contrôles un peu resserrés.
- Export (v2.13) : la fenêtre s'ouvre sur le choix de la position des chiffres (`#exSetup`) puis « Export video ». Center : vidéo seule (W×(H−B), sans bandeau), chiffre au milieu (12 % du petit côté, ombre, & et 1 en orange, `drawCenterCount`). Both : bandeau + chiffre au milieu. L'export de secours en temps réel ignore ce choix.
- Bandeau large à l'écran (v2.12) : canvas `#bandcv` posé sur le bas de `#stagebox`, toute la largeur, même échelle que la vidéo (`layoutWideBand`, `drawWideBand` redessine `drawBand` avec `W` = largeur de l'écran). Les & se touchent sur ce bandeau (`ampTap` au clic). L'export garde le bandeau du canvas (largeur de la vidéo).
- Contretemps marqués (v2.11) : petits points entre les 8 points du bandeau ; toucher (sans glisser) un petit point marque / démarque le « & » de ce temps pour le 8 affiché (`ampTap`). Les marques sont des instants (`S.amps`, temps + T/2), donc elles restent en place si le 1 ou le tempo changent. Sur un & marqué, grand « & » orange avec l'éclat (`onAmp`). Pas de « & » affiché ailleurs (refusé par Romain). Effacées au chargement d'une nouvelle vidéo.
- Bandeau : plus de libellé « 8-COUNT » (refusé par Romain), juste « #n ».
- BPM : petite flèche ⌄ sur la pastille ; le toucher ouvre un menu « Half / Double » avec le tempo obtenu (`#bpmMenu`).
- Son au déplacement (v2.10) : barre de lecture et glisser sur la vidéo jouent un morceau de 90 ms du son à la position (`scrubSound`, au plus ~22/s), vidéo en pause uniquement. `AudioContext` séparé, créé au premier toucher (`scrubPrime`), `navigator.audioSession.type = 'playback'` pour le mode silencieux. Utilise `S.pcm` : rien si le son n'a pas pu être décodé.
- Numéro de version : `APP_VERSION` dans `src/page.src.html`, affiché en petit en bas de l'accueil. L'incrémenter à chaque publication.
- Accueil : le point orange du logo suit le compte du bandeau de démo (`tickHome`).
- Chiffre du compte : éclat sur le temps (agrandi + opaque) puis s'estompe vers 35 % en ~0,2 s de temps réel (`beatGlow`), pour voir où tombe le temps même à 56 BPM.
- Lecture : `<video>` caché, rendu dans un `<canvas>` 720×1280 (vidéo + bandeau de comptage, pastilles L/R en miroir). Le son est joué par la vidéo elle-même (`preservesPitch`), sans Web Audio : le navigateur le garde calé sur l'image, écouteurs Bluetooth compris.
- Horloge du compte : `shownTime(now)` = `mediaTime` de la dernière image (`requestVideoFrameCallback`) + temps écoulé depuis son affichage + une image de retard du canvas (`CANVAS_LAG`), sinon `currentTime`. Le chiffre change au moment exact du temps (calé sur le son), pas à l'image suivante.
- Lecture seulement à la demande : `userPlay()` ; un écouteur `play` coupe toute lecture non demandée (iOS relançait la vidéo seule après l'analyse).
- Set 1 (v2.9, demande de Romain) : le 1 se pose au moment exact du toucher, jamais recalé sur la musique (contretemps forts : l'analyse ne peut pas savoir). En pause : image affichée ; en lecture : instant du doigt posé (`pointerdown`). Le tempo trouvé est gardé, la grille suit (`S.manual`, conservé par le bouton BPM). À l'arrêt, `pausedTime()` affiche le chiffre d'un temps situé à moins de 70 ms.
- Glisser le doigt horizontalement sur la vidéo : image par image (14 px = 1/30 s), met en pause.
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
9. À surveiller : un export de l'app (bandeau incrusté) relu dans l'app peut tomber à la moitié du tempo.
10. (v2.5) Vidéo de danseurs à 100 % (14,6 s, 112 BPM) affichée 56 : en shuffle les pieds alternent, donc le mouvement revient tous les 2 temps comme dans une vidéo ralentie. `motionSaysHalf` exige maintenant aussi qu'il n'y ait pas de mouvement au demi-temps (`ah < 0.05`). Mesures (a½ / a1 / a2) : danseurs 0,14 / 0,08 / 0,21 (garder) ; NSYNC 0,5x −0,16 / 0,08 / 0,33 (diviser).
11. (v2.5) Vidéo qui se lançait seule avec le son après « Finding the beat » : bloqué par `userPlay()`. Cause exacte sur iOS non identifiée.
13. (v2.6) « Le 1 se met un peu à côté » : avant, Set 1 ramenait le 1 sur la grille du son et faisait sauter la vidéo sur ce temps. Maintenant, à l'arrêt, c'est l'image choisie qui fait foi.
14. (v2.7) Romain trouvait le 1 « pas parfaitement calé » avec la v2.6 (1 posé sur l'image, donc grille décalée de la musique jusqu'à ±33 ms et plus). Retour au calage sur la musique, sans bouger la vidéo.
15. (v2.8) La vidéo tournait encore pendant « Finding the beat ». Pendant le chargement la vidéo reste muette et seules les lectures internes (`S.internalPlay` : première image, analyse 4× de secours) sont permises ; écouteurs `play` et `playing`.
16. (v2.9) Danseur « running man » retiré (jugé mal fait). Set 1 entièrement manuel (voir plus haut).
17. (v2.10) Danseur de chargement retenté dans le chat (aperçu) et refusé par Romain (« c'est nul ») : ne pas le remettre sans demande.
12. Calage mesuré : la grille du son tombe à 5–20 ms des attaques (avant elles) sur NSYNC et sur la vidéo des danseurs.

## Vidéos de test
Romain a fourni des vidéos (`ScreenRecording_12-03-2026_00-07-39_1.mov` = « I Want You Back » NSYNC en 0,5x, 29,7 s, attendu 56 BPM ; vidéo de deux danseurs 14,6 s à 100 %, attendu 112 BPM ; Dynamite de BTS, captures d'écran de réels déjà ralentis à ~86 BPM, un export v2.3). Lui demander de les renvoyer dans le nouveau chat : elles ne sont pas dans le dépôt. Les captures iPhone sont en HEVC : Chrome sous Linux ne les affiche pas (image noire), c'est normal.
Résultats attendus : NSYNC 0,5x ≈ 56 BPM, danseurs ≈ 112 BPM, réels ralentis ≈ 85–86 BPM, piste test 128 BPM.

## Préférences de Romain
- Interface type app Apple : épurée, très peu de texte, noir, accent orange `#ff9f0a`, polices système (SF Pro / SF Rounded).
- Accueil : logo (cercle de 8 points, le premier orange, sans fond), « 8-Count », « Mirror, slow down, count the beats. », bouton « Choose video ».
- Lecteur : en haut « ‹ New video » / BPM / « Export » ; en bas Miroir, Lecture (au centre), Set 1 ; barre de vitesses 50–100 % avec 100 % par défaut.
- Il n'aime pas : les menus de réglages, les textes explicatifs, les boutons inutiles.
