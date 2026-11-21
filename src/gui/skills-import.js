"use strict";

/**
 * Import d'un skill depuis l'ordinateur (.skill ou .md), puis publication sur France Student.
 * Le renderer ne manipule ni chemin ni octets : il reçoit un aperçu et un jeton ; le skill lu reste
 * en mémoire ici jusqu'à la publication ou l'annulation (un seul skill en attente à la fois).
 */

const crypto = require("node:crypto");

const archive = require("./skill-archive");

function createSkillImporter({ api, normalize = (skill) => skill, read = archive.readSkill }) {
    let pending = null;
    let publishing = false;

    /** Message lisible pour une erreur de lecture (SkillError : déjà rédigé ; sinon erreur système). */
    function readFailure(error) {
        if (error instanceof archive.SkillError) return error.message;
        if (error && error.code === "ENOENT") return "Fichier introuvable.";
        return `Lecture impossible : ${error && error.message ? error.message : String(error)}`;
    }

    /** Message lisible pour un refus de l'API. */
    function publishFailure(error, name) {
        const status = error && error.status;
        if (status === 409) {
            return `Un skill « ${name} » existe déjà sur France Student : change « name: » dans SKILL.md ou supprime l'ancien.`;
        }
        if (status === 413) return "Le skill est trop volumineux pour l'API.";
        if (status === 401 || status === 403) return "Accès refusé : reconnecte-toi à France Student.";
        return error && error.message ? error.message : String(error);
    }

    /** Lit le fichier et prépare l'aperçu : { ok, token, preview } ou { ok: false, reason }. */
    async function preview(filePath) {
        try {
            const skill = await read(String(filePath));
            pending = { token: crypto.randomUUID(), skill };
            return { ok: true, token: pending.token, preview: archive.toPreview(skill) };
        } catch (error) {
            pending = null;
            return { ok: false, reason: readFailure(error) };
        }
    }

    /** Publie le skill en attente (POST /skills). En cas d'échec il reste en attente : on peut réessayer. */
    async function install(token) {
        if (!pending || pending.token !== String(token)) {
            return { ok: false, reason: "Aucun skill en attente : choisis de nouveau le fichier." };
        }
        if (publishing) return { ok: false, reason: "Publication déjà en cours." };
        const { skill } = pending;
        publishing = true;
        try {
            const created = await api().uploadSkill(skill.slug, skill.files);
            pending = null;
            const data = created && created.data && !created.id ? created.data : created;
            return { ok: true, name: skill.name, skill: normalize(data) };
        } catch (error) {
            return { ok: false, reason: publishFailure(error, skill.name) };
        } finally {
            publishing = false;
        }
    }

    /** Abandonne le skill en attente (fenêtre fermée). */
    function cancel(token) {
        if (pending && pending.token === String(token)) pending = null;
        return { ok: true };
    }

    return { preview, install, cancel };
}

module.exports = { createSkillImporter };
