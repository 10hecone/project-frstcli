"use strict";

/*
 * Codes d'erreur stables de l'API (docs/sdkapi.md, `error.code`) : message clair et action proposée.
 * Le message d'origine reste disponible dans error.rawMessage (mode debug, rapports de bogue).
 */

const ERROR_CODES = {
    CHAT_LOCKED: ["Cette conversation est verrouillée : une autre génération est en cours ou elle est ouverte ailleurs.", "Attends la fin de l'autre réponse, ou lance /new pour continuer dans une nouvelle conversation."],
    CHAT_DELETED: ["Cette conversation a été supprimée sur le serveur.", "Lance /new pour en ouvrir une nouvelle."],
    CHAT_ARCHIVED: ["Cette conversation est archivée.", "Désarchive-la depuis le site, ou lance /new."],
    CONTENT_POLICY_VIOLATION: ["La demande a été refusée par la politique de contenu.", "Reformule la demande ; elle ne sera pas renvoyée automatiquement."],
    MCP_TOO_MANY_TOOLS: ["Trop d'outils MCP sont exposés au modèle.", "Désactive des serveurs avec /mcp disable <nom>, puis renvoie le message."],
    UPSTREAM_UNREACHABLE: ["Le fournisseur du modèle est injoignable.", "Réessaie dans un instant ou change de modèle avec /model."],
    UPSTREAM_SERVER_ERROR: ["Le fournisseur du modèle a renvoyé une erreur interne.", "Réessaie dans un instant ou change de modèle avec /model."],
    UPSTREAM_TIMEOUT: ["Le modèle a mis trop de temps à répondre.", "Renvoie le message (« continue » suffit) ; si cela se répète, découpe la demande ou change de modèle avec /model."],
    BACKEND_TIMEOUT: ["Le serveur France Student a mis trop de temps à répondre.", "Renvoie le message dans un instant."],
    STREAM_LEASE_LOST: ["Le flux de réponse a été repris par une autre connexion (autre fenêtre ou relance).", "Ferme les autres sessions sur cette conversation, puis renvoie « continue »."],
    GENERATION_INTERRUPTED: ["La génération a été interrompue côté serveur avant la fin.", "Renvoie « continue » : la conversation est conservée, la réponse reprendra là où elle s'est arrêtée."],
    STREAM_RELAY_UNAVAILABLE: ["Le relais de flux du serveur est indisponible.", "Réessaie dans un instant."],
    STREAM_FAILED: ["Le flux de réponse a échoué.", "Renvoie le message ; si cela se répète, lance /new."]
};

function describeErrorCode(code) {
    const entry = ERROR_CODES[String(code || "")];
    return entry ? { message: entry[0], action: entry[1] } : null;
}

/** Remplace le message d'une erreur à code connu ; renvoie l'erreur (inchangée sinon). */
function explainErrorCode(error) {
    const known = error && describeErrorCode(error.code);
    if (!known || error.explained) return error;
    error.rawMessage = error.message;
    error.message = `${known.message} ${known.action} [${error.code}]`;
    error.explained = true;
    return error;
}

/** Code d'erreur dans un corps JSON de réponse HTTP ({ error: { code } } ou { code }). */
function codeFromBody(text) {
    try {
        const body = JSON.parse(text);
        const code = body?.error?.code ?? body?.code;
        return typeof code === "string" ? code : null;
    } catch {
        return null;
    }
}

module.exports = { ERROR_CODES, describeErrorCode, explainErrorCode, codeFromBody };
