import { createInterface } from "node:readline";
import { repairTranscript } from "../src/voiceText.js";

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of input) {
    if (!line.trim()) continue;
    const transcripts = JSON.parse(line) as string[];
    process.stdout.write(`${JSON.stringify(transcripts.map((transcript) => repairTranscript(transcript)))}\n`);
}
