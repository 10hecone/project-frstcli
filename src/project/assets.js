"use strict";

/*
 * Inventaire des identifiants d'assets Roblox (/assets).
 * Cherche rbxassetid://<id> (et roblox.com/asset/?id=<id>) dans le code du projet,
 * signale les identifiants écrits à plusieurs endroits et ceux absents du fichier de référence
 * (assets.json, Assets.luau ou Assets.lua, le premier trouvé).
 */

const fs = require("node:fs/promises");
const path = require("node:path");

const { CONFIG } = require("../config");
const { normalizeRelative } = require("../tools/security");

const ASSET_RE = /rbxassetid:\/\/(\d+)|roblox\.com\/asset\/?\?id=(\d+)/gi;
const EXTENSIONS = new Set([".lua", ".luau", ".json", ".toml", ".rbxmx", ".rbxlx", ".txt", ".md", ".csv"]);
const REFERENCE_NAMES = ["assets.json", "assets.luau", "assets.lua"];
const MAX_FILES = 5000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_LISTED = 20;

async function listFiles(root) {
    const files = [];
    async function visit(absDir, rel) {
        let entries;
        try {
            entries = await fs.readdir(absDir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            if (files.length >= MAX_FILES) return;
            if (entry.isSymbolicLink()) continue;
            if (entry.isDirectory() && (CONFIG.contextIgnoredDirs || []).includes(entry.name)) continue;
            const childRel = rel ? `${rel}/${entry.name}` : entry.name;
            try {
                normalizeRelative(childRel); // exclut .git, node_modules, .env, clés...
            } catch {
                continue;
            }
            const abs = path.join(absDir, entry.name);
            if (entry.isDirectory()) await visit(abs, childRel);
            else if (entry.isFile() && EXTENSIONS.has(path.extname(entry.name).toLowerCase())) files.push({ rel: childRel, abs });
        }
    }
    await visit(root, "");
    return files;
}

function findIds(text) {
    const found = [];
    const lines = String(text).split("\n");
    lines.forEach((line, index) => {
        for (const match of line.matchAll(ASSET_RE)) found.push({ id: match[1] || match[2], line: index + 1 });
    });
    return found;
}

/** Renvoie { files, ids: Map<id, [{ file, line }]>, reference: { file, ids:Set } | null }. */
async function scanAssets(root) {
    const files = await listFiles(root);
    const ids = new Map();
    let reference = null;
    for (const file of files) {
        let text;
        try {
            const info = await fs.stat(file.abs);
            if (info.size > MAX_BYTES) continue;
            text = await fs.readFile(file.abs, "utf8");
        } catch {
            continue;
        }
        const found = findIds(text);
        const isReference = !reference && REFERENCE_NAMES.includes(path.basename(file.rel).toLowerCase());
        if (isReference) {
            reference = { file: file.rel, ids: new Set(found.map(item => item.id)) };
            // Le fichier de référence peut lister les identifiants sans préfixe (nombres seuls).
            for (const match of text.matchAll(/\b\d{6,}\b/g)) reference.ids.add(match[0]);
            continue;
        }
        for (const item of found) {
            if (!ids.has(item.id)) ids.set(item.id, []);
            ids.get(item.id).push({ file: file.rel, line: item.line });
        }
    }
    return { files: files.length, ids, reference };
}

const where = places => places.slice(0, 3).map(p => `${p.file}:${p.line}`).join(", ") + (places.length > 3 ? `, … (+${places.length - 3})` : "");

/** Lignes affichées par /assets. */
function describeAssets({ files, ids, reference }) {
    const lines = [];
    const refText = reference ? `référence : ${reference.file} (${reference.ids.size} identifiant(s))` : "pas de fichier de référence (assets.json, Assets.luau ou Assets.lua)";
    lines.push(`${ids.size} identifiant(s) rbxassetid dans ${files} fichier(s) examiné(s) ; ${refText}.`);
    if (!ids.size) return lines;

    const duplicates = [...ids.entries()].filter(([, places]) => places.length > 1).sort((a, b) => b[1].length - a[1].length);
    if (duplicates.length) {
        lines.push(`Écrits à plusieurs endroits (${duplicates.length}) : à centraliser dans un module d'assets.`);
        for (const [id, places] of duplicates.slice(0, MAX_LISTED)) lines.push(`  ${id} ×${places.length} : ${where(places)}`);
        if (duplicates.length > MAX_LISTED) lines.push(`  … ${duplicates.length - MAX_LISTED} de plus`);
    } else {
        lines.push("Aucun identifiant écrit à plusieurs endroits.");
    }

    if (reference) {
        const missing = [...ids.entries()].filter(([id]) => !reference.ids.has(id));
        if (missing.length) {
            lines.push(`Absents de ${reference.file} (${missing.length}) :`);
            for (const [id, places] of missing.slice(0, MAX_LISTED)) lines.push(`  ${id} : ${where(places)}`);
            if (missing.length > MAX_LISTED) lines.push(`  … ${missing.length - MAX_LISTED} de plus`);
        } else {
            lines.push(`Tous présents dans ${reference.file}.`);
        }
    }
    return lines;
}

module.exports = { scanAssets, describeAssets, findIds };
