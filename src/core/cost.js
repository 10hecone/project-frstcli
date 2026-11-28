"use strict";

/*
 * /cost : volume envoyé pendant la session, par message et par outil.
 * Les caractères des outils sont ceux réellement renvoyés au modèle (après fitOutputs).
 */

const MAX_MESSAGES = 50;
const CHARS_PER_TOKEN = 3.5;

const messages = [];
const tools = new Map();

const fmt = n => Math.round(n).toLocaleString("fr-FR");

/** Une ronde d'outils : calls et results ont le même ordre (un résultat par appel). */
function recordTools(calls, results) {
    calls.forEach((call, i) => {
        const entry = tools.get(call.name) || { calls: 0, chars: 0 };
        entry.calls++;
        entry.chars += String(results[i]?.output ?? "").length;
        tools.set(call.name, entry);
    });
}

/** Un message utilisateur : différence de api.usage entre avant et après. */
function recordMessage(input, before, after) {
    const requests = after.requests - before.requests;
    if (!(requests > 0)) return;
    const label = String(input).replace(/\s+/g, " ").trim();
    messages.push({
        label: label.length > 50 ? `${label.slice(0, 49)}…` : label,
        requests,
        chars: after.chars - before.chars
    });
    if (messages.length > MAX_MESSAGES) messages.shift();
}

/** Lignes affichées par /cost. */
function describeCost() {
    if (!messages.length) return ["Aucun message envoyé pendant cette session."];
    const lines = ["Par message (caractères envoyés, ≈ tokens) :"];
    messages.forEach((m, i) => lines.push(`  ${i + 1}. ${fmt(m.chars)} car. (≈ ${fmt(m.chars / CHARS_PER_TOKEN)}), ${m.requests} requête(s) : ${m.label}`));
    const ranked = [...tools].sort((a, b) => b[1].chars - a[1].chars);
    if (ranked.length) {
        const total = ranked.reduce((sum, [, t]) => sum + t.chars, 0) || 1;
        lines.push("Par outil (résultats renvoyés au modèle) :");
        for (const [name, t] of ranked) {
            lines.push(`  ${name} : ${fmt(t.chars)} car. en ${t.calls} appel(s), ${Math.round((t.chars / total) * 100)} %`);
        }
    }
    return lines;
}

function resetCost() {
    messages.length = 0;
    tools.clear();
}

module.exports = { recordTools, recordMessage, describeCost, resetCost };
