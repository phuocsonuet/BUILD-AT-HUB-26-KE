import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileCheck2, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
    title: "Kề | Bản demo kỹ thuật",
    description: "Bản demo Kề về trợ lý nhiệm vụ tiếng Việt cho người cao tuổi.",
    alternates: { canonical: "/" },
};

export default function HomePage() {
    return (
        <main className="landing-page">
            <header className="landing-header">
                <span className="wordmark" aria-label="Kề">Kề<span>.</span></span>
                <span className="header-kicker">Bản demo kỹ thuật</span>
            </header>
            <section className="landing-hero" aria-labelledby="landing-title">
                <div className="landing-copy">
                    <p className="eyebrow">Trợ lý nhiệm vụ tiếng Việt cho người cao tuổi</p>
                    <h1 id="landing-title">Bác nói mục tiêu. Kề giữ việc đi đúng hướng.</h1>
                    <p className="landing-lede">Kề giúp người cao tuổi tự xử lý việc thường ngày, chỉ xin xác nhận khi cần và chỉ gọi người khác khi thật sự không thể tiếp tục độc lập.</p>
                    <div className="landing-actions">
                        <Link className="button button-primary button-large" href="/demo">Mở bản demo<ArrowRight aria-hidden="true" size={20} /></Link>
                        <Link className="button button-secondary button-large" href="/demo/architecture">Xem kiến trúc</Link>
                    </div>
                    <ul className="proof-list" aria-label="Ba điểm bản demo chứng minh">
                        <li><FileCheck2 aria-hidden="true" size={20} />Nhiệm vụ có trạng thái bền vững</li>
                        <li><ShieldCheck aria-hidden="true" size={20} />An toàn và xác nhận tách biệt</li>
                        <li><CheckCircle2 aria-hidden="true" size={20} />Hoàn tất cần bằng chứng phù hợp</li>
                    </ul>
                </div>
                <figure className="landing-visual">
                    <Image alt="Một phụ nữ lớn tuổi đang nói chuyện với điện thoại đặt trên bàn" fill priority sizes="(max-width: 767px) 100vw, 44vw" src="/images/landing/ke-listens-hero.png" />
                    <figcaption>Kề được thiết kế để bác tự bắt đầu và tự quyết định.</figcaption>
                </figure>
            </section>
            <footer className="landing-limit">Bản mô phỏng công khai. Không đặt lịch thật, không thanh toán, không chẩn đoán và không thay thế dịch vụ khẩn cấp.</footer>
        </main>
    );
}
