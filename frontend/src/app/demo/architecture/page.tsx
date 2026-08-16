import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CircleAlert, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
    title: "Kiến trúc demo",
    description: "Các lớp trạng thái, ranh giới an toàn và nguyên tắc bằng chứng của Kề.",
    alternates: { canonical: "/demo/architecture" },
};

const scenarios = [
    ["Đặt lịch khám", "Hỏi giờ còn thiếu, giữ ngày và nơi khám"],
    ["Đổi kế hoạch", "Giữ ngữ cảnh còn đúng, vô hiệu bước phụ thuộc"],
    ["Bác bị lạc", "Chuẩn bị đường về nhà; mở bản đồ không phải đã về đến nơi"],
    ["Yêu cầu đáng ngờ", "Chặn công cụ và bảo vệ thông tin nhạy cảm"],
    ["Khẩn cấp", "Chỉ chuẩn bị liên kết mở số 115; bác vẫn là người bắt đầu cuộc gọi"],
] as const;

export default function ArchitecturePage() {
    return (
        <main className="architecture-page">
            <header className="architecture-header">
                <Link className="wordmark" href="/" aria-label="Kề, về trang giới thiệu">Kề<span>.</span></Link>
                <nav aria-label="Điều hướng kiến trúc">
                    <Link className="header-link" href="/demo"><ArrowLeft aria-hidden="true" size={18} />Về bản demo</Link>
                </nav>
            </header>
            <article className="architecture-content">
                <header className="architecture-intro">
                    <p className="eyebrow">Kiến trúc sản phẩm và kỹ thuật</p>
                    <h1>Mỗi câu chữ trên giao diện phải bắt nguồn từ một trạng thái thật.</h1>
                    <p>Kề tách mục tiêu, quyết định an toàn và tiến độ bên ngoài thành ba lớp. Nhờ vậy, một hiệu ứng giao diện không thể tự biến việc đã chuẩn bị thành việc đã xong.</p>
                </header>
                <section className="principle-band" aria-labelledby="principle-title">
                    <div><p className="eyebrow">Nguyên tắc độc lập</p><h2 id="principle-title">Người cao tuổi là chủ thể của nhiệm vụ</h2></div>
                    <ol>
                        <li><span>01</span><strong>Tự phục vụ</strong><small>Bác tự yêu cầu hoặc thực hiện.</small></li>
                        <li><span>02</span><strong>Bác xác nhận</strong><small>Kề chuẩn bị, bác quyết định.</small></li>
                        <li><span>03</span><strong>Chuyển hỗ trợ</strong><small>Chỉ khi thật sự cần người hoặc dịch vụ khác.</small></li>
                    </ol>
                </section>
                <section className="state-layers" aria-labelledby="layers-title">
                    <div className="section-heading-row"><div><p className="eyebrow">Ba lớp trạng thái</p><h2 id="layers-title">Không trộn ý định với kết quả</h2></div></div>
                    <div className="layer-flow">
                        <article><span>1</span><h3>Nhiệm vụ</h3><p>Biết mục tiêu, thông tin còn thiếu, bước đang làm và trạng thái cuối.</p><code>needs_clarification</code></article>
                        <ArrowRight aria-hidden="true" size={24} />
                        <article><span>2</span><h3>Hành động an toàn</h3><p>Phân loại quyền thực hiện và xác định ai cần xác nhận.</p><code>pending_elder</code></article>
                        <ArrowRight aria-hidden="true" size={24} />
                        <article><span>3</span><h3>Dịch vụ bên ngoài</h3><p>Tách chuẩn bị, bàn giao, chờ và bằng chứng hoàn tất.</p><code>waiting_external</code></article>
                    </div>
                </section>
                <section className="truth-table-section" aria-labelledby="truth-title">
                    <div className="section-heading-row"><div><p className="eyebrow">Ngôn ngữ được phép</p><h2 id="truth-title">Trạng thái kỹ thuật quyết định lời hiển thị</h2></div></div>
                    <div className="table-scroll" tabIndex={0}>
                        <table><thead><tr><th>Trạng thái</th><th>Được hiển thị</th><th>Không được hiển thị</th></tr></thead><tbody>
                            <tr><td><code>prepared</code></td><td>Đã chuẩn bị yêu cầu</td><td>Đã gửi hoặc đã xong</td></tr>
                            <tr><td><code>pending_elder</code></td><td>Đang chờ bác xác nhận</td><td>Đã đồng ý</td></tr>
                            <tr><td><code>handed_off</code></td><td>Đã chuyển sang dịch vụ</td><td>Dịch vụ đã hoàn tất</td></tr>
                            <tr><td><code>waiting_external</code></td><td>Đang chờ xác nhận từ dịch vụ</td><td>Đã xong</td></tr>
                            <tr><td><code>completed</code></td><td>Đã hoàn tất trong mô phỏng, kèm bằng chứng</td><td>Hoàn tất khi chưa có bằng chứng</td></tr>
                        </tbody></table>
                    </div>
                </section>
                <section className="architecture-split">
                    <div><p className="eyebrow">Năm tình huống</p><h2>Đủ rộng để chứng minh ranh giới</h2><ul className="scenario-contract-list">
                        {scenarios.map(([name, outcome]) => <li key={name}><Check aria-hidden="true" size={18} /><span><strong>{name}</strong><small>{outcome}</small></span></li>)}
                    </ul></div>
                    <aside className="boundary-panel"><ShieldCheck aria-hidden="true" size={28} /><h2>Điều bản demo không tuyên bố</h2><ul>
                        <li>Không chẩn đoán hoặc điều trị.</li><li>Không thanh toán hoặc chuyển tiền.</li><li>Không tự động gọi người thân.</li><li>Không coi bàn giao là hoàn tất.</li><li>Không thay thế dịch vụ khẩn cấp.</li>
                    </ul><p><CircleAlert aria-hidden="true" size={18} />Agent, lưu trữ nhiệm vụ và dịch vụ giọng nói hiển thị tình trạng thật; phòng khám vẫn là nhà cung cấp mô phỏng.</p></aside>
                </section>
                <div className="architecture-cta"><div><p className="eyebrow">Xem trạng thái trong ngữ cảnh</p><h2>Mở bản demo đã kết nối backend</h2></div><Link className="button button-primary button-large" href="/demo">Mở bản demo<ArrowRight aria-hidden="true" size={20} /></Link></div>
            </article>
        </main>
    );
}
