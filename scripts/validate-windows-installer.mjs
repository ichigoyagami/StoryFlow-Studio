import { readFile } from "node:fs/promises";

const [installerPath] = process.argv.slice(2);
if (!installerPath) throw new Error("Usage: node scripts/validate-windows-installer.mjs INSTALLER_EXE");
const file = await readFile(installerPath);

const fail = (message) => { throw new Error(`Installer validation failed: ${message}`); };
if (file.subarray(0, 2).toString("ascii") !== "MZ") fail("missing MZ header");
const peOffset = file.readUInt32LE(0x3c);
if (file.readUInt32LE(peOffset) !== 0x00004550) fail("missing PE signature");
const coff = peOffset + 4;
if (file.readUInt16LE(coff) !== 0x8664) fail("launcher is not native x64");
const optional = coff + 20;
if (file.readUInt16LE(optional) !== 0x20b) fail("launcher is not PE32+");
if (file.readUInt16LE(optional + 68) !== 2) fail("launcher is not a Windows GUI application");

const sectionCount = file.readUInt16LE(coff + 2);
const optionalSize = file.readUInt16LE(coff + 16);
const sectionTable = optional + optionalSize;
let hasRelocations = false;
for (let index = 0; index < sectionCount; index += 1) {
  const offset = sectionTable + index * 40;
  const name = file.subarray(offset, offset + 8).toString("ascii").replace(/\0.*$/, "");
  if (name === ".reloc" && file.readUInt32LE(offset + 16) > 0) hasRelocations = true;
}
const dllCharacteristics = file.readUInt16LE(optional + 70);
const declaresRelocation = Boolean(dllCharacteristics & (0x20 | 0x40));
if (declaresRelocation && !hasRelocations) fail("ASLR flags are set but the relocation section is missing");

if (file.subarray(file.length - 16, file.length - 8).toString("ascii") !== "SFPAYLD1") fail("missing payload footer");
const payloadSize = file.readBigUInt64LE(file.length - 8);
const payloadStart = BigInt(file.length - 16) - payloadSize;
if (payloadStart <= 0n || payloadStart > BigInt(Number.MAX_SAFE_INTEGER)) fail("invalid payload length");
if (file.subarray(Number(payloadStart), Number(payloadStart) + 4).toString("hex") !== "504b0304") fail("payload does not begin with a ZIP header");

console.log(JSON.stringify({
  architecture: "x64 PE32+",
  subsystem: "Windows GUI",
  relocationMode: hasRelocations ? "ASLR with relocation table" : "fixed base with ASLR flags disabled",
  payloadBytes: Number(payloadSize),
  footer: "SFPAYLD1",
}, null, 2));
