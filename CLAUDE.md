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
- `build.py` : assemble `public/index.html`. Toujours éditer `src/`, puis `python3 build.py`, puis commit.
- `public/` : ce qui est déployé (index.html, icônes iPhone, manifest).
- `tests/synthetic-beats.test.js` : `node tests/synthetic-beats.test.js` (pistes synthétiques 118–140 BPM).

## Fonctionnement actuel (v2.3)
- Lecture : `<video>` caché, rendu image par image dans un `<canvas>` 720×1280 (vidéo + bandeau de comptage en bas, pastilles L/R en miroir). Son : `preservesPitch`, routé par `AudioContext.createMediaElementSource`.
- Son pour l'analyse : `decodeAudioData` → sinon extraction maison (`demux.js`) → sinon WebCodecs → sinon « Analyze by listening » (ScriptProcessor pendant une lecture).
- Vidéos déjà ralenties : le son ne distingue pas 112 BPM de la même musique à 50 % (56). `motionScan()` fait défiler la vidéo à 4× sans son (36 s max) et mesure la périodicité des mouvements ; si le mouvement revient tous les 2 temps, `halveTempo()`.
- Export : `MediaRecorder` sur `canvas.captureStream(30)` + piste audio, en rejouant la vidéo en temps réel. Enregistrement via `claude.use('downloads')` dans Claude, partage natif iOS (« Enregistrer la vidéo ») sur le site.

## Problèmes signalés par Romain (3 déc. 2026), à corriger en priorité
1. **Son désynchronisé** en lecture et surtout à l'export. Mesuré sur un export : 30,4 s pour une source de 29,7 s, son décalé d'environ 0,5 s, fin de phrase musicale coupée.
2. **Le comptage se décale** après pause/lecture, déplacement dans la vidéo ou changement de vitesse (latence audio du graphe Web Audio non compensée ? temps vidéo vs temps audio ?).
3. **Export bloqué à 100 %** sur iPhone : la vidéo n'est jamais produite (probablement `MediaRecorder` qui ne déclenche pas `onstop`, ou `playUntil` jamais résolu en fin de vidéo).
4. **Romain veut un export sans rejouer la vidéo** : rendu hors temps réel (WebCodecs `VideoEncoder` + muxer MP4 type mediabunny/mp4-muxer, son ralenti calculé hors ligne avec un WSOLA sans changer la hauteur).
5. **Pendant « Finding the beat… »** : les commandes de lecture bougent (barre de lecture, bouton pause visibles pendant le défilement 4×). Masquer ou figer les commandes pendant le chargement.
6. **Micro-pause** à la fin de la barre de chargement, qui donne l'impression d'un échec. Lisser la progression jusqu'à la fin réelle.
7. **Sélecteur de photos iOS** parfois long à rendre la main (à vérifier : conversion iOS, attribut `accept`).
8. Fluidité générale : boutons, changement de vitesse et déplacement doivent être instantanés et stables.

## Vidéos de test
Romain a fourni des vidéos (Dynamite de BTS à 100 % et à 50 %, captures d'écran de réels déjà ralentis à ~86 BPM). Lui demander de les renvoyer dans le nouveau chat : elles ne sont pas dans le dépôt.
Résultats attendus : Dynamite original ≈ 112 BPM, version 50 % ≈ 56 BPM, réels ralentis ≈ 85–86 BPM, piste test 128 BPM.

## Préférences de Romain
- Interface type app Apple : épurée, très peu de texte, noir, accent orange `#ff9f0a`, polices système (SF Pro / SF Rounded).
- Accueil : logo (cercle de 8 points, le premier orange, sans fond), « 8-Count », « Mirror, slow down, count the beats. », bouton « Choose video ».
- Lecteur : en haut « ‹ New video » / BPM / « Export » ; en bas Miroir, Lecture (au centre), Set 1 ; barre de vitesses 50–100 % avec 100 % par défaut.
- Il n'aime pas : les menus de réglages, les textes explicatifs, les boutons inutiles.
