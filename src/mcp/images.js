"use strict";

/*
 * File d'attente des images renvoyées par les outils MCP (GUI et TUI).
 * Sans enable() (tests, mode sans projet), offer() refuse tout et mcp-call garde « non transmise ».
 * L'hôte vide la file au message suivant de l'utilisateur et joint les images (Files v2).
 */

// Choix de prudence, non confirmé par l'API : le client accepte 20 pièces jointes, la limite côté serveur est inconnue.
const MAX_MCP_IMAGES = 4;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"]);

let queue = null;

function enable() {
    if (!queue) queue = [];
}

// Types annoncés de façon non standard par certains serveurs (ex. « image/jpg »).
const ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
    "image/x-png": "image/png",
    "image/x-ms-bmp": "image/bmp",
    "image/x-bmp": "image/bmp"
};

/** Type réel d'après les premiers octets (signature), ou null. */
function sniff(data) {
    if (data.length >= 8 && data.readUInt32BE(0) === 0x89504e47) return "image/png";
    if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
    if (data.length >= 6 && data.toString("latin1", 0, 4) === "GIF8") return "image/gif";
    if (data.length >= 12 && data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
    if (data.length >= 2 && data.toString("latin1", 0, 2) === "BM") return "image/bmp";
    return null;
}

/** Décode le base64 d'un bloc, avec ou sans préfixe « data:image/...;base64, ». */
function decode(value) {
    const raw = String(value || "").trim().replace(/^data:[^,]*;base64,/i, "").replace(/\s+/g, "");
    return raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
}

/**
 * Garde une image MCP : bloc image { mimeType, data } ou ressource { mimeType, blob } (base64).
 * Le type vient des octets quand ils sont reconnus (type annoncé absent ou faux), sinon du type annoncé.
 * Renvoie true si l'image sera jointe.
 */
function offer(block) {
    if (!queue || queue.length >= MAX_MCP_IMAGES || !block) return false;
    const declared = String(block.mimeType || "").toLowerCase().split(";")[0].trim();
    const announced = ALIASES[declared] || declared;
    // Un type annoncé non image (texte, pdf, audio…) n'est jamais joint.
    if (announced && !announced.startsWith("image/")) return false;
    const data = decode(block.data ?? block.blob);
    if (!data.length) return false;
    const mime = sniff(data) || (IMAGE_TYPES.has(announced) ? announced : null);
    if (!mime) return false;
    queue.push({ data, mime });
    return true;
}

/** Renvoie les images en attente [{ data: Buffer, mime }] et vide la file. */
function take() {
    const items = queue || [];
    if (queue) queue = [];
    return items;
}

// Envoi des images en attente (Files v2), fourni par l'application : async () => ids.
let uploader = null;

function setUploader(fn) {
    uploader = typeof fn === "function" ? fn : null;
}

/**
 * Envoie les images en attente et renvoie leurs ids, pour les joindre aux résultats
 * d'outils du même tour (computer use : l'IA voit sa capture tout de suite).
 * Sans uploader (tests) ou file vide : []. Ne lève jamais.
 */
async function resultFiles() {
    if (!uploader || !queue || queue.length === 0) return [];
    try {
        const ids = await uploader();
        return Array.isArray(ids) ? ids.filter(id => typeof id === "string" && id) : [];
    } catch {
        return [];
    }
}

/** Identifiant d'un FileObject (réponse de POST /filesv2, éventuellement enveloppée dans data). */
function fileId(file) {
    const data = file && typeof file.data === "object" && file.data ? file.data : file;
    const id = data && (data.id || data.fileId || data.file_id);
    return id ? String(id) : null;
}

/**
 * Envoi par fichiers temporaires (TUI) : uploadFile(chemin) → FileObject.
 * Une image refusée est ignorée : la suite de l'envoi continue.
 */
function fileUploader(uploadFile) {
    return async () => {
        const fsp = require("fs/promises");
        const os = require("os");
        const path = require("path");
        const ids = [];
        for (const { data, mime } of take()) {
            let dir = null;
            try {
                dir = await fsp.mkdtemp(path.join(os.tmpdir(), "frst-mcp-"));
                const target = path.join(dir, `capture.${mime.split("/")[1].replace("jpeg", "jpg")}`);
                await fsp.writeFile(target, data);
                const id = fileId(await uploadFile(target));
                if (id) ids.push(id);
            } catch {
                // Image refusée ou réseau indisponible : le résultat d'outil part sans elle.
            } finally {
                if (dir) await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
            }
        }
        return ids;
    };
}

module.exports = { MAX_MCP_IMAGES, enable, offer, take, clear: take, setUploader, fileUploader, resultFiles };
