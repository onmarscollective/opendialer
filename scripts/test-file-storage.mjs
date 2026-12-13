// Run: node scripts/test-file-storage.mjs
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readJsonFile, writeJsonFile } from "../file-storage.mjs";

const dir = mkdtempSync(join(tmpdir(), "open-dialer-storage-"));
try {
  const path = join(dir, "workspace.json");
  assert.equal(readJsonFile(path), null);
  writeJsonFile(path, { leads: [{ id: "one" }], count: 1 }, 2);
  assert.deepEqual(readJsonFile(path), { leads: [{ id: "one" }], count: 1 });
  writeJsonFile(path, { leads: [{ id: "two" }], count: 2 });
  assert.deepEqual(readJsonFile(path), { leads: [{ id: "two" }], count: 2 });

  for (const invalid of ['{"leads":', "null", "[]", '"string"']) {
    writeFileSync(path, invalid);
    assert.throws(() => readJsonFile(path), /Invalid (JSON|storage record)/);
    assert.equal(readFileSync(path, "utf8"), invalid);
  }

  // A failed replacement must leave the original destination intact and remove
  // its temporary file. A directory at the destination causes rename to fail.
  const targetDirectory = join(dir, "existing");
  mkdirSync(targetDirectory);
  writeFileSync(join(targetDirectory, "marker"), "unchanged");
  assert.throws(() => writeJsonFile(targetDirectory, { changed: true }));
  assert.equal(readFileSync(join(targetDirectory, "marker"), "utf8"), "unchanged");
  assert.deepEqual(readdirSync(dir).sort(), ["existing", "workspace.json"]);

  const circular = {}; circular.self = circular;
  const before = readFileSync(path, "utf8");
  assert.throws(() => writeJsonFile(path, circular));
  assert.equal(readFileSync(path, "utf8"), before);
  assert.throws(() => readJsonFile(targetDirectory), /Could not read storage file/);
  console.log("File storage tests passed.");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
