"use strict";

/*
 * Résumé de la sortie console de Roblox Studio (résultats MCP).
 * Les erreurs répétées (même message, horodatage ignoré) sont regroupées :
 * la première occurrence garde sa pile d'appel et reçoit « [xN] », les suivantes disparaissent.
 * Les lignes ordinaires identiques et consécutives sont regroupées de la même façon.
 * Un texte sans marqueur Roblox est renvoyé tel quel.
 */

// « 12:00:01.123  » ou « 12:00:01.123 - » en tête de ligne (format de la fenêtre Output).
const TIMESTAMP = /^\s*\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\s*(?:-\s+)?/;
const STACK_LINE = /^(?:Stack Begin|Stack End|Script '[^']*', Line \d+)/;
const SCRIPT_ERROR = /^(?:\[[\w ]+\]\s*)?[\w.\- ]+:\d+: /;
const ERROR_TAG = /^\[(?:error|messageerror|erreur)\]/i;
const ROBLOX_MARKER = /Stack Begin|Script '[^']*', Line \d+|^\s*(?:\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\s+)?(?:\[[\w ]+\]\s*)?(?:ServerScriptService|ReplicatedStorage|StarterPlayer|StarterGui|Workspace|Players)\.[\w.]+:\d+: /m;

const keyOf = line => line.replace(TIMESTAMP, "").trim();

function isStackLine(line) {
    return STACK_LINE.test(keyOf(line));
}

function isErrorHead(line) {
    const key = keyOf(line);
    return SCRIPT_ERROR.test(key) || ERROR_TAG.test(key);
}

// Découpe en blocs : une ligne suivie des lignes de pile qui s'y rattachent.
function blocksOf(lines) {
    const blocks = [];
    for (const line of lines) {
        const last = blocks[blocks.length - 1];
        if (last && isStackLine(line)) last.stack.push(line);
        else blocks.push({ head: line, stack: [] });
    }
    return blocks;
}

function looksLikeStudioConsole(text) {
    return ROBLOX_MARKER.test(String(text || ""));
}

/** Renvoie { text, grouped } ; grouped = nombre d'occurrences retirées. */
function summarizeStudioConsole(text) {
    const source = String(text ?? "");
    if (!looksLikeStudioConsole(source)) return { text: source, grouped: 0 };

    const blocks = blocksOf(source.split("\n"));
    const kept = [];
    const errors = new Map();
    let grouped = 0;

    for (const block of blocks) {
        const key = keyOf(block.head);
        const isError = block.stack.length > 0 || isErrorHead(block.head);
        if (isError && key) {
            const first = errors.get(key);
            if (first) {
                first.count++;
                grouped++;
                continue;
            }
            const entry = { ...block, count: 1 };
            errors.set(key, entry);
            kept.push(entry);
            continue;
        }
        const previous = kept[kept.length - 1];
        if (previous && !previous.stack.length && !errors.has(keyOf(previous.head)) && key && keyOf(previous.head) === key) {
            previous.count++;
            grouped++;
            continue;
        }
        kept.push({ ...block, count: 1 });
    }

    if (!grouped) return { text: source, grouped: 0 };
    const out = [];
    for (const block of kept) {
        out.push(block.count > 1 ? `${block.head} [x${block.count}]` : block.head);
        out.push(...block.stack);
    }
    out.push(`[console Studio : ${grouped} répétition(s) regroupée(s), pile d'appel de la première occurrence conservée]`);
    return { text: out.join("\n"), grouped };
}

module.exports = { summarizeStudioConsole, looksLikeStudioConsole };
