import { workDetailsSchema } from "./copyrightDetails.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const fields = {
  category: "Tài liệu",
  language: "vi",
  creationDate: "2026-01-01",
  publicationDate: "",
  parties: [
    { name: "Nguyễn A", role: "Người sáng tác" },
    { name: "Nguyễn A", role: "Chủ sở hữu quyền" },
  ],
  basis: "Tự sáng tạo",
  certificate: "",
  releaseUrls: [],
  aiUsage: "none",
  aiDisclosure: "",
  aiTrainingPolicy: "disallow",
};
const identity = {
  chainId: 31337,
  contract: "0x" + "12".repeat(20),
  fileHash: "0x" + "ab".repeat(32),
  blockHash: "0x" + "cd".repeat(32),
  registrant: "0x" + "34".repeat(20),
};

// Execute the real route, replacing only the external database and chain/session reads.
function route(t, overrides = {}) {
  const state = { record: { ...fields, ...identity }, wallet: identity.registrant, current: identity, ...overrides };
  const env = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://test-only";
  t.after(() => {
    if (env === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = env;
  });
  const stubs = {
    "~~/db/client": {
      database: () => ({
        select: () => ({ from: () => ({ where: async () => (state.record ? [state.record] : []) }) }),
        insert: () => ({
          values: next => ({
            onConflictDoUpdate: async () => {
              state.record = next;
            },
          }),
        }),
      }),
    },
    "~~/services/copyright/auth": { requireWallet: async () => state.wallet },
    "~~/services/copyright/chain": {
      chainId: identity.chainId,
      registryAddress: () => identity.contract,
      registration: async () => state.current,
      registrationLookup:
        () =>
        async ({ blockHash }) =>
          state.current?.blockHash === blockHash ? state.current.registrant : null,
    },
  };
  const cache = new Map();
  const base = new URL("../", import.meta.url);
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const loadedModule = { exports: {} };
    cache.set(filename, loadedModule);
    const require = createRequire(filename);
    const source = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function("require", "module", "exports", source)(
      specifier => {
        if (specifier in stubs) return stubs[specifier];
        if (specifier.startsWith("~~/")) return load(fileURLToPath(new URL(specifier.slice(3) + ".ts", base)));
        return require(specifier);
      },
      loadedModule,
      loadedModule.exports,
    );
    return loadedModule.exports;
  }
  const handlers = load(fileURLToPath(new URL("app/api/copyright/work/route.ts", base)));
  const request = (method, body) =>
    new Request("http://localhost:3000/api/copyright/work?hash=" + identity.fileHash, {
      method,
      headers: { origin: "http://localhost:3000", "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    state,
    get: () => handlers.GET(request("GET")),
    put: body => handlers.PUT(request("PUT", body)),
  };
}

test("A stored work dossier can be edited, saved and edited again with the strict request schema", async t => {
  const api = route(t);
  const loaded = await (await api.get()).json();
  assert.deepEqual(loaded.details, fields);
  const edited = workDetailsSchema.parse({ ...loaded.details, language: "en" });
  const response = await api.put(edited);
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.deepEqual(saved.details, { ...fields, language: "en" });
  const editedAgain = workDetailsSchema.parse({ ...saved.details, certificate: "Chứng nhận" });
  assert.equal((await api.put(editedAgain)).status, 200);
  assert.equal(api.state.record.blockHash, identity.blockHash);
  assert.equal(api.state.record.registrant, identity.registrant);
  assert.deepEqual((await (await api.get()).json()).details, editedAgain);
});

test("Work dossier PUT responses contain only editable fields", async t => {
  const api = route(t);
  const response = await api.put(fields);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).details, fields);
});

test("Legacy dossiers remain readable and edits must complete dates and key parties", async t => {
  const legacy = { ...fields, creationDate: "", parties: [fields.parties[0]] };
  const api = route(t, { record: { ...legacy, ...identity } });
  assert.deepEqual((await (await api.get()).json()).details, legacy);
  for (const invalid of [
    legacy,
    { ...fields, parties: [fields.parties[0]] },
    { ...fields, parties: [fields.parties[1]] },
    { ...fields, publicationDate: "2999-01-01" },
    { ...fields, publicationDate: "2025-01-01" },
  ]) {
    assert.equal((await api.put(invalid)).status, 400);
    assert.deepEqual((await (await api.get()).json()).details, legacy);
  }
  assert.equal((await api.put(fields)).status, 200);
  assert.deepEqual((await (await api.get()).json()).details, fields);
});

test("Legacy release URLs remain readable and edits save all normalized release links", async t => {
  const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const spotify = "https://open.spotify.com/track/0123456789ABCDEFGHIJKL";
  const soundcloud = "https://soundcloud.com/bqs-demo/bai-nhac";
  const api = route(t, {
    record: {
      ...fields,
      releaseUrls: null,
      experienceUrl: youtube,
      aiUsage: null,
      aiDisclosure: null,
      aiTrainingPolicy: null,
      ...identity,
    },
  });
  const legacyLoaded = (await (await api.get()).json()).details;
  assert.deepEqual(legacyLoaded.releaseUrls, [youtube]);
  assert.equal(legacyLoaded.aiUsage, "unspecified");
  assert.equal(legacyLoaded.aiDisclosure, "");
  assert.equal(legacyLoaded.aiTrainingPolicy, "unspecified");
  for (const invalid of [
    "https://soundcloud.com/bqs-demo/bai-nhac/s-secret",
    soundcloud + "?secret_token=s-secret",
    "https://soundcloud.com.example/bqs-demo/bai-nhac",
    "https://on.soundcloud.com/short",
    "http://youtu.be/dQw4w9WgXcQ",
  ]) {
    assert.equal((await api.put({ ...fields, releaseUrls: [invalid] })).status, 400);
  }
  const saved = await api.put({
    ...fields,
    releaseUrls: [
      "https://youtu.be/dQw4w9WgXcQ?si=test",
      spotify.replace("/track/", "/intl-vi/track/") + "?si=test",
      soundcloud + "?utm_source=clipboard",
      youtube,
      "",
    ],
  });
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).details.releaseUrls, [youtube, spotify, soundcloud]);
  assert.deepEqual(api.state.record.releaseUrls, [youtube, spotify, soundcloud]);
});

test("Work dossier edits still reject metadata injection and other wallets; stale chain records stay hidden", async t => {
  const api = route(t);
  const original = api.state.record;
  assert.equal((await api.put({ ...fields, registrant: identity.registrant })).status, 400);
  assert.equal(api.state.record, original);
  api.state.wallet = "0x" + "56".repeat(20);
  assert.equal((await api.put(fields)).status, 403);
  assert.equal(api.state.record, original);
  api.state.current = { ...identity, blockHash: identity.fileHash };
  assert.deepEqual(await (await api.get()).json(), { details: null });
  api.state.current = { ...identity, registrant: api.state.wallet };
  assert.deepEqual(await (await api.get()).json(), { details: null });
});

test("AI disclosure rules require human contribution details for AI-assisted works and normalize non-AI works", async t => {
  const api = route(t);
  assert.equal((await api.put({ ...fields, aiUsage: "assisted", aiDisclosure: "   " })).status, 400);
  const assisted = await api.put({
    ...fields,
    aiUsage: "assisted",
    aiDisclosure: "Tác giả phác thảo bố cục và chỉnh sửa hậu kỳ thủ công từ bản nháp AI.",
    aiTrainingPolicy: "disallow",
  });
  assert.equal(assisted.status, 200);
  assert.equal((await assisted.json()).details.aiUsage, "assisted");
  const cleared = await api.put({
    ...fields,
    aiUsage: "none",
    aiDisclosure: "Nội dung cũ cần xóa",
    aiTrainingPolicy: "allow_non_commercial",
  });
  assert.equal(cleared.status, 200);
  const saved = (await cleared.json()).details;
  assert.equal(saved.aiDisclosure, "");
  assert.equal(saved.aiTrainingPolicy, "allow_non_commercial");
});
