# windows-extra

Serveur MCP local (Node + PowerShell) qui complète `windows-mcp` là où il manque :
fenêtres, captures ciblées, presse-papiers fichiers/images, envoi de fichiers à une appli, Discord.

## Outils

| Outil | Rôle |
| --- | --- |
| `WindowList` | Fenêtres visibles : hwnd, processus, pid, état, position, premier plan (lecture seule). |
| `WindowFocus` | Met une fenêtre au premier plan (restaure si réduite) et vérifie qu'elle est active. |
| `WindowCapture` | Capture une seule fenêtre en PNG, même derrière une autre (PrintWindow, repli sur capture d'écran si l'image est noire). Par défaut dans `~/Pictures/Captures-IA/<processus>-<date>.png` (`WINDOWS_EXTRA_CAPTURE_DIR` pour changer). |
| `ClipboardFiles` | `set_files` (comme Ctrl+C dans l'Explorateur), `set_image`, `get` (fichiers, texte, image avec `save_path`). |
| `PasteToWindow` | Copie des fichiers, met la fenêtre au premier plan, colle (Ctrl+V). `press_enter` vaut `false` par défaut : rien n'est envoyé sans le demander. |
| `DiscordOpenConversation` | Ouvre une conversation Discord par Ctrl+K puis vérifie le titre de la fenêtre. |
| `ElevatedPowerShell` | Lance `command` en administrateur et renvoie code de sortie + sortie complète (erreurs comprises). `timeout` en secondes (90 par défaut, 600 au plus). |

Chaque appel lance PowerShell 5.1 (`win-helper.ps1`) : compter 3 à 5 s.

### Commandes administrateur

`ElevatedPowerShell` ouvre la fenêtre UAC à **chaque** appel : l'utilisateur doit l'accepter lui-même (bureau sécurisé, l'IA ne peut pas cliquer dessus). Pas de tâche planifiée ni de service élevé permanent : ce serait une porte d'entrée administrateur sans confirmation. En cas de délai dépassé, seul le lanceur est arrêté : la commande administrateur peut encore tourner.

## Enregistrement

```
frst mcp add --scope user windows-extra -- node <chemin du projet>/mcp-servers/windows-extra/server.js
```

## Flux Roblox Studio → Discord

1. `WindowCapture` avec `process: "RobloxStudioBeta"`.
2. `DiscordOpenConversation` avec le nom de la personne ; vérifier le titre renvoyé (`@nom - Discord`).
3. `PasteToWindow` avec `process: "Discord"` et le PNG : la pièce jointe est prête, non envoyée.
4. `WindowCapture` de Discord pour vérifier, puis `press_enter: true` seulement sur accord.

## Contrôle de windows-mcp

- `USER_CONTROL` / `CONTROL_PREEMPTED` / `PHYSICAL_INPUT_HELD` : la souris ou le clavier physique a bougé pendant une action, ou l'appel a duré plus de 30 s.
- La main revient à l'IA après `WINDOWS_MCP_CONTROL_IDLE_TIMEOUT` secondes sans saisie (10 par défaut, réglé à 3 ici).
- `ControlStatus` avec `release: true` rend la main immédiatement.
- Pour désactiver l'arbitrage : `WINDOWS_MCP_CONTROL=false` (ou `--no-control`).
- `windows-extra` n'utilise pas cet arbitrage : ses saisies sont injectées et ne déclenchent pas `CONTROL_PREEMPTED`.
