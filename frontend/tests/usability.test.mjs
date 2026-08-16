import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("..", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const exists = (path) => fs.existsSync(new URL(path, root));
const shell = read("../src/components/demo/DemoShell.tsx");
const css = read("../src/app/globals.css");
const config = read("../next.config.ts");

for (const route of ["src/app/page.tsx", "src/app/demo/page.tsx", "src/app/demo/architecture/page.tsx"]) assert.ok(exists(route), `${route} must exist`);
for (const route of ["src/app/elder/page.tsx", "src/app/login/page.tsx", "src/app/en/page.tsx", "src/app/caregiver/page.tsx"]) assert.ok(!exists(route), `${route} must be retired`);
for (const legacy of ["src/app/caregiver/cases/page.tsx", "src/app/caregiver/transcript/page.tsx", "src/app/caregiver/settings/page.tsx", "src/lib/api.ts", "src/lib/utils.ts"]) assert.ok(!exists(legacy), `${legacy} must not remain in the public frontend`);
for (const source of ["/elder", "/caregiver/:path*", "/login", "/en"]) assert.ok(config.includes(`source: "${source}"`), `redirect missing for ${source}`);
for (const requirement of ["Cuộc trò chuyện hiện tại", "Việc cần làm ngay", "Nhiệm vụ hiện tại", "Kế hoạch hiện tại", "An toàn", "Xác nhận", "Công cụ và dịch vụ", "Bằng chứng hoàn tất", "Bắt đầu lại"]) assert.match(shell, new RegExp(requirement));
assert.match(shell, /type VoiceState = "idle" \| "permission_requested" \| "recording" \| "processing" \| "success" \| "error" \| "permission_denied" \| "unsupported"/);
assert.match(shell, /Âm thanh được gửi tới dịch vụ giọng nói của Kề để chuyển thành chữ/);
assert.match(shell, /Dùng câu mẫu/);
assert.match(shell, /Tiếp tục bằng chữ/);
assert.match(shell, /aria-invalid=\{Boolean\(error\)\}/);
assert.match(shell, /aria-live="polite"/);
assert.match(css, /grid-template-areas:\s*"conversation" "action" "summary" "technical"/);
assert.match(css, /@media \(max-width: 359px\)/);
assert.match(css, /min-height:\s*48px/);
assert.match(css, /padding:\s*12px 24px/);
console.log("PASS  route retirement, required shell content, accessibility, and deliberate mobile order");
