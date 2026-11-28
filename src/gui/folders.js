"use strict";

/**
 * Dossiers de l'interface graphique : récents, ouverture, fermeture, confiance, sessions.
 *
 * Ne dépend pas d'Electron. Toutes les dépendances sont injectables (tests) :
 * projects, detectEnvironment, stateModule, workspaceCore.
 * Toute ouverture passe par workspace.open() : rien n'écrit state.workspace ici.
 */

const fs = require("node:fs/promises");
const path = require("node:path");
const { workspace, trustMessage } = require("../core/workspace");
const { clearTasks } = require("./tasks");

const RECENT_LIMIT = 12;

function createFolders({
    backend,
    refresh = () => {},
    isRunning = () => false,
    projects = null,
    detectEnvironment = null,
    stateModule = null,
    workspaceCore = workspace
} = {}) {
    const store = () => projects || require("../project/projects");
    const detect = () => detectEnvironment || require("../project/short-context").detectEnvironment;
    const st = () => stateModule || require("../state");

    function ensureIdle() {
        if (isRunning()) throw new Error("Une demande est en cours : attends la fin ou interromps-la.");
    }

    /** Chemin réel d'un dossier existant (la clé de projects.json en dépend). */
    async function resolveDir(input) {
        const dir = String(input ?? "").trim();
        if (!dir) throw new Error("Dossier manquant.");
        let real;
        try {
            real = await fs.realpath(path.resolve(dir));
        } catch (error) {
            if (error && error.code === "ENOENT") {
                throw new Error(`Ce dossier n'existe plus ou a été déplacé : ${dir}. Utilise « Changer l'emplacement… » pour retrouver ses sessions.`);
            }
            throw error;
        }
        if (!(await fs.stat(real)).isDirectory()) throw new Error("Ce chemin n'est pas un dossier.");
        return real;
    }

    /** Vrai si `dir` désigne le dossier ouvert (même clé que projects.json). */
    function isActive(dir) {
        const root = workspaceCore.root;
        if (!root || !dir) return false;
        const norm = (p) => (process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p));
        return norm(root) === norm(dir);
    }

    async function branchOf(dir) {
        try {
            return (await detect()(dir))?.git?.branch || null;
        } catch {
            return null;
        }
    }

    /** Vrai si le chemin n'existe plus (dossier déplacé, renommé ou supprimé). */
    async function isMissing(dir) {
        try {
            return !(await fs.stat(dir)).isDirectory();
        } catch {
            return true;
        }
    }

    /** Dossiers connus, du plus récent au plus ancien : { name, path, branch, sessions, lastOpenedAt, trusted, missing }. */
    async function recent() {
        const known = (await store().list()).filter((project) => project && project.path).slice(0, RECENT_LIMIT);
        return Promise.all(
            known.map(async (project) => {
                const missing = await isMissing(project.path);
                return {
                    name: path.basename(project.path) || project.path,
                    path: project.path,
                    branch: missing ? null : await branchOf(project.path),
                    sessions: Array.isArray(project.sessions) ? project.sessions.length : 0,
                    lastOpenedAt: project.lastOpenedAt || null,
                    trusted: Boolean(project.trusted),
                    missing
                };
            })
        );
    }

    // Le transcript est vidé après l'ouverture : il réaffiche l'accueil du nouveau dossier.
    function resetView() {
        const { state } = st();
        state.contextUsagePercent = null;
        state.contextDetails = null;
        state.pendingFiles = [];
        require("../mcp/images").clear();
        backend.clear();
        clearTasks(backend, st());
        refresh();
    }

    /**
     * Ouvre un dossier dans une nouvelle session. Un dossier sans confiance n'est pas ouvert :
     * on renvoie { needsTrust, message } pour que la fenêtre affiche le dialogue de confiance.
     */
    async function open(input) {
        ensureIdle();
        const real = await resolveDir(input);
        const known = await store().get(real);
        if (!(known && known.trusted)) {
            return { ok: false, needsTrust: true, path: real, message: trustMessage(real) };
        }

        if (!(await workspaceCore.open(real))) return { ok: false, reason: "Dossier non ouvert." };
        resetView();
        return { ok: true, path: real };
    }

    function close() {
        ensureIdle();
        workspaceCore.close();
        resetView();
        return { ok: true };
    }

    /** Mémorise la confiance accordée ; l'ouverture reste une action séparée. */
    async function trust(input) {
        const real = await resolveDir(input);
        await store().trust(real);
        return { ok: true, path: real };
    }

    /** Sessions d'un dossier, la plus récente en premier : { id, title, updatedAt }. */
    async function sessions(input) {
        const project = await store().get(await resolveDir(input));
        const list = project && Array.isArray(project.sessions) ? project.sessions : [];
        return list.map((session) => ({
            id: String(session.id),
            title: session.title || "Sans titre",
            updatedAt: session.updatedAt || null
        }));
    }

    /**
     * Change l'emplacement d'un dossier connu (déplacé sur un autre disque, renommé…) :
     * ses sessions et sa confiance passent au nouveau chemin, qui doit exister.
     */
    async function relocate(from, to) {
        ensureIdle();
        const old = String(from ?? "").trim();
        if (!old) throw new Error("Dossier manquant.");
        if (isActive(old)) throw new Error("Ferme ce dossier avant de changer son emplacement.");
        const real = await resolveDir(to);
        const moved = await store().relocate(old, real);
        if (!moved) return { ok: false, reason: "Ce dossier n'est plus dans la liste des récents." };
        refresh();
        return { ok: true, path: real, sessions: moved.sessions.length };
    }

    /** Retire un dossier de la liste (et ses sessions mémorisées). Aucun fichier du dossier n'est touché. */
    async function remove(input) {
        ensureIdle();
        const dir = String(input ?? "").trim();
        if (!dir) throw new Error("Dossier manquant.");
        if (isActive(dir)) throw new Error("Ferme ce dossier avant de le retirer de la liste.");
        if (!(await store().remove(dir))) return { ok: false, reason: "Ce dossier n'est plus dans la liste des récents." };
        refresh();
        return { ok: true, path: dir };
    }

    return { recent, open, close, trust, sessions, relocate, remove };
}

/**
 * Dossier demandé en ligne de commande (« frst-gui <dossier> »), ou reçu par une seconde instance.
 * Fonction pure : ignore l'exécutable, le script en mode développement et les options (-x, --x).
 * Le chemin est résolu depuis `cwd` ; son existence est vérifiée plus tard, par open().
 */
function folderFromArgv(argv, { defaultApp = false, cwd = "" } = {}) {
    const args = Array.isArray(argv) ? argv.slice(defaultApp ? 2 : 1) : [];
    const arg = args.find((item) => typeof item === "string" && item.trim() && !item.startsWith("-"));
    if (!arg) return null;
    return path.resolve(cwd || process.cwd(), arg.trim());
}

module.exports = { createFolders, folderFromArgv, RECENT_LIMIT };
