"use strict";

/**
 * Lecture des skills importés depuis l'ordinateur : fichiers .skill (archive ZIP contenant un
 * dossier avec SKILL.md) ou fichiers .md seuls. Sans Electron ni réseau : testable avec node --test.
 *
 * Résultat de readSkill : { kind, fileName, name, slug, description, files, totalBytes, notes, body }
 * - files : [{ path, data }] avec le chemin relatif à la racine du skill (SKILL.md à la racine) ;
 * - body : contenu de SKILL.md sans l'en-tête, pour l'aperçu.
 * Le contenu de l'archive est une donnée non fiable : chemins, tailles et nombre de fichiers sont bornés.
 */

const fs = require("node:fs/promises");
const path = require("node:path");
const zlib = require("node:zlib");

const MAX_ARCHIVE_BYTES = 10 * 1024 * 1024;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 100;
const MAX_NAME_CHARS = 64;
const MAX_DESCRIPTION_CHARS = 1024;
const PREVIEW_CHARS = 4000;

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

class SkillError extends Error {}

/** Chemin d'archive sûr (« a/b.txt ») ou null s'il faut l'ignorer ; lève une erreur s'il est dangereux. */
function safePath(raw) {
    const name = String(raw).replace(/\\/g, "/");
    if (!name || name.endsWith("/")) return null;
    if (name.includes("\0")) throw new SkillError("L'archive contient un nom de fichier invalide.");
    if (name.startsWith("/") || /^[A-Za-z]:/.test(name)) {
        throw new SkillError(`Chemin absolu refusé dans l'archive : ${name}`);
    }
    const parts = name.split("/").filter((part) => part && part !== ".");
    if (parts.includes("..")) throw new SkillError(`Chemin refusé dans l'archive : ${name}`);
    if (parts[0] === "__MACOSX" || parts[parts.length - 1] === ".DS_Store") return null;
    return parts.length ? parts.join("/") : null;
}

/** Décompresse une entrée (méthode stockée ou deflate) avec une taille de sortie bornée. */
function inflateEntry(raw, method, name) {
    if (method === 0) return raw;
    if (method !== 8) throw new SkillError(`Méthode de compression non prise en charge pour ${name}.`);
    try {
        return zlib.inflateRawSync(raw, { maxOutputLength: MAX_FILE_BYTES });
    } catch {
        throw new SkillError(`Impossible de décompresser ${name}.`);
    }
}

/** Position de la fin du répertoire central (EOCD), ou -1. */
function findEnd(buffer) {
    const minEnd = Math.max(0, buffer.length - 22 - 0xffff);
    for (let i = buffer.length - 22; i >= minEnd; i--) {
        if (buffer.readUInt32LE(i) === SIG_EOCD) return i;
    }
    return -1;
}

/** Entrées { path, data } d'une archive ZIP (méthodes stockée et deflate ; ni chiffrement ni ZIP64). */
function readZip(buffer) {
    const end = findEnd(buffer);
    if (end < 0) throw new SkillError("Archive .skill illisible (ce n'est pas un ZIP valide).");

    const count = buffer.readUInt16LE(end + 10);
    let offset = buffer.readUInt32LE(end + 16);
    if (count === 0xffff || offset === 0xffffffff) throw new SkillError("Archive ZIP64 non prise en charge.");
    if (count > MAX_FILES * 4) throw new SkillError("Archive trop volumineuse (trop d'entrées).");

    const entries = [];
    let total = 0;
    for (let n = 0; n < count; n++) {
        if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== SIG_CENTRAL) {
            throw new SkillError("Archive ZIP corrompue (répertoire central).");
        }
        const flags = buffer.readUInt16LE(offset + 8);
        const method = buffer.readUInt16LE(offset + 10);
        const compressed = buffer.readUInt32LE(offset + 20);
        const size = buffer.readUInt32LE(offset + 24);
        const nameLength = buffer.readUInt16LE(offset + 28);
        const extraLength = buffer.readUInt16LE(offset + 30);
        const commentLength = buffer.readUInt16LE(offset + 32);
        const localOffset = buffer.readUInt32LE(offset + 42);
        const rawName = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
        offset += 46 + nameLength + extraLength + commentLength;

        const name = safePath(rawName);
        if (!name) continue;
        if (flags & 1) throw new SkillError("Archive chiffrée non prise en charge.");
        if (size > MAX_FILE_BYTES) throw new SkillError(`${name} dépasse ${MAX_FILE_BYTES / 1024 / 1024} Mo.`);
        total += size;
        if (total > MAX_TOTAL_BYTES) throw new SkillError("Contenu de l'archive trop volumineux.");

        if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== SIG_LOCAL) {
            throw new SkillError(`Archive ZIP corrompue (${name}).`);
        }
        const nameLocal = buffer.readUInt16LE(localOffset + 26);
        const extraLocal = buffer.readUInt16LE(localOffset + 28);
        const start = localOffset + 30 + nameLocal + extraLocal;
        const data = inflateEntry(buffer.subarray(start, start + compressed), method, name);
        if (data.length !== size) throw new SkillError(`Taille inattendue pour ${name} (archive corrompue).`);
        entries.push({ path: name, data });
        if (entries.length > MAX_FILES) throw new SkillError(`Trop de fichiers (${MAX_FILES} au maximum).`);
    }
    return entries;
}

/** Sépare l'en-tête YAML (---) du reste : { meta, body, hasHeader }. Lecture simple clé: valeur. */
function parseFrontmatter(text) {
    const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
    if (!match) return { meta: {}, body: text, hasHeader: false };

    const meta = {};
    const lines = match[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const entry = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(lines[i]);
        if (!entry) continue;
        let value = entry[2].trim();
        const block = /^[>|][+-]?$/.test(value);
        const parts = block || !value ? [] : [value];
        // Suite de la valeur : lignes indentées (bloc replié, ou valeur sur plusieurs lignes).
        while (i + 1 < lines.length && /^[ \t]+\S/.test(lines[i + 1])) parts.push(lines[++i].trim());
        value = parts.join(" ").trim();
        if (value.length >= 2 && /^(".*"|'.*')$/.test(value)) value = value.slice(1, -1);
        meta[entry[1].toLowerCase()] = value;
    }
    return { meta, body: text.slice(match[0].length), hasHeader: true };
}

/** « Mon Skill Roblox! » → « mon-skill-roblox » (minuscules, chiffres, tirets ; 64 caractères au plus). */
function slugify(value) {
    return String(value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, MAX_NAME_CHARS)
        .replace(/-+$/, "");
}

/** Premier paragraphe utile du corps Markdown (hors titres, code, tableaux), pour une description absente. */
function guessDescription(body) {
    for (const block of body.split(/\r?\n\s*\r?\n/)) {
        const line = block.trim();
        if (!line || /^(#|```|~~~|---|\|)/.test(line)) continue;
        return line.replace(/\s+/g, " ").slice(0, 300);
    }
    return "";
}

/** Complète l'en-tête de SKILL.md (name, description) sans toucher aux autres champs. */
function withHeader(text, name, description, parsed) {
    const quote = (value) => JSON.stringify(String(value));
    if (!parsed.hasHeader) {
        return `---\nname: ${name}\ndescription: ${quote(description)}\n---\n\n${text.replace(/^\s+/, "")}`;
    }
    const missing = [];
    if (!parsed.meta.name) missing.push(`name: ${name}`);
    if (!parsed.meta.description) missing.push(`description: ${quote(description)}`);
    if (!missing.length) return text;
    return text.replace(/^---[ \t]*\r?\n/, `---\n${missing.join("\n")}\n`);
}

/** Remplace la valeur de la ligne « name: » dans l'en-tête uniquement. */
function renameInHeader(text, name) {
    const swap = (all, open, header, close) => open + header.replace(/^name:[ \t]*.*$/m, `name: ${name}`) + close;
    return text.replace(/^(---[ \t]*\r?\n)([\s\S]*?)(\r?\n---)/, swap);
}

/** Racine du skill dans l'archive : dossier contenant SKILL.md (racine ou un seul niveau). */
function findRoot(entries) {
    const found = entries
        .filter((entry) => /(^|\/)skill\.md$/i.test(entry.path) && entry.path.split("/").length <= 2)
        .sort((a, b) => a.path.length - b.path.length)[0];
    if (!found) throw new SkillError("SKILL.md introuvable dans l'archive (à la racine ou dans un seul dossier).");
    const slash = found.path.lastIndexOf("/");
    return { root: slash < 0 ? "" : found.path.slice(0, slash + 1), entry: found };
}

/** Nom, description et SKILL.md normalisé à partir du texte ; notes = conversions faites. */
function describe(text, fallbackName) {
    const parsed = parseFrontmatter(text);
    const notes = [];
    const name = slugify(parsed.meta.name) || slugify(fallbackName);
    if (!name) throw new SkillError("Nom du skill introuvable : ajoute « name: » dans l'en-tête de SKILL.md.");
    if (parsed.meta.name && parsed.meta.name !== name) {
        notes.push(`Nom « ${parsed.meta.name} » converti en « ${name} ».`);
    }
    let description = (parsed.meta.description || "").slice(0, MAX_DESCRIPTION_CHARS);
    if (!description) {
        description = guessDescription(parsed.body) || `Skill ${name}`;
        notes.push("Description absente : générée à partir du contenu.");
    }
    let skillMd = withHeader(text, name, description, parsed);
    if (parsed.hasHeader && parsed.meta.name && parsed.meta.name !== name) {
        // Le dossier d'envoi et le nom de l'en-tête doivent correspondre.
        skillMd = renameInHeader(skillMd, name);
    }
    return { skillMd, name, slug: name, description, body: parsed.body.trim(), notes };
}

function isZipBuffer(buffer) {
    if (buffer.length < 4) return false;
    const signature = buffer.readUInt32LE(0);
    return signature === SIG_LOCAL || (buffer.length >= 22 && signature === SIG_EOCD);
}

/** Lit un .skill (ZIP) ou un .md depuis un tampon. */
function parseSkill(buffer, fileName) {
    const base = path.basename(String(fileName || "skill"));
    const extension = path.extname(base).toLowerCase();
    const stem = base.slice(0, base.length - extension.length);

    if (!isZipBuffer(buffer)) {
        if (extension === ".skill" || extension === ".zip") {
            throw new SkillError(`${base} n'est pas une archive ZIP valide.`);
        }
        if (buffer.length > MAX_FILE_BYTES) throw new SkillError(`${base} dépasse ${MAX_FILE_BYTES / 1024 / 1024} Mo.`);
        if (buffer.includes(0)) throw new SkillError(`${base} n'est pas un fichier texte.`);
        const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
        if (!text.trim()) throw new SkillError(`${base} est vide.`);
        const info = describe(text, stem);
        const files = [{ path: "SKILL.md", data: Buffer.from(info.skillMd, "utf8") }];
        return { kind: "md", fileName: base, ...info, files, totalBytes: files[0].data.length };
    }

    const entries = readZip(buffer);
    const { root, entry } = findRoot(entries);
    const text = entry.data.toString("utf8").replace(/^\uFEFF/, "");
    const info = describe(text, root.replace(/\/$/, "") || stem);
    const files = entries
        .filter((item) => item.path.startsWith(root) && item !== entry)
        .map((item) => ({ path: item.path.slice(root.length), data: item.data }));
    files.unshift({ path: "SKILL.md", data: Buffer.from(info.skillMd, "utf8") });
    const skipped = entries.length - files.length;
    if (skipped > 0) info.notes.push(`${skipped} fichier(s) hors du dossier du skill ignoré(s).`);
    const totalBytes = files.reduce((sum, file) => sum + file.data.length, 0);
    return { kind: "skill", fileName: base, ...info, files, totalBytes };
}

/** Lit un fichier du disque (taille bornée avant lecture). */
async function readSkill(filePath) {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) throw new SkillError(`${path.basename(filePath)} n'est pas un fichier.`);
    if (stat.size > MAX_ARCHIVE_BYTES) {
        throw new SkillError(`${path.basename(filePath)} dépasse ${MAX_ARCHIVE_BYTES / 1024 / 1024} Mo.`);
    }
    return parseSkill(await fs.readFile(filePath), path.basename(filePath));
}

/** Version lisible, sans contenu binaire : ce qui est montré dans la fenêtre avant publication. */
function toPreview(skill) {
    return {
        kind: skill.kind,
        fileName: skill.fileName,
        name: skill.name,
        description: skill.description,
        body: skill.body.slice(0, PREVIEW_CHARS),
        bodyTruncated: skill.body.length > PREVIEW_CHARS,
        files: skill.files.map((file) => ({ path: file.path, bytes: file.data.length })),
        totalBytes: skill.totalBytes,
        notes: skill.notes
    };
}

module.exports = {
    SkillError,
    readSkill,
    parseSkill,
    parseFrontmatter,
    toPreview,
    slugify,
    MAX_ARCHIVE_BYTES,
    MAX_FILES
};
