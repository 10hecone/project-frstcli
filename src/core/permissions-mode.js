"use strict";

/**
 * Modes de permission (comme Claude Code), pour la session en cours :
 * - default    : écritures de fichiers et commandes non sûres confirmées ;
 * - acceptEdits: écritures de fichiers acceptées, commandes non sûres confirmées ;
 * - plan       : seuls les outils de lecture sont proposés au modèle ;
 * - bypassPermissions : accès complet, aucune confirmation (écritures, commandes, rondes d'outils).
 *   Les refus explicites (règles « deny » de settings.json, commandes interdites) restent appliqués.
 *   Hors du cycle Shift+Tab : seulement /mode bypassPermissions, --dangerously-skip-permissions
 *   ou la préférence permissionMode.
 * Le chat sans outils n'est pas un mode : c'est l'absence de dossier (--no-project).
 */
const MODES = ["default", "acceptEdits", "plan", "bypassPermissions"];
const CYCLE = ["default", "acceptEdits", "plan"];

let current = "default";

function get() {
    return current;
}

/** Change de mode (casse ignorée, alias « all » / « bypass »). Renvoie le mode retenu, ou null s'il est inconnu. */
function set(value) {
    let wanted = String(value ?? "").toLowerCase();
    if (wanted === "all" || wanted === "bypass") wanted = "bypasspermissions";
    const mode = MODES.find((m) => m.toLowerCase() === wanted) || null;
    if (mode) current = mode;
    return mode;
}

/**
 * Passe au mode suivant (default → acceptEdits → plan → default), comme Shift+Tab.
 * Depuis bypassPermissions, revient à default. Renvoie le nouveau mode.
 */
function cycle() {
    current = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
    return current;
}

/** Vrai si les écritures de fichiers passent sans confirmation. */
function acceptsEdits() {
    return current === "acceptEdits" || current === "bypassPermissions";
}

/** Vrai si plus rien n'est confirmé (commandes non sûres comprises). */
function bypassesAll() {
    return current === "bypassPermissions";
}

/** Vrai si seuls les outils de lecture sont proposés au modèle. */
function readOnly() {
    return current === "plan";
}

module.exports = { MODES, get, set, cycle, acceptsEdits, bypassesAll, readOnly };
