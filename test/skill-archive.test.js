"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");

const {
    SkillError,
    readSkill,
    parseSkill,
    parseFrontmatter,
    toPreview,
    slugify,
    MAX_FILES
} = require("../src/gui/skill-archive");
const { createSkillImporter } = require("../src/gui/skills-import");

// ---- Fabrique de ZIP en mémoire (le format .skill est une archive ZIP) ----

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function crc32(buffer) {
    let crc = 0xffffffff;
    for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

/** entries : { "dossier/SKILL.md": "texte" | Buffer } ; stored : sans compression. */
function buildZip(entries, { stored = false } = {}) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, content] of Object.entries(entries)) {
        const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
        const method = stored ? 0 : 8;
        const packed = stored ? data : zlib.deflateRawSync(data);
        const nameBuffer = Buffer.from(name, "utf8");

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(method, 8);
        local.writeUInt32LE(crc32(data), 14);
        local.writeUInt32LE(packed.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBuffer.length, 26);
        locals.push(local, nameBuffer, packed);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(method, 10);
        central.writeUInt32LE(crc32(data), 16);
        central.writeUInt32LE(packed.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(nameBuffer.length, 28);
        central.writeUInt32LE(offset, 42);
        centrals.push(central, nameBuffer);

        offset += local.length + nameBuffer.length + packed.length;
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(entries).length, 8);
    end.writeUInt16LE(Object.keys(entries).length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}

const SKILL_MD = [
    "---",
    "name: roblox-scripting",
    "description: Écrit des scripts Luau pour Roblox.",
    "---",
    "",
    "# Roblox",
    "",
    "Utilise Luau et les services Roblox."
].join("\n");

const byPath = (skill) => Object.fromEntries(skill.files.map((file) => [file.path, file.data.toString("utf8")]));

// ---- Lecture des .skill ----

test("skill : .skill avec dossier racine, fichiers annexes conservés", () => {
    const zip = buildZip({
        "roblox-scripting/": "",
        "roblox-scripting/SKILL.md": SKILL_MD,
        "roblox-scripting/references/api.md": "# API",
        "roblox-scripting/scripts/outil.lua": "print('x')",
        "__MACOSX/._SKILL.md": "bruit"
    });
    const skill = parseSkill(zip, "roblox-scripting.skill");
    assert.equal(skill.kind, "skill");
    assert.equal(skill.name, "roblox-scripting");
    assert.equal(skill.slug, "roblox-scripting");
    assert.equal(skill.description, "Écrit des scripts Luau pour Roblox.");
    assert.deepEqual(skill.files.map((file) => file.path).sort(), ["SKILL.md", "references/api.md", "scripts/outil.lua"]);
    assert.equal(byPath(skill)["references/api.md"], "# API");
    assert.match(skill.body, /^# Roblox/);
    assert.deepEqual(skill.notes, []);
});

test("skill : .skill avec SKILL.md à la racine et entrées non compressées", () => {
    const skill = parseSkill(buildZip({ "SKILL.md": SKILL_MD, "notes.txt": "n" }, { stored: true }), "x.skill");
    assert.equal(skill.name, "roblox-scripting");
    assert.deepEqual(skill.files.map((file) => file.path).sort(), ["SKILL.md", "notes.txt"]);
    assert.equal(skill.totalBytes, skill.files.reduce((sum, file) => sum + file.data.length, 0));
});

test("skill : .skill sans SKILL.md, fichier non ZIP et archive tronquée refusés", () => {
    assert.throws(() => parseSkill(buildZip({ "a/lisez-moi.md": "x" }), "a.skill"), /SKILL\.md introuvable/);
    assert.throws(() => parseSkill(Buffer.from("# pas un zip"), "a.skill"), /pas une archive ZIP/);
    const zip = buildZip({ "SKILL.md": SKILL_MD });
    assert.throws(() => parseSkill(zip.subarray(0, zip.length - 10), "a.skill"), SkillError);
});

test("skill : chemins dangereux de l'archive refusés (zip-slip, chemin absolu)", () => {
    assert.throws(() => parseSkill(buildZip({ "SKILL.md": SKILL_MD, "../evil.txt": "x" }), "a.skill"), /refusé/);
    assert.throws(() => parseSkill(buildZip({ "SKILL.md": SKILL_MD, "a/../../evil.txt": "x" }), "a.skill"), /refusé/);
    assert.throws(() => parseSkill(buildZip({ "SKILL.md": SKILL_MD, "/etc/passwd": "x" }), "a.skill"), /absolu/);
    assert.throws(() => parseSkill(buildZip({ "SKILL.md": SKILL_MD, "C:/evil.txt": "x" }), "a.skill"), /absolu/);
});

test("skill : trop de fichiers refusé", () => {
    const entries = { "SKILL.md": SKILL_MD };
    for (let i = 0; i < MAX_FILES + 1; i++) entries[`f/${i}.txt`] = "x";
    assert.throws(() => parseSkill(buildZip(entries), "a.skill"), /Trop de fichiers|trop d'entrées/);
});

test("skill : nom non conforme converti en slug, en-tête réécrit, note ajoutée", () => {
    const md = "---\nname: Mon Skill Roblox!\ndescription: Aide.\n---\n\nCorps";
    const skill = parseSkill(buildZip({ "dossier/SKILL.md": md }), "x.skill");
    assert.equal(skill.slug, "mon-skill-roblox");
    assert.match(byPath(skill)["SKILL.md"], /^name: mon-skill-roblox$/m);
    assert.ok(skill.notes.some((note) => /converti/.test(note)));
});

// ---- Lecture des .md ----

test("skill : .md avec en-tête, description sur plusieurs lignes", () => {
    const md = "---\nname: redaction\ndescription: >\n  Aide à rédiger\n  des textes clairs.\n---\n\n# Rédaction";
    const skill = parseSkill(Buffer.from(md, "utf8"), "redaction.md");
    assert.equal(skill.kind, "md");
    assert.equal(skill.description, "Aide à rédiger des textes clairs.");
    assert.deepEqual(skill.files.map((file) => file.path), ["SKILL.md"]);
});

test("skill : .md sans en-tête, nom du fichier et description générés", () => {
    const skill = parseSkill(Buffer.from("# Titre\n\nExplique les dérivées simplement.\n", "utf8"), "Mes Maths.md");
    assert.equal(skill.name, "mes-maths");
    assert.equal(skill.description, "Explique les dérivées simplement.");
    assert.ok(skill.notes.some((note) => /Description absente/.test(note)));
    const text = byPath(skill)["SKILL.md"];
    assert.match(text, /^---\nname: mes-maths\ndescription: /);
    assert.match(text, /# Titre/);
});

test("skill : .md vide ou binaire refusé", () => {
    assert.throws(() => parseSkill(Buffer.from("  \n"), "a.md"), /vide/);
    assert.throws(() => parseSkill(Buffer.from([0x23, 0x00, 0x01, 0x02]), "a.md"), /pas un fichier texte/);
});

test("skill : petits utilitaires (en-tête, slug)", () => {
    assert.deepEqual(parseFrontmatter("sans en-tête").meta, {});
    assert.equal(parseFrontmatter("---\nname: a\n---\nsuite").body, "suite");
    assert.equal(slugify("  Été Roblox  2026! "), "ete-roblox-2026");
    assert.equal(slugify("a".repeat(100)).length, 64);
});

test("skill : l'aperçu ne contient pas les octets et tronque le corps", () => {
    const long = `---\nname: long\ndescription: d\n---\n\n${"x".repeat(5000)}`;
    const preview = toPreview(parseSkill(Buffer.from(long, "utf8"), "long.md"));
    assert.equal(preview.body.length, 4000);
    assert.equal(preview.bodyTruncated, true);
    assert.deepEqual(Object.keys(preview.files[0]).sort(), ["bytes", "path"]);
    assert.ok(!JSON.stringify(preview).includes("data"));
});

test("skill : readSkill lit un fichier du disque et refuse un dossier ou un fichier absent", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frst-skill-"));
    try {
        const file = path.join(dir, "demo.skill");
        fs.writeFileSync(file, buildZip({ "demo/SKILL.md": SKILL_MD }));
        const skill = await readSkill(file);
        assert.equal(skill.fileName, "demo.skill");
        assert.equal(skill.name, "roblox-scripting");
        await assert.rejects(readSkill(dir), SkillError);
        await assert.rejects(readSkill(path.join(dir, "absent.md")), { code: "ENOENT" });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

// ---- Service d'import (aperçu → publication) ----

function importer({ uploadSkill, skill } = {}) {
    const calls = [];
    const service = createSkillImporter({
        api: () => ({
            async uploadSkill(slug, files) {
                calls.push({ slug, files });
                return uploadSkill ? uploadSkill(slug, files) : { id: "s1", name: slug, description: "d" };
            }
        }),
        read: async () => skill || parseSkill(buildZip({ "demo/SKILL.md": SKILL_MD, "demo/references/a.md": "A" }), "demo.skill")
    });
    return { service, calls };
}

test("import : aperçu puis publication avec SKILL.md et fichiers annexes", async () => {
    const { service, calls } = importer();
    const preview = await service.preview("C:\\skills\\demo.skill");
    assert.equal(preview.ok, true);
    assert.equal(preview.preview.name, "roblox-scripting");
    assert.ok(!JSON.stringify(preview).includes('"data"'));

    const result = await service.install(preview.token);
    assert.equal(result.ok, true);
    assert.equal(result.name, "roblox-scripting");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].slug, "roblox-scripting");
    assert.deepEqual(calls[0].files.map((file) => file.path).sort(), ["SKILL.md", "references/a.md"]);

    // Le skill n'est plus en attente : pas de seconde publication avec le même jeton.
    const again = await service.install(preview.token);
    assert.equal(again.ok, false);
    assert.equal(calls.length, 1);
});

test("import : jeton inconnu ou annulation refusés", async () => {
    const { service, calls } = importer();
    assert.equal((await service.install("faux")).ok, false);
    const { token } = await service.preview("x.skill");
    assert.equal((await service.install("faux")).ok, false);
    assert.deepEqual(service.cancel(token), { ok: true });
    assert.equal((await service.install(token)).ok, false);
    assert.equal(calls.length, 0);
});

test("import : fichier illisible → raison claire, rien en attente", async () => {
    const service = createSkillImporter({
        api: () => ({}),
        read: async () => {
            throw new SkillError("Archive .skill illisible (ce n'est pas un ZIP valide).");
        }
    });
    const result = await service.preview("x.skill");
    assert.deepEqual(result, { ok: false, reason: "Archive .skill illisible (ce n'est pas un ZIP valide)." });
    assert.equal((await service.install("n'importe")).ok, false);

    const missing = createSkillImporter({
        api: () => ({}),
        read: async () => {
            throw Object.assign(new Error("boom"), { code: "ENOENT" });
        }
    });
    assert.equal((await missing.preview("x.md")).reason, "Fichier introuvable.");
});

test("import : un nom déjà pris (409) reste en attente et peut être réessayé", async () => {
    let attempts = 0;
    const { service } = importer({
        uploadSkill: () => {
            attempts += 1;
            if (attempts === 1) throw Object.assign(new Error("conflit"), { status: 409 });
            return { id: "s2", name: "roblox-scripting" };
        }
    });
    const { token } = await service.preview("demo.skill");
    const refused = await service.install(token);
    assert.equal(refused.ok, false);
    assert.match(refused.reason, /existe déjà/);
    const retried = await service.install(token);
    assert.equal(retried.ok, true);
    assert.equal(attempts, 2);
});

test("import : refus d'accès et publication concurrente", async () => {
    let release;
    const { service, calls } = importer({
        uploadSkill: () =>
        new Promise((resolve, reject) => {
            release = () => reject(Object.assign(new Error("non"), { status: 401 }));
        })
    });
    const { token } = await service.preview("demo.skill");
    const first = service.install(token);
    const second = await service.install(token);
    assert.equal(second.ok, false);
    assert.match(second.reason, /déjà en cours/);
    release();
    const result = await first;
    assert.equal(result.ok, false);
    assert.match(result.reason, /reconnecte/);
    assert.equal(calls.length, 1);
});
