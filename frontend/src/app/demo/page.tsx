import type { Metadata } from "next";
import DemoShell from "@/components/demo/DemoShell";

export const metadata: Metadata = {
    title: "Trải nghiệm demo",
    description: "Giao diện mô phỏng luồng nhiệm vụ Kề từ hội thoại đến bằng chứng hoàn tất.",
    alternates: { canonical: "/demo" },
};

export default function DemoPage() {
    return <DemoShell />;
}
