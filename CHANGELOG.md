# Journal des modifications

Toutes les modifications notables de FranceStudent Code sont listées ici.

Le format s'inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Seule la version 1.0.0 a un tag git (`v1.0.0`) ; `package.json` est en 1.0.3 et les sections suivantes sont découpées par période. Les hash entre parenthèses des anciennes sections renvoient aux commits de l'ancienne branche `dev`.

## [Non publié] — nettoyage et plan d'améliorations (branche `main`)

### Retiré

- Affichage des sous-agents (TUI, GUI, mode classique) : le moteur `delegate` avait déjà été retiré, cet affichage ne servait plus.

### Modifié

- Échap interrompt la tâche en cours dans la TUI (comme Ctrl+C) ; sans tâche en cours, il efface toujours la saisie.
- Sortie de commande renvoyée au modèle : 6 000 caractères au lieu de 16 000 ; au-delà, la sortie complète est écrite dans `.frst-tmp/out-<pid>-<n>.log` (supprimé en fin de demande) et son chemin est indiqué.
- `read_file` sans plage d'un fichier trop long : plan du fichier (déclarations et numéros de ligne) au lieu des 30 000 premiers caractères.
- Extrait renvoyé par `edit_file` : ±1 ligne, 15 lignes au plus ; lectures identiques d'un même tour exécutées une seule fois.
- Outils Roblox connus de la politique des commandes : `selene`, `stylua --check`, `luau-lsp analyze`, `rojo build`/`sourcemap` lancés sans confirmation ; `rojo serve` suggère `bg-run`.
- Sortie coupée d'un linter Luau : bilan des diagnostics selene / luau-lsp par règle et par fichier (« 42 × unused_variable »).
- Contexte court : ligne « Roblox » quand le projet contient `default.project.json`, `wally.toml`, `selene.toml`, `.luaurc`… (arbre Rojo et commandes de vérification sur les dossiers du code).
- `/init roblox` : `FRSTCLI.md` avec une section Roblox et `.frst/settings.json` avec les hooks `selene {file}` et `stylua --check {file}` sur `*.{luau,lua}` (jamais d'écrasement).
- `/doctor` : Node, Git, `rg`, outils Roblox (`--version`), shell, droits d'écriture, connexion API, serveurs MCP configurés.
- `/cost` : caractères envoyés par message et par outil pendant la session (`core/cost.js`), pour repérer l'outil qui remplit le contexte.
- `mcp.json` : champ `toolTimeouts` (délai par outil, 10 min au plus), utile pour un test en jeu Roblox Studio plus long que les 120 s par défaut.
- Barre d'état (TUI et application) : « Rojo : démarrage » puis « Rojo : connecté » quand `rojo serve` tourne en arrière-plan.
- `/init` guidé : détecte Roblox, Node et Python et écrit les sections adaptées dans `FRSTCLI.md` ; préréglage Roblox appliqué automatiquement.
- Console Roblox Studio résumée dans les résultats MCP : les erreurs répétées sont regroupées avec « [xN] » (horodatage ignoré) et seule la pile d'appel de la première occurrence est gardée (`src/mcp/studio-console.js`).
- `/assets` : inventaire des `rbxassetid://` du code, identifiants écrits à plusieurs endroits et absents du fichier de référence (`assets.json`, `Assets.luau` ou `Assets.lua`).
- Codes d'erreur stables de l'API (`CHAT_LOCKED`, `UPSTREAM_TIMEOUT`, `STREAM_LEASE_LOST`, `GENERATION_INTERRUPTED`…) : message clair et action proposée au lieu du JSON brut ; le message d'origine reste dans `error.rawMessage` (`src/api/error-codes.js`).
- Budget de session : préférences `sessionMaxRequests` et `sessionMaxKChars` (ou `FS_SESSION_MAX_REQUESTS` / `FS_SESSION_MAX_CHARS`) ; au franchissement, confirmation dans la boucle d'outils ou avertissement en fin de message, une fois par seuil.
- Images des outils MCP dans la TUI : jointes aux résultats d'outils du même tour, comme dans l'application (envoi par fichier temporaire, `mcpImages.fileUploader`).

## [Non publié] — images des outils MCP (application)

### Ajouté

- Une image renvoyée par `mcp-call run` (png, jpeg, gif, webp, bmp) est gardée en mémoire (4 au plus par message) puis jointe au **message suivant** de l'utilisateur comme pièce jointe Files v2, avec le même envoi que le collage. L'IA la voit donc au tour d'après, pas dans le même tour. Seulement dans l'application : la TUI garde « non transmise ». La file est vidée au changement de chat, de dossier et de thread. Depuis, les images sont jointes aux résultats d'outils du même tour (renvoi sans images si le serveur les refuse).

## [Non publié] — import de skills (application)

### Ajouté

- Vue **Skills** : bouton « Importer un skill (.skill, .md) ». Un `.skill` est une archive ZIP lue sans dépendance (chemins, taille et nombre de fichiers contrôlés) ; un `.md` devient un `SKILL.md`. Une fenêtre d'aperçu liste les fichiers et montre le début de `SKILL.md` avant la publication sur France Student (`POST /skills`, multipart, champ `files` répété).

### Corrigé

- Le menu des tâches (TaskPanel) restait affiché après l'arrêt d'une conversation, puis dans un autre chat ou un autre dossier : la liste todo et les sous-agents sont désormais vidés à l'interruption, au changement de chat, à un nouveau thread et au changement de dossier.

## [Non publié] — dossier ouvert au lancement (TUI)

### Ajouté

- `frst [dossier]` : la TUI ouvre le dossier courant (ou celui indiqué) dès le lancement, avec la demande de confiance au premier lancement.
- Options `-c`/`--continue` (dernière session du dossier), `-r`/`--resume` (sélecteur de sessions), `--no-project` (chat sans outils), `-h`/`--help` et `-v`/`--version`.
- Sélecteur de session au clavier (`SessionPicker`) pour `--resume` et `/resume` sans argument ; `/resume [n|id]` reprend directement une session.
- `/status` : dossier, confiance, session, branche, mode de permission, agent et `FRSTCLI.md` chargés.
- `/memory open` ouvre `FRSTCLI.md` ; `/index show` affiche `RESUME.md`.
- Shift+Tab change de mode de permission (`default` → `acceptEdits` → `plan`), rappelé dans la barre d'état.
- En-tête : chemin court (`~/…/dossier`) et branche Git ; accueil : « nouvelle session », « reprise : titre » ou « aucun dossier ».
- Les `FRSTCLI.md` des dossiers parents sont lus aussi (le plus proche en dernier).

### Modifié

- Chaque lancement démarre une nouvelle session : la dernière conversation n'est plus restaurée automatiquement.
- `/help` décrit le dossier ouvert, les modes, les sessions et les options de lancement ; la complétion Tab utilise la même liste de commandes.
- `/resume` reprend une session (l'affichage de `RESUME.md` passe à `/index show`).

### Supprimé

- `/project` et `/unproject` : on change de dossier en relançant `frst`.
- Le message « sélectionne d'abord un dossier » et `router.seemsToRequestLocalFiles`.

## [Non publié] — serveurs MCP locaux (branche `main`)

### Ajouté

- Serveurs MCP locaux (stdio, http, sse) au format de Claude Code, en portées `local`, `project` (`.mcp.json`) et `user`.
- Commande virtuelle `mcp-call` dans `run_command` : listes sans confirmation, appels d'outils, ressources et prompts confirmés, règles « Toujours » par outil.
- Approbation des serveurs de `.mcp.json` par empreinte, redemandée si la définition change.
- Commandes `/mcp` et `frst mcp` (`list`, `get`, `add`, `add-json`, `remove`, `enable`, `disable`, `reconnect`, `allow`, `reset-project-choices`, `login`, `logout`).
- Connexion OAuth (PKCE, retour sur 127.0.0.1) des serveurs http et sse.
- GUI : panneau « Serveurs MCP » et arrêt des serveurs à la fermeture et au changement de dossier.
- Documentation : `docs/mcp.md`.
- Commandes virtuelles `bg-run <commande>`, `bg-output <id>` et `bg-stop <id>` dans `run_command` : serveurs longs (`rojo serve`, `npm run dev`) lancés en arrière-plan sans délai, 4 jobs au plus, sortie plafonnée à 16 000 caractères, arrêtés à la sortie du CLI et au changement de projet. `bg-run` est confirmé (règles « Toujours » de la commande lancée) ; `bg-output` et `bg-stop` ne visent que les jobs lancés par `bg-run`.
- PowerShell (`powershell`, `pwsh`) autorisé avec `-Command '<script>'` ou `-File script.ps1` : confirmation à chaque fois avec le script complet, sans réponse « Toujours ».

### Corrigé

- Options Windows de 3 à 10 lettres (`/min`, `/wait`) reconnues comme des options et non des chemins, sauf si un fichier de ce nom existe.
- `start` refusé avec un message clair (commande interne de cmd) qui propose `bg-run`.

### Sécurité

- Secrets masqués dans les questions, les résultats et l'affichage ; environnement des serveurs stdio filtré.
- Résultats des serveurs traités comme des données non fiables (nettoyés, plafonnés à 16 000 caractères, étiquetés).
- GUI : quatre canaux IPC MCP seulement, aucun pour ajouter un serveur ni appeler un outil.

## [Non publié] — du 2026-10-19 au 2026-10-21

### Ajouté

- Suivi du pourcentage de contexte utilisé (f634589), affiché dans la barre d'état de la TUI (960edb6).
- Commande `compact` pour résumer la session (758bae0) et compaction automatique au-delà du seuil de contexte (8a6e199).
- Commande `context` et documentation de la compaction (b0f6b75).
- Outil `todo_write` avec validation des statuts (5e11f49), consignes dans le prompt de l'agent (4b7bbd7) et affichage en direct des tâches dans la TUI (7603004).
- Moteur de sous-agent en lecture seule (1172c4e), outil `delegate` pour lancer des sous-agents (3b4cd42), affichage et documentation des sous-agents (c49f589).
- Outil `glob` pour trouver des fichiers par motif (c051095).
- Outil `multi_edit` pour plusieurs remplacements atomiques (63f942a).
- Outil `web_fetch` pour lire une page web (d10bbcd) et outil `web_search` pour la recherche web (0fac8da).
- Consignes et documentation des nouveaux outils (eb67a60, d043abd).
- Script `scripts/debug-ctx.js` de diagnostic du pourcentage de contexte (253562f).

### Corrigé

- Routage des demandes d'action et fin de la liste de tâches (f6054bf).
- Réponses JSON illisibles et comparaison d'origine dans la connexion (5933c99).
- Session gardée hors disque et redirections des outils web (72c4738).
- Limites de l'agent, commande de test de la commande `init` et sortie de `frst` (001551e).
- Prompt des sous-agents face aux outils natifs du serveur (52736cc).
- Aucun style ANSI dans la TUI quand les couleurs sont désactivées (cb65b5e).

### Sécurité

- Corrections de sécurité avant les sous-agents : politique des commandes, chemins, journal, `move_path` et `search_files` (da16abe).
- `web_fetch` épingle l'IP vérifiée contre le DNS rebinding (2b6131d).

### Divers

- Test de bout en bout de `todo_write` en mode classique (b123992).
- Suppression du test de diagnostic de la souris (20cda0c).
- `idea.md` et `plan.md` ignorés par git (9125448).

## [1.0.0] — du 2026-10-11 au 2026-10-16

Version de départ, non taguée.

### Ajouté

- Première version du CLI (9adffc7), documentation (a9c12d7, 31e5905) et restructuration (c23428e).
- Reprise des conversations (chat et agent) et historique local (7fdfedc).
- Authentification (6961fdf) et début du parser de commandes (3251b7f).
- Outils extraits dans `src/tools/fs` avec un registre (15fe07f), documentation de `src/tools` (b4c707a).
- `run_command` : description et résumé (359142c), politique `judge()` qui classe les commandes en safe, ask ou deny (13e94fc), pipeline avec `&&`, `||`, `;`, `|`, `cd` et redirections, nettoyage de la sortie et `files_changed` (68a28f9).
- Agent : lecture en lot avec `calls`, jusqu'à 5 lectures par tour (040ff42), exécutées en parallèle (271e0d0).
- Fichier d'instructions `FRSTCLI.md` et commande `init` (142442a).
- Plafond de tours réglable, limite souple et tour sans maximum (9708546).
- Empreinte SHA-1 du contenu et cache de résumé par fichier (df54ed8).
- Historique compacté des anciennes observations et garde-fou anti-boucle pour les lots (9b67207).
- Options regex et glob pour `search_files` (9c20ee6).
- Commande `plan` en lecture seule et CI GitHub Actions (1a33db0).
- Tokens réels lus dans `response.completed`, avec repli sur l'estimation (bd27853).
- Ctrl+C annule la génération via `stream/cancel` (126cc64).
- Commande `usage` : session, conversations et limites du compte (c45d978, a5d333c).
- Une conversation chat et une conversation agent par projet, enregistrées dans `projects.json` (f2cb49b).
- Cache par workspace de l'environnement, des instructions et du contexte projet (9dc2c9d).
- Collage multiligne, Ctrl+V depuis le presse-papier, effacement complet avec Échap et Ctrl+A (97bd49e).
- Rendu Markdown en streaming : titres, listes, blocs de code, citations (954a831).
- Saisie multiligne, pré-prompt personnalisé et mémoire de profil (e9edaca).
- Liaison avec les projets FranceStudent (250793e).
- Liste des agents depuis l'API et choix par nom avec la commande `model` (3fc961e).

#### Interface TUI (Ink)

- Plan d'implémentation (80646d1), chaîne de build et commande `frst` (7bf33f3).
- Port d'interface `ui-bridge` et diff en données pures (e5b40e2, 78838b4).
- Session et chat partagés dans `core` (50e82f8), store et adaptateur de la TUI (674fa9d).
- Étape 5 : application Ink, rectangle d'accueil et transcript (82de4ad).
- Étape 6 : conversation en streaming, composants des outils, diff, plan et saisie (2f461e7).
- Étape 7 : saisie multiligne, historique persistant et raccourcis (2678869).
- Étape 8 : dialogues de confirmation et de saisie (b8a1f73, 72c473a).
- Étape 9 : barre d'état et spinner animé (fd7f8e7).
- Étape 10 : fluidité, redimensionnement et sortie propre (23a2c5e, c680fe1).
- Étape 11 : documentation (README, `docs/architecture.md`, `docs/tui.md`) (cc5bc73).
- Menu des commandes slash sous la saisie (b0f14e9).
- Mode plein écran optionnel avec en-tête fixe et défilement (0bdce72).

### Modifié

- Prompt : `run_command` aligné sur `command` et `timeout_ms` (78f771e).
- Fins de ligne normalisées (4057139).

### Corrigé

- Corrections de l'agent, des tests et de l'interface (2b345ea).
- Imports de `ui` et `state` dans les commandes (f492e7d).
- Excès de tokens (6961fdf) et améliorations de performance (a6291be, 84b7dc6, 1b05532).
- Boucle des réglages sans `autoApprove` (0383f36).
- `.gitignore` corrigé (8217e5a).
- Accolades manquantes dans `ui.js` après un merge (cd7d9fb).

### Sécurité

- Écriture atomique (fichier temporaire puis renommage) pour `write_file` et `edit_file` (2f7a322).
- Limite `maxWriteChars` et dossiers créés en `0o700` (18d56f0).
- Revérification du `realpath` avant écriture contre le TOCTOU (674c3cf).

### Tests

- `resolveProgram` sous Windows (ceef7f3).
- Diagnostic des canaux stdin pour la souris (ff7333f), retiré depuis.
