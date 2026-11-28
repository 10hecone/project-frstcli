"use strict";

/**
 * Relevé des diagnostics de linters (selene, luau-lsp analyze) au fil du flux :
 * quand une longue sortie est coupée, le modèle garde le compte par règle et par fichier
 * (« 42 × unused_variable ») au lieu de quelques lignes du début et de la fin.
 */

const MAX_ENTRIES = 10;
// selene : « warning[unused_variable]: … » ; en --display-style quiet, précédé de « fichier:l:c: ».
const SELENE_RE = /^(?:(.+?):\d+:\d+: )?(?:warning|error)\[([\w-]+)\]/;
// selene (affichage complet) : emplacement sur la ligne « ┌─ fichier:l:c » qui suit.
const LOCATION_RE = /^\s*┌─ (.+?):\d+:\d+/;
// luau-lsp analyze : « fichier(l,c): TypeError: … ».
const LUAU_RE = /^(.+?)\(\d+,\d+\): ([A-Za-z]+): /;

function createLintDigest() {
    let pending = "";
    let total = 0;
    let waitingFile = false;
    const rules = new Map();
    const files = new Map();
    const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);

    function line(raw) {
        const text = raw.replace(/\r$/, "");
        const luau = LUAU_RE.exec(text);
        const selene = luau ? null : SELENE_RE.exec(text);
        if (luau || selene) {
            total += 1;
            bump(rules, luau ? luau[2] : selene[2]);
            const file = luau ? luau[1] : selene[1];
            if (file) bump(files, file.trim());
            waitingFile = !file;
            return;
        }
        const location = waitingFile ? LOCATION_RE.exec(text) : null;
        if (location) {
            bump(files, location[1].trim());
            waitingFile = false;
        }
    }

    const top = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, MAX_ENTRIES);

    return {
        push(text) {
            pending += text;
            const parts = pending.split("\n");
            pending = parts.pop();
            for (const part of parts) line(part);
        },

        /** Ligne de bilan, ou null sans diagnostic reconnu. */
        render() {
            if (pending) {
                line(pending);
                pending = "";
            }
            if (!total) return null;
            const byRule = top(rules).map(([rule, n]) => `${n} × ${rule}`).join(", ");
            const byFile = top(files).map(([file, n]) => `${file} (${n})`).join(", ");
            return `[diagnostics : ${total} ; par règle : ${byRule}${byFile ? ` ; par fichier : ${byFile}` : ""}]`;
        }
    };
}

module.exports = { createLintDigest };
