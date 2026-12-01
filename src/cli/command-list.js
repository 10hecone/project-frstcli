"use strict";

/**
 * Commandes slash : source unique pour /help (CLI) et l'auto-complétion de
 * l'interface graphique. Aucun require ici : le renderer Electron l'importe.
 */
const COMMANDS = [
    ["/help", "Afficher cette aide"],
    ["/fr-project <nom>|off", "Rattacher les conversations à un projet FranceStudent"],
    ["/pwd", "Afficher le dossier ouvert"],
    ["/status", "Dossier, confiance, session, branche, mode et instructions chargées"],
    ["/tree [dossier]", "Lister un dossier (2 niveaux)"],
    ["/read <fichier>", "Lire localement un fichier"],
    ["/index [force|show]", "Résumer le projet avec l'IA (RESUME.md) / l'afficher"],
    ["/init", "Créer FRSTCLI.md (instructions du projet) ; /init roblox ajoute les hooks Luau"],
    ["/doctor", "Vérifier l'environnement (Node, Git, rg, outils Roblox, shell, API, MCP)"],
    ["/plan <demande>", "Plan en lecture seule, sans modification"],
    ["/resume [n|id]", "Reprendre une session du dossier (sélecteur sans argument)"],
    ["/undo", "Annuler la dernière modification"],
    ["/changes", "Historique des modifications annulables"],
    ["/memory [open]", "FRSTCLI.md chargés, notes et actions / ouvrir FRSTCLI.md"],
    ["/remember <texte>", "Ajouter une note durable au projet"],
    ["/forget <n|all>", "Supprimer une note (ou toutes)"],
    ["/permissions [remove <n|préfixe>|clear]", "Règles des commandes autorisées (projet)"],
    ["/mcp [list|get|add|add-json|remove|enable|disable|reconnect|allow|reset-project-choices]", "Serveurs MCP locaux (/mcp help)"],
    ["/jobs [stop <id>|stop-all]", "Commandes en arrière-plan (liste / arrêt)"],
    ["/tmp [clean]", "Fichiers temporaires (.frst-tmp/) / supprimer ceux qui ne sont pas en cours d'usage"],
    ["/mode default|acceptEdits|plan|bypassPermissions", "Mode de permission (aussi Shift+Tab) : confirmer, accepter les écritures, lecture seule, accès complet"],
    ["/new", "Nouvelle conversation"],
    ["/compact [consigne]", "Résumer la session et repartir d'une nouvelle conversation"],
    ["/context", "Contexte utilisé, conversation et tours"],
    ["/chat-id [n|id]", "Voir le chat ID / reprendre une conversation"],
    ["/history [all]", "Dernières conversations (id + titre)"],
    ["/messages", "Messages de la conversation (session)"],
    ["/cost", "Coût de la session par message et par outil"],
    ["/assets", "Identifiants rbxassetid:// du code : doublons et absents du fichier de référence"],
    ["/usage", "Consommation : session, conversation, limites du compte"],
    ["/model [nom]", "Lister les agents de l'API / changer d'agent"],
    ["/web on|off", "Recherche web (chat normal)"],
    ["/auth [refresh]", "État de la connexion / renouvellement"],
    ["/login", "Se connecter avec e-mail et mot de passe"],
    ["/profil [user|projet] [learn <fait>|forget <n>]", "Profil appris (utilisateur ou projet)"],
    ["/preprompt [user|projet] <texte>|clear", "Consigne ajoutée à chaque demande"],
    ["/clear", "Effacer le terminal"],
    ["/exit", "Quitter (alias : /quit)"],
];

/** « /read <fichier> » → { name: "/read", args: "<fichier>", usage, description }. */
function parseCommand([usage, description]) {
    const space = usage.indexOf(" ");
    return {
        name: space === -1 ? usage : usage.slice(0, space),
        args: space === -1 ? "" : usage.slice(space + 1),
        usage,
        description,
    };
}

const COMMAND_LIST = COMMANDS.map(parseCommand);

module.exports = { COMMANDS, COMMAND_LIST, parseCommand };
