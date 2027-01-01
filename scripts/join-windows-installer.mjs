import { readFile, writeFile } from "node:fs/promises";

const [stubPath, payloadPath, outputPath] = process.argv.slice(2);
if (!stubPath || !payloadPath || !outputPath) {
  throw new Error("Usage: node scripts/join-windows-installer.mjs STUB PAYLOAD_ZIP OUTPUT_EXE");
}

const [stub, payload] = await Promise.all([readFile(stubPath), readFile(payloadPath)]);
if (stub.subarray(0, 2).toString("ascii") !== "MZ") throw new Error("The installer stub is not a Windows executable.");
if (payload.subarray(0, 4).toString("hex") !== "504b0304") throw new Error("The payload is not a ZIP archive.");

const footer = Buffer.alloc(16);
footer.write("SFPAYLD1", 0, "ascii");
footer.writeBigUInt64LE(BigInt(payload.length), 8);
await writeFile(outputPath, Buffer.concat([stub, payload, footer]));
