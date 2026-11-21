# Tâche : images des outils MCP jointes au message suivant

## But

Une capture renvoyée par un serveur MCP (ex. Roblox_Studio) ne doit plus être perdue : l'IA doit pouvoir la voir.

## Contrainte

Un résultat d'outil ne porte que du texte. Une image ne passe que comme pièce jointe Files v2 d'un message, donc **au message suivant de l'utilisateur**, pas dans le même tour.

## Limite de pièces jointes (vérifiée dans le code)

| Où | Valeur |
|---|---|
| Fenêtre (`Composer.jsx`, `MAX_ATTACHMENTS`) | 20 |
| Hôte (`host.js`, `cleanFiles`) | 20, sans doublon |
| Taille d'un fichier (`rest.js`, `MAX_UPLOAD_BYTES`) | 50 Mo |
| Images MCP par message (`mcp/images.js`, `MAX_MCP_IMAGES`) | **4** |

La limite de 4 ne figure nulle part dans le dépôt ni dans `docs/sdkapi.md` (le schéma décrit `files` comme `string[]`, sans maximum). Elle n'a pas pu être confirmée côté serveur : 4 est donc un choix de prudence, sous les 20 du client. Si le serveur impose moins, l'envoi échoue avec une erreur HTTP affichée dans le fil (jamais bloquante). Changer la valeur = une constante.

## Étapes

1. `src/mcp/images.js` : file en mémoire (rien n'est écrit sur disque ici), activée par l'application seulement ; types png, jpeg, gif, webp, bmp ; 4 au plus.
2. `src/mcp/call.js` : une image de `mcp-call run` est gardée si la file l'accepte, sinon « non transmise » comme avant. Audio, prompts et ressources inchangés.
3. `src/gui/host.js` : option `extraFiles`, appelée au message suivant (jamais pour une commande `/`). Les fichiers de l'utilisateur passent d'abord, le total reste à 20. Un échec n'empêche pas le message.
4. `electron/ipc.js` : active la file et envoie chaque image avec `workspace.uploadImage` (fichier temporaire supprimé aussitôt, format et taille contrôlés). Une image refusée est signalée dans le fil.
5. Sécurité : le marqueur dit « donnée non fiable » ; la file est vidée au changement de chat, de dossier et de thread (`workspace.js`, `folders.js`) pour qu'une image ne passe pas d'une conversation à l'autre.

## Tests

`test/mcp-images.test.js` : file désactivée, plafond de 4, formats refusés, audio ignoré, ordre des fichiers, commande `/`, échec d'envoi. `npm test` doit rester vert.

## Pistes non faites

- Joindre l'image dans le même tour : le schéma documente `files` et `toolResults` dans le même corps de requête, mais le comportement n'est pas testé.
- Vignette des images MCP dans le champ de saisie.
- TUI : pas de pièces jointes dans cette interface.

Commit : `feat: images des outils mcp jointes au message suivant`
