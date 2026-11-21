"use strict";

/*
 * File d'attente des images renvoyées par les outils MCP (interface graphique seulement).
 * Sans enable() (TUI, tests), offer() refuse tout et mcp-call garde « non transmise ».
 * L'hôte vide la file au message suivant de l'utilisateur et joint les images (Files v2).
 */

// Choix de prudence, non confirmé par l'API : le client accepte 20 pièces jointes, la limite côté serveur est inconnue.
const MAX_MCP_IMAGES = 4;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"]);

let queue = null;

function enable() {
    if (!queue) queue = [];
}

/** Garde l'image d'un bloc MCP { mimeType, data (base64) } : true si elle sera jointe. */
function offer(block) {
    if (!queue || queue.length >= MAX_MCP_IMAGES) return false;
    const mime = String(block?.mimeType || "").toLowerCase();
    if (!IMAGE_TYPES.has(mime)) return false;
    const data = Buffer.from(String(block.data || ""), "base64");
    if (!data.length) return false;
    queue.push({ data, mime });
    return true;
}

/** Renvoie les images en attente [{ data: Buffer, mime }] et vide la file. */
function take() {
    const items = queue || [];
    if (queue) queue = [];
    return items;
}

module.exports = { MAX_MCP_IMAGES, enable, offer, take, clear: take };
