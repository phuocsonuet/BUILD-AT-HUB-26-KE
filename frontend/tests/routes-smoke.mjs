import assert from "node:assert/strict";
import fs from "node:fs";
import pathModule from "node:path";
import { chromium } from "playwright";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3002";
const screenshotDirectory = process.env.SCREENSHOT_DIR;
if (screenshotDirectory) fs.mkdirSync(screenshotDirectory, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
    for (const [source, destination] of [["/elder", "/demo"], ["/caregiver", "/demo"], ["/caregiver/cases", "/demo"], ["/caregiver/settings", "/demo"], ["/caregiver/transcript", "/demo"], ["/login", "/demo"], ["/en", "/"]]) {
        const response = await fetch(`${baseURL}${source}`, { redirect: "manual" });
        assert.equal(response.status, 308, `${source} should be a permanent redirect`);
        assert.equal(new URL(response.headers.get("location"), baseURL).pathname, destination);
    }
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        const context = await browser.newContext({ viewport });
        const page = await context.newPage();
        for (const [path, heading] of [["/", "Bác nói mục tiêu"], ["/demo", "Kề hiểu mục tiêu"], ["/demo/architecture", "Mỗi câu chữ trên giao diện"]]) {
            const response = await page.goto(`${baseURL}${path}`, { waitUntil: "networkidle" });
            assert.equal(response?.status(), 200, `${path} should return 200 at ${viewport.width}px`);
            await page.getByRole("heading", { name: new RegExp(heading) }).waitFor();
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
            assert.equal(overflow, false, `${path} should not overflow at ${viewport.width}px`);
            if (screenshotDirectory) {
                const name = path === "/" ? "home" : path.slice(1).replaceAll("/", "-");
                await page.screenshot({ fullPage: true, path: pathModule.join(screenshotDirectory, `${name}-${viewport.width}.png`) });
            }
        }
        await context.close();
    }
} finally {
    await browser.close();
}
console.log("PASS  desktop and mobile route smoke checks");
