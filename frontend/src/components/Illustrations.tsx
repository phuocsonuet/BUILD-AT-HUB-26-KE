/**
 * Landing-page spot illustrations.
 *
 * Drawn here rather than shipped as images, for three reasons. They are ours —
 * the raster set that used to sit in these slots came in with the first commit
 * from another project and was never this product's to use. They read correctly
 * in both themes, because every colour is a token rather than a baked pixel, so
 * there is no white plate to hide a white-background PNG on. And each one costs
 * under a kilobyte inline instead of half a megabyte over the network.
 *
 * The vocabulary is deliberately the product's own — cards, status, speech,
 * waveforms — not people. A diagram that says what the software does is honest
 * about being a diagram; illustrated faces would be claiming a warmth the
 * drawing has not earned.
 */

/*
 * No ground behind the drawings, and a box cut to each one.
 *
 * There was a shared `--accent` blob here, justified as "the soft field every
 * scene sits on, so the seven read as one set". It read as one set in light
 * mode, where #e6f2ee on white is nearly invisible. In dark mode the same pair
 * is #16302a on #0d1614 — the token passes every contrast check we run and
 * still lands as a loud organic splotch behind each drawing, because contrast
 * tests ask whether text is legible, not whether a decorative shape is quiet.
 * A blob shape communicates nothing about the software, and this surface has
 * no cards on it by contract, so the drawings sit on the page directly.
 *
 * With the blob gone the shared 320x240 box is mostly empty margin — up to 42%
 * of the FamilyDashboard box was never drawn in. Each drawing now declares the
 * box it actually occupies, so its rendered height is its own and a row can be
 * balanced against a real number.
 *
 * One scale for the whole set: a drawing is rendered at SCALE css pixels per
 * viewBox unit, so its size follows from what it draws rather than from the
 * column it landed in.
 *
 * This is what actually made two drawings in one row look mismatched. Sizing
 * each by its own `max-w-*` meant each one scaled by a different factor, and a
 * factor scales the strokes too — `strokeWidth={3}` came out at 3.7px in the
 * phone and 6px in the microphone beside it. Same nominal weight, visibly
 * different lines. At a fixed scale every stroke on the page is the same
 * weight, and a small object like the phone reads as genuinely smaller than a
 * wide scene, which is the point of drawing them at one zoom.
 */
const SCALE = 1.6;

function Frame({ label, box, children }: { label: string; box: string; children: React.ReactNode }) {
    const [, , width] = box.split(" ").map(Number);

    return (
        <svg
            viewBox={box}
            role="img"
            aria-label={label}
            /* Never wider than the cell it sits in; below that it keeps the scale. */
            style={{ width: `${width * SCALE}px`, maxWidth: "100%" }}
            className="h-auto text-muted-foreground"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            {children}
        </svg>
    );
}

/* ------------------------------------------------------------------ */
/*  The problem                                                        */
/* ------------------------------------------------------------------ */

/** A screen with far too many identical controls, and one you actually want. */
export function TooManyButtons() {
    const cells = [0, 1, 2, 3].flatMap((row) => [0, 1, 2, 3].map((col) => ({ row, col })));

    return (
        <Frame label="Một màn hình đầy nút giống hệt nhau, chỉ một nút là việc cần làm" box="86 40 130 160">
            <rect x="108" y="44" width="104" height="152" rx="16" fill="var(--background)" stroke="currentColor" strokeWidth="3" />
            {cells.map(({ row, col }) => {
                const isTarget = row === 2 && col === 1;
                return (
                    <rect
                        key={`${row}-${col}`}
                        x={122 + col * 20}
                        y={62 + row * 20}
                        width="14"
                        height="14"
                        rx="4"
                        fill={isTarget ? "var(--primary)" : "currentColor"}
                        opacity={isTarget ? 1 : 0.28}
                    />
                );
            })}
            {/* The hunt for it. */}
            <path
                d="M96 176c18-6 26-18 18-28-8-10-26 2-20 14 7 14 34 12 48-6"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeDasharray="5 7"
                opacity="0.55"
            />
            <circle cx="149" cy="109" r="17" stroke="var(--primary)" strokeWidth="3" />
            <rect x="126" y="172" width="68" height="10" rx="5" fill="currentColor" opacity="0.2" />
        </Frame>
    );
}

/** One thing said, then a day of nothing said back. */
export function ConversationFadingOut() {
    return (
        <Frame label="Một lời nói buổi sáng, rồi cả ngày không còn ai để trò chuyện" box="44 58 204 156">
            <g>
                <path
                    d="M60 62h108a12 12 0 0 1 12 12v44a12 12 0 0 1-12 12H96l-20 20v-20H60a12 12 0 0 1-12-12V74a12 12 0 0 1 12-12Z"
                    fill="var(--background)"
                    stroke="var(--primary)"
                    strokeWidth="3"
                />
                <rect x="66" y="82" width="80" height="8" rx="4" fill="var(--primary)" opacity="0.85" />
                <rect x="66" y="98" width="58" height="8" rx="4" fill="var(--primary)" opacity="0.45" />
            </g>

            {/* The same shape, emptier each time. */}
            {[
                { x: 150, y: 128, w: 82, o: 0.5 },
                { x: 176, y: 158, w: 62, o: 0.3 },
                { x: 200, y: 184, w: 44, o: 0.16 },
            ].map(({ x, y, w, o }) => (
                <rect
                    key={y}
                    x={x}
                    y={y}
                    width={w}
                    height="26"
                    rx="13"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeDasharray="4 6"
                    opacity={o}
                />
            ))}
        </Frame>
    );
}

/** More people needing care each year, and the same number of hands. */
export function RisingNeed() {
    const bars = [
        { h: 34, o: 0.2 },
        { h: 52, o: 0.28 },
        { h: 74, o: 0.36 },
        { h: 98, o: 0.5 },
        { h: 126, o: 1 },
    ];

    return (
        <Frame label="Biểu đồ cột tăng dần, thể hiện số người cao tuổi ngày một đông" box="56 18 208 176">
            <path d="M62 186h196" stroke="currentColor" strokeWidth="3" opacity="0.45" />
            {bars.map(({ h, o }, i) => {
                const x = 74 + i * 38;
                const last = i === bars.length - 1;
                return (
                    <g key={x}>
                        <rect
                            x={x}
                            y={182 - h}
                            width="26"
                            height={h}
                            rx="8"
                            fill={last ? "var(--primary)" : "currentColor"}
                            opacity={o}
                        />
                        {last ? (
                            <g fill="var(--primary)">
                                <circle cx={x + 13} cy={182 - h - 24} r="8" />
                                <path d={`M${x + 1} ${182 - h - 6}a12 12 0 0 1 24 0Z`} />
                            </g>
                        ) : null}
                    </g>
                );
            })}
        </Frame>
    );
}

/* ------------------------------------------------------------------ */
/*  The solution                                                       */
/* ------------------------------------------------------------------ */

/** Say it, and the thing is done. No menu in between. */
export function SpeakInstead() {
    return (
        <Frame label="Một chiếc micro đang nghe, và việc cần làm hiện ra ngay bên cạnh" box="40 70 220 100">
            {[26, 40, 54].map((r, i) => (
                <path
                    key={r}
                    d={`M${112 - r} ${118 - r * 0.62}a${r} ${r} 0 0 0 0 ${r * 1.24}`}
                    stroke="var(--primary)"
                    strokeWidth="3"
                    opacity={0.55 - i * 0.15}
                />
            ))}

            <rect x="98" y="76" width="30" height="52" rx="15" fill="var(--primary)" />
            <path d="M90 118a23 23 0 0 0 46 0" stroke="var(--primary)" strokeWidth="3.5" />
            <path d="M113 141v16" stroke="var(--primary)" strokeWidth="3.5" />
            <path d="M99 163h28" stroke="var(--primary)" strokeWidth="3.5" />

            <g>
                <rect x="168" y="92" width="86" height="58" rx="14" fill="var(--background)" stroke="currentColor" strokeWidth="3" />
                <path d="M186 120l11 12 22-24" stroke="var(--primary)" strokeWidth="4" />
                <rect x="184" y="140" width="54" height="6" rx="3" fill="currentColor" opacity="0.25" />
            </g>
        </Frame>
    );
}

/** The usual band, and the day something sits outside it. */
export function SpeechPattern() {
    const bars = [30, 46, 38, 54, 42, 50, 36, 48, 88, 44, 40];

    return (
        <Frame label="Biểu đồ sóng tiếng nói với một ngày vượt ra ngoài mức thường ngày" box="52 61 219 109">
            {/* What "thường ngày" looks like. */}
            <rect x="58" y="96" width="204" height="48" rx="12" fill="currentColor" opacity="0.12" />
            <path d="M58 120h204" stroke="currentColor" strokeWidth="2" strokeDasharray="5 6" opacity="0.5" />

            {bars.map((h, i) => {
                const x = 66 + i * 19;
                const odd = h > 70;
                return (
                    <rect
                        key={x}
                        x={x}
                        y={120 - h / 2}
                        width="9"
                        height={h}
                        rx="4.5"
                        fill={odd ? "var(--primary)" : "currentColor"}
                        opacity={odd ? 1 : 0.42}
                    />
                );
            })}

            <circle cx="236" cy="76" r="9" fill="var(--primary)" />
            <path d="M236 71v6M236 81.5v.5" stroke="var(--background)" strokeWidth="2.5" />
        </Frame>
    );
}

/** Prepared and waiting, until a person says yes. */
export function PreparedThenConfirmed() {
    return (
        <Frame label="Một việc đã chuẩn bị đang chờ, và một việc đã được người thật đồng ý" box="46 78 246 84">
            <g>
                <rect
                    x="52"
                    y="84"
                    width="94"
                    height="72"
                    rx="16"
                    fill="var(--background)"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeDasharray="7 7"
                />
                <circle cx="99" cy="112" r="15" stroke="currentColor" strokeWidth="3" opacity="0.75" />
                <path d="M99 104v9l6 5" stroke="currentColor" strokeWidth="3" opacity="0.75" />
                <rect x="74" y="136" width="50" height="6" rx="3" fill="currentColor" opacity="0.28" />
            </g>

            <path d="M156 120h26" stroke="currentColor" strokeWidth="3" opacity="0.6" />
            <path d="M176 113l8 7-8 7" stroke="currentColor" strokeWidth="3" opacity="0.6" />

            <g>
                <rect x="192" y="84" width="94" height="72" rx="16" fill="var(--background)" stroke="var(--primary)" strokeWidth="3" />
                <path d="M226 114l10 11 20-23" stroke="var(--primary)" strokeWidth="4" />
                <rect x="214" y="136" width="50" height="6" rx="3" fill="var(--primary)" opacity="0.4" />
            </g>
        </Frame>
    );
}

/** The whole day, answered on one screen. */
export function FamilyDashboard() {
    return (
        <Frame label="Bảng theo dõi của người thân: một câu trả lời lớn và các thông tin bên dưới" box="50 46 220 152">
            <rect x="56" y="52" width="208" height="140" rx="18" fill="var(--background)" stroke="currentColor" strokeWidth="3" />
            <path d="M56 82h208" stroke="currentColor" strokeWidth="2.5" opacity="0.4" />
            <circle cx="74" cy="67" r="4.5" fill="currentColor" opacity="0.3" />
            <rect x="88" y="63" width="52" height="8" rx="4" fill="currentColor" opacity="0.25" />

            {/* The one card that carries the answer. */}
            <rect x="72" y="96" width="176" height="46" rx="12" fill="var(--accent)" stroke="var(--primary)" strokeWidth="2.5" />
            <path d="M92 118l8 9 16-19" stroke="var(--primary)" strokeWidth="4" />
            <rect x="128" y="115" width="98" height="9" rx="4.5" fill="var(--primary)" opacity="0.75" />

            {[0, 1, 2].map((i) => (
                <g key={i}>
                    <rect x={72 + i * 60} y="154" width="56" height="24" rx="8" fill="currentColor" opacity="0.14" />
                    <rect x={80 + i * 60} y="163" width={i === 2 ? 22 : 34} height="6" rx="3" fill="currentColor" opacity="0.4" />
                </g>
            ))}
        </Frame>
    );
}
