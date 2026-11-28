# Plan : ce qu'il reste pour atteindre le niveau de Claude Code

Analyse du dépôt du 28 novembre 2026 (`main`, version 1.0.3). Coche les cases au fur et à mesure (`- [x]`).

Légende : **P0** urgent, **P1** prioritaire, **P2** utile, **P3** plus tard. Effort : **S** (moins d'une demi-journée), **M** (1 à 3 jours), **L** (une semaine ou plus).

---

## 0. État actuel (vérifié dans le code)

| Constat | Où | Conséquence |
|---|---|---|
| L'API n'accepte que 6 outils client, dans un ordre fixe | `tools/registry.js` (`CLIENT_TOOLS`), `docs/sdkapi.md` l.237 | Toute nouvelle capacité passe par une **commande virtuelle** dans `run_command` (`mcp-call`, `todo`, `bg-run`, `tmp`) |
| L'API ne renvoie pas les tokens | `core/chat.js` (`reportUsage`), `BENCH-RESULTS.md` | Le coût est estimé (caractères / 3,5) : pas de vrai suivi du budget |
| Sortie d'une commande : 16 000 caractères (6 000 + journal complet depuis 5.1) ; résultat : 40 000 ; envoi : 120 000 | `command/output.js`, `core/chat.js` | Une seule grosse sortie (lint, suite de tests) coûte plus que toutes les autres optimisations réunies (banc du 18/11) |
| Hooks : seulement `PostToolUse` | `core/hooks.js` (`EVENTS`) | Pas de `PreToolUse`, `UserPromptSubmit`, `Stop`, `SessionStart` |
| Sous-agents : moteur et affichage retirés | | Plus de code mort côté interface |
| `src/tools/web/` est vide | | Pas de lecture de page web (seule la recherche web du chat existe, `/web on`) |
| Images MCP : 4 par message, jointes aux résultats du même tour (GUI et TUI) ; audio ignoré | `mcp/images.js` | Elle n'« entend » jamais un son |
| `read_file` : 1 Mo sur disque, 30 000 caractères renvoyés ; `write_file` : 512 Ko | `config.js` | Les fichiers de place Roblox (`.rbxlx`) et les binaires (`.rbxm`, `.png`, `.ogg`) ne sont pas exploitables directement |
| 903 tests, 901 réussis, 2 ignorés, ≈ 70 s | `npm test` | Base solide, mais lente pour une boucle de travail rapide |
| CI : Ubuntu + Windows, Node 22, `npm test` seulement | `.github/workflows/ci.yml` | Pas de lint, pas de build GUI, pas de couverture |

---

## 1. P0 : à régler tout de suite

- [x] **Committer ou ranger le travail en cours** (S) : 33 fichiers modifiés, 3 plans supprimés (`PLAN-ARCHITECTURE.md`, `PLAN-MCP-LOCAL.md`, `TASK-MCP-IMAGES.md`), et `mcp-servers/`, `assets/logo.ico`, `scripts/lancer-dev.bat`, 2 tests non suivis. Découper en commits `prefixe: description`. **Fait :** 4 commits thématiques (fix api, feat mcp, feat dossiers gui, docs plans).
- [x] **Supprimer le code mort des sous-agents** ou le brancher (voir 5.4) (S). **Fait :** affichage retiré (le moteur delegate avait été retiré volontairement) ; Échap interrompt maintenant la tâche.
- [x] **Corriger les docs périmées** (S) : `docs/tools.md` et `CHANGELOG.md` citent `delegate.js`, `todo-write.js`, `client-tools.md` et la branche `dev` ; le CHANGELOG annonce 1.0.0 alors que `package.json` est en 1.0.3 ; aucun tag git. **Fait :** en-tête du CHANGELOG (tag v1.0.0, version 1.0.3), section non publiée ajoutée ; docs/tools.md était déjà juste.
- [x] **Remplir `BUGS.md`** avec un format exploitable (symptôme, reproduction, attendu, statut). Les 2 lignes actuelles ne sont pas actionnables. **Fait :** sans objet, le fichier n'existe plus ; les bugs restants sont dans ce plan.
- [x] **Compléter la section « À éviter » de `FRSTCLI.md`** (ex. « ne pas lancer toute la suite de tests si un test ciblé suffit », « ne pas lancer check-indent sur tout le dépôt »). **Fait :** commandes ciblées et 4 pièges réels (tests complets, check-indent global, find de Git, node -e).

---

## 2. Jeux : scripts, assets, sons (Roblox en priorité)

### 2.1 Scripts Luau

- [x] **Préréglage « projet Roblox »** détecté automatiquement (M) : présence de `default.project.json`, `wally.toml`, `selene.toml`, `.luaurc`, `aftman.toml`/`rokit.toml`. Le contexte court (`project/short-context.js`) indique alors : outils installés, structure Rojo (arbre `ReplicatedStorage`/`ServerScriptService`…), commande de vérification. **Fait :** fait : ligne « Roblox » du contexte court (marqueurs, arbre Rojo, selene/stylua sur les racines Rojo). Les outils installés ne sont pas détectés (aucune commande lancée) : rôle de `/doctor`.
- [x] **Hooks Luau prêts à l'emploi** (S) : modèle de `.frst/settings.json` avec `selene {file}`, `stylua --check {file}` et `luau-lsp analyze` en `PostToolUse` sur `*.luau`/`*.lua`. Commande `/init roblox` qui l'écrit avec `FRSTCLI.md`. **Fait :** fait : `/init roblox` (`initRobloxSettings` dans `project/instructions.js`) écrit FRSTCLI.md avec une section Roblox et `.frst/settings.json` avec selene et `stylua --check` sur `*.{luau,lua}`, sans écraser un fichier existant. `luau-lsp analyze` écarté : sans `--definitions` ni sourcemap, il signale les globales Roblox comme inconnues
- [x] **Résumé des sorties Luau** (S) : dans `command/output.js`, regrouper les diagnostics selene/luau-lsp par fichier et par règle (« 42 × unused_variable ») au lieu de 400 lignes. **Fait :** fait dans `runner.js` (c'est lui qui coupe la sortie) avec `lint-digest.js` : bilan par règle et par fichier ajouté au marqueur quand la sortie dépasse 6 000 caractères ; formats selene (complet, quiet) et luau-lsp analyze, testés sur des sorties écrites à la main
- [x] **Programmes Roblox connus de la politique** (S) : `rojo`, `wally`, `selene`, `stylua`, `luau-lsp`, `lune`, `rokit`, `aftman` dans `command/policy.js`, avec des sous-commandes sûres (`rojo build`, `selene .`, `stylua --check`) lancées sans confirmation. **Fait :** fait : `judgeRobloxTool` dans `policy.js` (selene, `stylua --check`, `luau-lsp analyze`, `rojo build/sourcemap` sans `--plugin`/`--watch`, `--version`) ; le reste demande confirmation, `rojo serve` suggère `bg-run`
- [x] **`rojo serve` en arrière-plan automatique** (S) : déjà possible avec `bg-run` ; ajouter une suggestion dans l'erreur de délai et un état visible dans la barre d'état (« Rojo : connecté »). **Fait :** fait : la suggestion `bg-run` existait (politique et erreur de délai) ; `rojoState()` dans `command/jobs.js` donne « Rojo : démarrage » puis « Rojo : connecté » (ligne « listening ») dans la barre d'état TUI et GUI, mise à jour au rafraîchissement de la barre
- [ ] **Tests Luau** (M) : documenter et reconnaître `lune run tests` / TestEZ / Jest-Lua ; résumé TAP-like comme `tap-digest.js` (nombre réussis, seuls les échecs détaillés).
- [ ] **Types Roblox pour le modèle** (M) : lire `globalTypes.d.luau` / la doc API à la demande via `mcp-call` plutôt que d'envoyer quoi que ce soit dans le premier message.
- [ ] **Gabarits de modules** (M) : `/new-module service|controller|component` qui génère un module typé `--!strict` selon les conventions du projet (lisibles dans `FRSTCLI.md`).

### 2.2 Roblox Studio (MCP `Roblox_Studio`)

- [ ] **Boucle « modifier → tester → voir »** (M) : une commande virtuelle (ou une consigne courte) qui enchaîne synchronisation Rojo, lancement du test via MCP, capture d'écran et lecture de la sortie console.
- [x] **Image dans le même tour** (M) : le schéma de l'API (`docs/sdkapi.md`) permet `files` et `toolResults` dans le même corps de requête, et `sendResults` joint déjà `mcpImages.resultFiles()`. Tester ce chemin côté serveur et, s'il marche, le rendre officiel (et le porter dans la TUI). **Fait :** GUI déjà branchée ; TUI portée (`mcpImages.fileUploader` + `rest.uploadFile`, test dans `mcp-images.test.js`). Le renvoi sans images si le serveur répond 400 reste le filet de sécurité ; acceptation réelle par le serveur non revérifiée ici
- [ ] **Plafond d'images** (S) : confirmer la limite réelle du serveur (4 est un choix de prudence) ; réduire/compresser les captures (JPEG, 1280 px) avant envoi pour économiser le contexte.
- [x] **Sortie console Studio résumée** (S) : regrouper les erreurs répétées (`collapseRepeats` existe déjà), garder la pile d'appel de la première occurrence. **Fait :** `src/mcp/studio-console.js`, appliqué aux blocs texte des résultats MCP ; erreurs regroupées sans tenir compte de l'horodatage, première pile conservée.
- [x] **Délais MCP adaptés à Studio** (S) : `FS_MCP_TOOL_TIMEOUT_MS` (120 s) peut être court pour un test en jeu ; permettre un délai par outil dans `mcp.json`. **Fait :** champ `toolTimeouts` de `mcp.json` (`{ "outil": ms }`, validé dans `mcp/config.js`, appliqué dans `mcp/call.js`, 10 min au plus) ; `timeout` par serveur existait déjà. Documenté dans `docs/mcp.md`

### 2.3 Assets (images, modèles, maillages)

- [ ] **Lecture des binaires par métadonnées** (M) : `read_file` sur `.png/.jpg/.rbxm/.fbx/.obj/.ogg/.mp3` renvoie un résumé (type, taille, dimensions, durée, hash) au lieu d'une erreur ou de caractères illisibles.
- [ ] **Images vues par le modèle** (M) : commande virtuelle `view-image <chemin>` qui met l'image dans la file Files v2 (même mécanisme que `mcp/images.js`).
- [ ] **Pipeline d'assets local** (M) : commandes connues pour `magick`/`ffmpeg` (redimensionner, convertir, sprite sheets) avec confirmation, sorties dans un dossier `assets/` du projet.
- [ ] **Publication via Roblox Open Cloud** (L) : commande `asset upload <fichier>` (décal, audio, modèle) qui renvoie l'`rbxassetid://` ; clé API stockée hors projet, jamais dans l'environnement des commandes (`filterEnv` la retire déjà si son nom contient `KEY`).
- [x] **Inventaire des assets** (S) : `/assets` liste les identifiants `rbxassetid://` trouvés dans le code et signale ceux qui sont dupliqués ou absents du fichier de référence. **Fait :** `/assets` (`src/project/assets.js`) : doublons avec emplacements, absents de `assets.json` / `Assets.luau` / `Assets.lua`.
- [ ] **Gros fichiers `.rbxlx`** (M) : recherche ciblée (par nom d'instance) plutôt que lecture ; conseiller le format Rojo (fichiers séparés) dans l'aide.

### 2.4 Sons

- [ ] **Métadonnées audio** (S) : durée, format, fréquence, canaux, volume crête/LUFS via `ffprobe` dans le résumé de `read_file`.
- [ ] **Normalisation et conversion** (S) : préréglage `ffmpeg` (ogg/mp3, normalisation du volume, coupe des silences) proposé par une commande virtuelle `audio prep`.
- [ ] **Contrôle avant import** (S) : vérifier format, taille et durée avant l'envoi vers Roblox (limites à confirmer dans la doc Roblox à jour).
- [ ] **Audio des outils MCP** (P3) : aujourd'hui ignoré ; au minimum, l'enregistrer dans `.frst-tmp/` et renvoyer ses métadonnées au modèle.

---

## 3. Qualité et performance

### 3.1 Code et tests

- [ ] **Linter et formateur** (M) : ESLint (règles de base + `react-hooks`) et Prettier ou l'indentation actuelle de `check-indent.js` ; script `npm run lint` court et silencieux quand tout va bien (le banc montre 474 lignes mal indentées = 17 500 caractères envoyés au modèle).
- [ ] **Réindenter le dépôt une fois** (S), commit isolé `style: réindentation`.
- [ ] **Vérification de types** (M) : `// @ts-check` + JSDoc sur `src/core` et `src/tools` d'abord, `tsc --noEmit` en CI. Pas de migration TypeScript complète.
- [ ] **Tests plus rapides** (M) : `--test-concurrency`, séparer `test:unit` (< 10 s) et `test:all` ; ne reconstruire la TUI dans `pretest` que si `src/tui` a changé.
- [ ] **Couverture** (S) : `node --test --experimental-test-coverage` en CI, seuil sur `src/core` et `src/tools`.
- [ ] **Tests du cœur et de la GUI manquants** (M) : `workspace.test.js`, `projects.test.js`, `frst.test.js`, `folders.test.js`, `design-tokens.test.js`.
- [ ] **Test de bout en bout avec une API simulée** (M) : serveur SSE factice qui rejoue des `toolCalls`, pour tester `chat.send` sans réseau.
- [ ] **CI complète** (S) : lint, `build:gui`, couverture, et un `git status --porcelain` inchangé après les tests (aucun test ne doit toucher au dépôt).

### 3.2 Robustesse

- [ ] **Reprise de flux SSE** (M) : `docs/sdkapi.md` décrit `GET /chats/{chatId}/stream` avec `Last-Event-ID`. Vérifier qu'il est utilisé après une coupure, au lieu de perdre la réponse.
- [x] **Codes d'erreur stables** (S) : messages clairs et action proposée pour `CHAT_LOCKED`, `UPSTREAM_TIMEOUT`, `STREAM_LEASE_LOST`, `GENERATION_INTERRUPTED`… **Fait :** `src/api/error-codes.js` (13 codes de `docs/sdkapi.md`), appliqué aux erreurs SSE et aux corps JSON des réponses HTTP ; relances inchangées.
- [x] **`edit_file` plus tolérant** (S) : `BUGS.md` signale « old_string et new_string sont identiques » ; répondre « aucune modification nécessaire » sans erreur. **Fait :** fait : `edit-file.js` renvoie « Rien à modifier » sans erreur quand old = new
- [ ] **Points de contrôle** (M) : `/undo` annule une modification ; ajouter `/rewind` qui revient à l'état d'avant un message entier (fichiers + conversation), comme les checkpoints de Claude Code.
- [ ] **État par fenêtre** (L) : `src/state.js` est global ; prérequis pour ouvrir une fenêtre par dossier.

### 3.3 Performance de l'application

- [ ] **Démarrage** (S) : mesurer `frst` jusqu'au premier affichage ; charger MCP, Git et le profil à la demande.
- [ ] **Recherche** (M) : utiliser `rg` s'il est installé (repli sur la recherche JS actuelle), avec `.gitignore` respecté.
- [ ] **Transcript long** (M) : virtualiser la liste dans la GUI (`Transcript.jsx`) et limiter le rendu Ink aux derniers messages.
- [ ] **Bundle GUI** (S) : mesurer la taille de `dist/gui`, retirer les dépendances inutiles, chargement paresseux des panneaux (Paramètres, MCP, Skills).

---

## 4. Expérience utilisateur

### 4.1 Saisie et navigation

- [ ] **Mentions `@fichier`** avec complétion (M) : extension de `Autocomplete.jsx` et `lib/completion.js` ; c'est l'un des usages les plus fréquents de Claude Code.
- [ ] **`/add-dir` et `--add-dir`** (M) : `extraDirs` est prévu mais vide.
- [ ] **Glisser-déposer** de fichiers et dossiers dans la GUI (S).
- [ ] **Commandes slash personnalisées** (M) : fichiers `.frst/commands/<nom>.md` (et dossier utilisateur) avec `$ARGUMENTS`, listés dans la complétion. Ex. `/playtest`, `/review`.
- [ ] **Mode headless** (M) : `frst -p "<demande>"` avec sortie texte ou JSON, pour les scripts et la CI (équivalent de `claude -p`).
- [ ] **Échap pour interrompre, double Échap pour revenir à un message précédent** (S), comme Claude Code.
- [ ] **Message en file d'attente** pendant une réponse (S) : `renderer/lib/queue.js` existe côté GUI ; vérifier la parité TUI.

### 4.2 Lisibilité et confiance

- [ ] **Diff avant confirmation** partout (S) : vérifier que la TUI et la GUI montrent toujours le diff complet avant « Oui ».
- [ ] **Récapitulatif de fin de tâche** (S) : fichiers modifiés (avec lien), commandes lancées, tests passés ou non.
- [ ] **Plan visible et éditable** (M) : en mode `plan`, afficher le plan comme une liste à cocher que l'utilisateur peut valider avant de passer en `acceptEdits`.
- [x] **Barre d'état** (S) : modèle, mode, contexte en %, coût estimé de la session, jobs en arrière-plan, état MCP/Rojo. **Fait :** fait : la TUI affichait déjà mode, modèle, projet, branche, jobs, tokens de la session (≈ coût) et contexte ; ajout de l'état Rojo (TUI et GUI). État MCP non ajouté
- [ ] **Notifications** (S) : notification système quand une longue tâche se termine ou attend une confirmation (`electron/attention.js` existe ; l'étendre à la TUI avec la cloche du terminal).
- [ ] **Accessibilité** (S) : contrôles de contraste (4,5:1 pour le texte, 3:1 pour les icônes) et captures en thème clair et sombre.

### 4.3 Prise en main

- [x] **`/init` guidé** (S) : détecte le type de projet (Node, Roblox/Rojo, Python…) et écrit un `FRSTCLI.md` adapté. **Fait :** fait : `detectProjectKinds` (`project/instructions.js`) repère Roblox, Node et Python à la racine ; `/init` ajoute les sections correspondantes à FRSTCLI.md, `python -m pytest` comme commande de test par défaut en Python, et applique le préréglage Roblox (hooks) dès qu'un marqueur Roblox est présent
- [x] **`/doctor`** (S) : Node, Git, shell, `rg`, Rojo, selene, connexion API, serveurs MCP, droits d'écriture. **Fait :** fait : `cli/doctor.js` (CLI et TUI) ; programmes testés avec `--version` (absent = avertissement), fichier témoin pour l'écriture, `listAgents({ refresh })` pour l'API ; serveurs MCP listés sans connexion. Pas de bouton dans la GUI
- [ ] **Exemples par type de projet** dans le README (S), dont un exemple Roblox complet.
- [ ] **Mise à jour automatique** de l'application (M) : `electron-updater` et vérification de version pour la CLI.

---

## 5. Budget et rapidité de travail

### 5.1 Réduire ce qui est envoyé (le vrai levier selon le banc)

- [x] **Plafond adaptatif des sorties de commande** (S) : 16 000 → 6 000 caractères par défaut ; au-delà, sortie complète écrite dans `.frst-tmp/out-<n>.log` et seul un résumé (erreurs, fin) est renvoyé, avec le chemin pour lire la suite. **Fait :** 3 000 + 3 000 caractères ; au-delà, sortie complète (2 Mo au plus) dans `.frst-tmp/out-<pid>-<n>.log`, chemin indiqué dans le marqueur, fichier suivi et supprimé en fin de demande (`runner.js`, test ajouté).
- [ ] **Résumés spécialisés** (M) : `tap-digest.js` existe pour les tests ; ajouter linters (regroupés par règle), `tsc`, compilation, `npm install` (seulement avertissements et erreurs), `git log/diff` longs.
- [x] **Extrait d'`edit_file` réduit** (S) : ±1 ligne, 15 lignes au plus, ou seulement si la modification touche plusieurs lignes (pistes 3 du banc). **Fait :** ±1 ligne, 15 lignes au plus (`edit-file.js`, test `withExcerpt`).
- [x] **Consignes du contrat d'outils raccourcies** (S) : objectif < 150 caractères (piste 4 du banc). **Fait :** la consigne ajoutée par l'optimisation passe de 170 à 100 caractères ; les autres consignes sont gardées (comportement non mesuré).
- [x] **Dédoublonnage dans une ronde** (S) : deux `read_file` identiques dans la même ronde → un seul résultat. **Fait :** lectures identiques d'un même groupe exécutées une fois, le doublon reçoit une ligne courte (`chat.js`, test ajouté).
- [x] **Avertissement avant une grosse lecture** (S) : `read_file` d'un fichier > 30 000 caractères sans plage → renvoyer le plan du fichier (fonctions, lignes) et demander une plage. **Fait :** `read_file` sans plage d'un fichier > `maxReadChars` renvoie le plan (déclarations JS/Luau/Python/Rust/Markdown avec numéros de ligne) et demande une plage ; les fichiers minifiés restent lus avec les lignes coupées.

### 5.2 Choisir le bon modèle

- [ ] **Modèle par tâche** (M) : Haiku pour `/compact`, résumés, titres et `/index` ; Opus/Sonnet pour le code. Réglage dans les préférences.
- [ ] **Bascule rapide** (S) : `/model` existe et garde la conversation ; ajouter un raccourci et l'afficher dans la barre d'état.

### 5.3 Mesurer le coût

- [ ] **Usage réel** (M) : demander à l'API France Student d'exposer `tokenUsage` dans `completed` (le champ existe dans l'exemple `response.created`) ; en attendant, garder l'estimation.
- [x] **`/cost`** (S) : coût de la session par message et par outil (quel outil a envoyé le plus de caractères). **Fait :** fait : `core/cost.js` alimenté par `chat.send` (par message : requêtes et caractères ; par outil : caractères des résultats après `fitOutputs`, part en %). Estimation en tokens (÷ 3,5) : les vrais tokens restent dans `/usage` quand l'API les fournit
- [x] **Budget par session** (S) : seuil configurable qui avertit (ou demande confirmation) au-delà de N requêtes ou de X caractères. **Fait :** préférences `sessionMaxRequests` / `sessionMaxKChars` (0 = sans limite), `cost.checkBudget` sur `api.usage` : confirmation dans la boucle d'outils, sinon avertissement en fin de message ; une fois par seuil.
- [ ] **Banc fiable** (M) : 5 sessions par variante, tâches contraintes, et ajout de tâches Roblox (corriger un script Luau, ajouter un son, brancher une UI) au banc `bench-conso`.

### 5.4 Travailler plus vite

- [x] **Sous-agents** (L) : commande virtuelle `delegate "<tâche>"` qui ouvre une conversation séparée en lecture seule (recherche, revue) et ne renvoie qu'un résumé au chat principal. Gain double : parallélisme et contexte principal plus petit. L'affichage existe déjà. **Fait :** abandonné : moteur `delegate` retiré volontairement, affichage supprimé (voir 1)
- [ ] **Lecture de page web** (M) : commande virtuelle `fetch <url>` (texte nettoyé, plafonné, marqué « donnée non fiable »), utile pour la doc Roblox Creator Hub.
- [ ] **Hooks supplémentaires** (M) : `PreToolUse` (bloquer ou réécrire), `UserPromptSubmit` (ajouter du contexte), `Stop` (lancer les tests à la fin), `SessionStart`.
- [x] **Règles de permission plus fines** (S) : préréglages « projet Roblox » qui autorisent `rojo build`, `selene`, `stylua` d'office. **Fait :** déjà fait par `judgeRobloxTool` (`command/policy.js`, testé dans `command-policy.test.js`) : `selene`, `stylua --check`, `luau-lsp analyze`, `rojo build/sourcemap` sans confirmation
- [x] **Compaction plus tôt et ciblée** (S) : seuil `FS_AUTO_COMPACT` (85 %) réglable dans les préférences ; garder les décisions et les fichiers modifiés dans le résumé. **Fait :** déjà fait : `autoCompactPercent` réglable dans les préférences (`core/preferences.js`, `FS_AUTO_COMPACT`) et le résumé garde « Décisions prises » et « Fichiers modifiés » (`buildCompactPrompt`)

---

## 6. Parité avec Claude Code

| Fonction de Claude Code | Ici | Section |
|---|---|---|
| Lecture, écriture, recherche, commandes | ✅ | |
| Modes de permission (Shift+Tab) | ✅ | |
| `CLAUDE.md` (dossier et parents) | ✅ `FRSTCLI.md` | |
| MCP (stdio, http, sse, OAuth, scopes) | ✅ via `mcp-call` | |
| Liste de tâches | ✅ `todo` | |
| Commandes en arrière-plan | ✅ `bg-run` | |
| Hooks | ⚠️ `PostToolUse` seulement | 5.4 |
| `/compact`, compaction automatique | ✅ | |
| Reprise de session (`-c`, `--resume`) | ✅ | |
| Mentions `@fichier` | ❌ | 4.1 |
| `/add-dir` | ❌ | 4.1 |
| Sous-agents | ❌ (affichage seul) | 5.4 |
| WebFetch | ❌ | 5.4 |
| Commandes slash personnalisées | ❌ (skills distants seulement, à confirmer) | 4.1 |
| Mode headless `-p` | ❌ | 4.1 |
| Checkpoints / rewind | ⚠️ `/undo` par modification | 3.2 |
| Images dans la conversation | ✅ GUI et TUI, même tour | 2.2 |
| `/doctor`, `/cost` | ✅ CLI et TUI | 4.3, 5.3 |
| Usage réel en tokens | ❌ (dépend de l'API) | 5.3 |

---

## 7. Ordre proposé

1. **Semaine 1 : hygiène** — section 1 (P0), linter, réindentation, CI complète, plafond des sorties (5.1).
2. **Semaine 2 : Roblox de base** — préréglage projet Roblox, hooks Luau, programmes connus, résumés selene/luau-lsp, `/init roblox`, `/doctor`.
3. **Semaine 3 : boucle Studio** — modifier → tester → capture, image dans le même tour, métadonnées des assets et des sons.
4. **Semaine 4 : vitesse** — `@fichier`, commandes slash personnalisées, `/cost`, modèle par tâche.
5. **Ensuite** — sous-agents, `fetch`, hooks supplémentaires, checkpoints, publication Open Cloud, fenêtres multiples, headless.

## 8. Comment mesurer le progrès

- Banc `bench:conso` étendu aux tâches Roblox : requêtes, caractères envoyés, contexte cumulé, réussite.
- Temps de `npm test` et de démarrage de `frst`.
- Nombre de confirmations demandées par tâche (objectif : baisser sans perdre en sécurité).
- Tableau de parité (section 6) : nombre de ❌ restants.
