import { randomBytes } from "node:crypto";
import { closeSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

// A missing file is the only condition that means a new record. Never turn an
// unreadable or damaged file into an empty record that a later save can replace.
export function readJsonFile(path) {
  let contents;
  try {
    contents = readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error(`Could not read storage file ${path}: ${error.message}`, { cause: error });
  }
  let value;
  try {
    value = JSON.parse(contents);
  } catch (error) {
    throw new Error(`Invalid JSON in storage file ${path}: ${error.message}`, { cause: error });
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`Invalid storage record in ${path}: expected an object`);
  return value;
}

// Write beside the destination, then replace it in one rename. A failed write or
// rename leaves the previous destination untouched. This is not a power-loss
// durability guarantee (neither the file nor its directory is fsynced).
export function writeJsonFile(path, value, space) {
  const contents = JSON.stringify(value, null, space);
  const temporary = join(dirname(path), `.${basename(path)}.${randomBytes(12).toString("hex")}.tmp`);
  let fd;
  let created = false;
  try {
    fd = openSync(temporary, "wx", 0o600);
    created = true;
    writeFileSync(fd, contents);
    closeSync(fd);
    fd = undefined;
    renameSync(temporary, path);
    created = false;
  } finally {
    if (fd !== undefined) { try { closeSync(fd); } catch {} }
    if (created) { try { rmSync(temporary, { force: true }); } catch {} }
  }
}
