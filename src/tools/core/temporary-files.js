"use strict";

// Fichiers temporaires créés par l'agent dans .frst-tmp/.
// - Suivis : fichiers nouveaux créés par write_file, ou apparus dans .frst-tmp/ pendant
//   un run_command. Aucun balayage par motif (tmp-*), jamais un fichier préexistant.
// - Une liste par session, enregistrée sur disque (.frst-tmp/.sessions/<session>.json) :
    //   deux instances ne se gênent pas, et après un plantage la session suivante nettoie.
// - En fin de demande : fichier inchangé supprimé ; fichier modifié depuis sa création
//   déplacé dans .frst-tmp/kept/ (jamais supprimé) ; dossiers vides retirés.

const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { resolveInWorkspace } = require("../security");
const { readTextFile } = require("./freshness");
const { hash } = require("../../project/memory");

const DIR = ".frst-tmp";
const SESSIONS = `${DIR}/.sessions`;
const KEPT = `${DIR}/kept`;
const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_SCAN = 5_000; // fichiers examinés au plus autour d'une commande
const SESSION_ID = `${process.pid}-${Date.now().toString(36)}`;

/** root -> Map(rel -> { rel, hash, mode }) ; mode "text" (write_file) ou "bytes" (commande). */
const tracked = new Map();
/** Dossiers dont les sessions orphelines ont déjà été nettoyées par ce processus. */
const swept = new Set();

const manifestPath = root => path.join(root, SESSIONS, `${SESSION_ID}.json`);

/** Fichier de .frst-tmp/ géré ici (hors liste des sessions et hors kept/). */
function isTemporaryRel(rel) {
    return rel.startsWith(`${DIR}/`) && !rel.startsWith(`${SESSIONS}/`) && !rel.startsWith(`${KEPT}/`);
}

function entriesOf(root) {
    if (!tracked.has(root)) tracked.set(root, new Map());
    return tracked.get(root);
}

/** Enregistre la liste de la session ; liste vide : fichier supprimé. Écriture synchrone (petit fichier). */
function persist(root) {
    const files = [...entriesOf(root).values()];
    const file = manifestPath(root);
    try {
        if (!files.length) {
            fsSync.rmSync(file, { force: true });
            return;
        }
        fsSync.mkdirSync(path.dirname(file), { recursive: true });
        fsSync.writeFileSync(file, JSON.stringify({ pid: process.pid, updatedAt: Date.now(), files }), "utf8");
    } catch {
        // Liste non enregistrée : le nettoyage de fin de demande fonctionne quand même (mémoire).
    }
}

/** write_file : nouveau fichier créé dans .frst-tmp/. */
function trackTemporary(root, rel, content) {
    if (!isTemporaryRel(rel)) return;
    entriesOf(root).set(rel, { rel, hash: hash(content), mode: "text" });
    persist(root);
}

async function currentHash(target, mode) {
    return mode === "bytes" ? hash(await fs.readFile(target)) : hash(await readTextFile(target));
}

/** Chemin libre dans kept/ : même nom, suffixé (.1, .2…) si déjà pris. */
async function keptTarget(root, rel) {
    const base = `${KEPT}/${rel.slice(DIR.length + 1)}`;
    const ext = path.posix.extname(base);
    for (let i = 0; ; i++) {
        const candidate = i ? `${base.slice(0, base.length - ext.length)}.${i}${ext}` : base;
        const { target } = await resolveInWorkspace(root, candidate);
        try {
            await fs.lstat(target);
        } catch (error) {
            if (error.code === "ENOENT") return target;
            throw error;
        }
    }
}

/** Retire les dossiers vides sous .frst-tmp/ (lui compris), sans suivre les liens. */
async function removeEmptyDirs(dir) {
    let entries;
    try {
        entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
        return;
    }
    for (const entry of entries) {
        if (entry.isDirectory()) await removeEmptyDirs(path.join(dir, entry.name));
    }
    await fs.rmdir(dir).catch(() => {});
}

/** Supprime (inchangé) ou met dans kept/ (modifié) les fichiers listés. Renvoie { removed, kept, errors }. */
async function settle(root, items) {
    const result = { removed: [], kept: [], errors: [] };
    for (const item of items) {
        try {
            const { target } = await resolveInWorkspace(root, item.rel);
            if ((await currentHash(target, item.mode)) === item.hash) {
                await fs.unlink(target);
                result.removed.push(item.rel);
                continue;
            }
            const destination = await keptTarget(root, item.rel);
            await fs.mkdir(path.dirname(destination), { recursive: true });
            await fs.rename(target, destination);
            result.kept.push(item.rel);
        } catch (error) {
            if (error.code !== "ENOENT") result.errors.push(`${item.rel} : ${error.message}`);
        }
    }
    await removeEmptyDirs(path.join(root, DIR));
    return result;
}

/** Fin de demande : traite les fichiers suivis par la session pour ce dossier. */
async function cleanupTemporary(root) {
    const result = { removed: [], kept: [], errors: [] };
    if (!root) return result;
    const entries = entriesOf(root);
    const items = [...entries.values()];
    entries.clear();
    Object.assign(result, await settle(root, items));
    persist(root);
    await removeEmptyDirs(path.join(root, DIR));
    return result;
}

function alive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error.code === "EPERM";
    }
}

/** Listes des autres sessions : [{ file, data (null si illisible), live }]. */
async function otherSessions(root) {
    let names;
    try {
        names = await fs.readdir(path.join(root, SESSIONS));
    } catch {
        return [];
    }
    const sessions = [];
    for (const name of names) {
        if (!name.endsWith(".json") || name === `${SESSION_ID}.json`) continue;
        const file = path.join(root, SESSIONS, name);
        let data = null;
        try {
            data = JSON.parse(await fs.readFile(file, "utf8"));
            if (!data || !Array.isArray(data.files)) data = null;
        } catch {
            data = null;
        }
        const live = Boolean(data) && alive(data.pid) && Date.now() - data.updatedAt < ORPHAN_AGE_MS;
        sessions.push({ file, data, live });
    }
    return sessions;
}

/**
 * Sessions orphelines (processus arrêté, ou liste inchangée depuis 24 h) : leurs fichiers
 * sont traités comme en fin de demande. Une fois par dossier et par processus.
 * Liste illisible : retirée sans toucher aux fichiers (on ne sait pas lesquels sont à nous).
 */
async function sweepOrphans(root) {
    const result = { removed: [], kept: [], errors: [] };
    if (!root || swept.has(root)) return result;
    swept.add(root);
    for (const session of await otherSessions(root)) {
        if (session.live) continue;
        const items = (session.data?.files || []).filter(item => typeof item?.rel === "string" && isTemporaryRel(item.rel));
        const part = await settle(root, items);
        for (const key of Object.keys(result)) result[key].push(...part[key]);
        await fs.rm(session.file, { force: true });
    }
    await removeEmptyDirs(path.join(root, DIR));
    return result;
}

/** Fichiers de .frst-tmp/ (hors .sessions/, et hors kept/ sauf demande) : Map(rel -> { size }). Liens non suivis. */
async function scan(root, { includeKept = false } = {}) {
    const files = new Map();
    async function walk(dir, rel) {
        let entries;
        try {
            entries = await fs.readdir(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            if (files.size >= MAX_SCAN) return;
            const childRel = `${rel}/${entry.name}`;
            if (childRel === SESSIONS || (!includeKept && childRel === KEPT)) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                await walk(full, childRel);
            } else if (entry.isFile() || entry.isSymbolicLink()) {
                const stat = await fs.lstat(full).catch(() => null);
                if (stat) files.set(childRel, { size: stat.size });
            }
        }
    }
    await walk(path.join(root, DIR), DIR);
    return files;
}

/** Avant un run_command : état de .frst-tmp/. */
function snapshot(root) {
    return scan(root);
}

/** Après un run_command : suit les fichiers apparus dans .frst-tmp/ pendant la commande. */
async function trackNewFiles(root, before) {
    const entries = entriesOf(root);
    const added = [];
    for (const rel of (await scan(root)).keys()) {
        if (before.has(rel) || entries.has(rel) || !isTemporaryRel(rel)) continue;
        try {
            const { target } = await resolveInWorkspace(root, rel);
            const stat = await fs.lstat(target);
            if (!stat.isFile()) continue;
            entries.set(rel, { rel, hash: hash(await fs.readFile(target)), mode: "bytes" });
            added.push(rel);
        } catch {
            // Fichier disparu ou hors du projet : ignoré.
        }
    }
    if (added.length) persist(root);
    return added;
}

/** /tmp : contenu de .frst-tmp/ avec l'origine de chaque fichier. */
async function listTemporary(root) {
    const mine = entriesOf(root);
    const others = new Set();
    for (const session of await otherSessions(root)) {
        if (session.live) for (const item of session.data.files) others.add(item.rel);
    }
    const owner = rel =>
        mine.has(rel) ? "session" :
        others.has(rel) ? "autre session" :
        rel.startsWith(`${KEPT}/`) ? "conservé" : "non suivi";
    return [...(await scan(root, { includeKept: true }))]
        .map(([rel, info]) => ({ rel, size: info.size, owner: owner(rel) }))
        .sort((a, b) => a.rel.localeCompare(b.rel));
}

/** /tmp clean : supprime tout sauf les fichiers des sessions en cours. Renvoie { removed, errors }. */
async function purgeTemporary(root) {
    const result = { removed: [], errors: [] };
    for (const item of await listTemporary(root)) {
        if (item.owner === "session" || item.owner === "autre session") continue;
        try {
            const { target } = await resolveInWorkspace(root, item.rel);
            await fs.unlink(target);
            result.removed.push(item.rel);
        } catch (error) {
            if (error.code !== "ENOENT") result.errors.push(`${item.rel} : ${error.message}`);
        }
    }
    await removeEmptyDirs(path.join(root, DIR));
    return result;
}

module.exports = {
    SESSION_ID,
    trackTemporary,
    cleanupTemporary,
    sweepOrphans,
    snapshot,
    trackNewFiles,
    listTemporary,
    purgeTemporary,
};
