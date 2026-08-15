"use client";

/**
 * What Kề knows about the elder: profile, medication, family, bills.
 *
 * This screen used to be the odd one out in a Vietnamese product — an entirely
 * English UI ("Agent configuration", "Save profile", "Remove this medication?")
 * on hardcoded grey and red Tailwind ramps instead of the token palette. Both
 * are fixed here.
 *
 * The bills tab also did not render at all: `BillReminder` typed `amount` as a
 * number, the stored value is localised text ("320.000đ"), and the row called
 * `.toFixed(2)` on it. The interface now describes the real record — see
 * `lib/config-api.ts`. Note that `tools/bills.ts` in the agent still asks the
 * model for "amount in dollars"; that is a backend fix, not one this screen can
 * make.
 *
 * The three collections are one component. Medication, contacts and bills had a
 * near-identical add form, edit form and row apiece — six copies of the same
 * input grid, which had already drifted (only some of them validated). They now
 * share `Collection` and `RecordForm`, and differ only in a field list.
 */

import { useCallback, useEffect, useId, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    User,
    Pill,
    Users,
    Receipt,
    Save,
    Plus,
    Trash2,
    Loader2,
    AlertCircle,
    Mic,
    ShieldX,
} from "lucide-react";
import {
    configApi,
    type UserProfile,
    type Medication,
    type EmergencyContact,
    type BillReminder,
} from "@/lib/config-api";
import { formatDate, t } from "@/lib/i18n";

/* ------------------------------------------------------------------ */
/*  Field specs — the only thing that differs between the three tabs   */
/* ------------------------------------------------------------------ */

type FieldType = "text" | "email" | "date" | "number" | "checkbox";
type FieldSpec = { key: string; label: string; hint?: string; type?: FieldType; wide?: boolean; required?: boolean };
type Draft = Record<string, string | number | boolean | undefined>;

const MED_FIELDS: FieldSpec[] = [
    { key: "name", label: t("settings.med.name"), hint: t("settings.med.name_hint"), required: true },
    { key: "dosage", label: t("settings.med.dosage"), hint: t("settings.med.dosage_hint") },
    { key: "frequency", label: t("settings.med.frequency"), hint: t("settings.med.frequency_hint") },
    { key: "time_of_day", label: t("settings.med.time_of_day"), hint: t("settings.med.time_of_day_hint") },
    { key: "prescribing_doctor", label: t("settings.med.prescribing_doctor"), wide: true },
    { key: "notes", label: t("settings.med.notes"), hint: t("settings.med.notes_hint"), wide: true },
];

const CONTACT_FIELDS: FieldSpec[] = [
    { key: "name", label: t("settings.contact.name"), required: true },
    { key: "phone", label: t("settings.contact.phone"), required: true },
    { key: "email", label: t("settings.contact.email"), type: "email" },
    { key: "relation", label: t("settings.contact.relation"), hint: t("settings.contact.relation_hint") },
    { key: "is_primary", label: t("settings.contact.is_primary"), type: "checkbox", wide: true },
];

/*
 * These follow what the collection actually holds, not the older tool shape:
 * a monthly household bill quoted in đồng, due on a day of the month. `amount`
 * is text because the stored value is already localised ("320.000đ") — typing it
 * as a number is what made the previous screen call `.toFixed(2)` on a string.
 */
const BILL_FIELDS: FieldSpec[] = [
    { key: "name", label: t("settings.bill.name"), hint: t("settings.bill.name_hint"), required: true },
    { key: "amount", label: t("settings.bill.amount"), hint: t("settings.bill.amount_hint") },
    { key: "due_day", label: t("settings.bill.due_day"), hint: t("settings.bill.due_day_hint"), type: "number" },
    { key: "notes", label: t("settings.bill.notes"), hint: t("settings.bill.notes_hint"), wide: true },
    { key: "paid", label: t("settings.bill.paid"), type: "checkbox", wide: true },
];

const PROFILE_FIELDS: FieldSpec[] = [
    { key: "name", label: t("settings.profile.name") },
    { key: "email", label: t("settings.profile.email"), type: "email" },
    { key: "date_of_birth", label: t("settings.profile.date_of_birth"), type: "date" },
    { key: "allergies", label: t("settings.profile.allergies"), hint: t("settings.profile.allergies_hint") },
    { key: "primary_doctor", label: t("settings.profile.primary_doctor") },
    { key: "pharmacy_name", label: t("settings.profile.pharmacy_name") },
    { key: "pharmacy_phone", label: t("settings.profile.pharmacy_phone") },
    { key: "address", label: t("settings.profile.address"), wide: true },
    { key: "notes", label: t("settings.profile.notes"), hint: t("settings.profile.notes_hint"), wide: true },
];

/** Bills are in đồng, which has no minor unit — so no decimals. */
const vnd = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

/** Stored amounts are usually already localised text; only numbers need formatting. */
function billAmount(amount: string | number | undefined): string {
    if (amount === undefined || amount === "") return "";
    return typeof amount === "number" ? vnd.format(amount) : amount;
}

/** Monthly bills carry a day of the month; tool-written ones carry a full date. */
function billDue(bill: BillReminder): string {
    if (bill.due_day) return t("settings.bill.due_monthly", { day: String(bill.due_day) });
    if (bill.due_date) return t("settings.bill.due", { date: formatDate(bill.due_date) });
    return "";
}

function PageHeader({
    title,
    subtitle,
    eyebrow,
}: {
    title: string;
    subtitle?: string;
    eyebrow?: string;
}) {
    return (
        <div>
            {eyebrow ? (
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {eyebrow}
                </p>
            ) : null}
            <h1 className="mt-1 text-2xl font-bold">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-muted-foreground">{subtitle}</p> : null}
        </div>
    );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function SettingsPage() {
    const [profile, setProfile] = useState<Partial<UserProfile>>({});
    const [medications, setMedications] = useState<Medication[]>([]);
    const [contacts, setContacts] = useState<EmergencyContact[]>([]);
    const [bills, setBills] = useState<BillReminder[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [savingProfile, setSavingProfile] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [p, m, c, b] = await Promise.all([
                configApi.getProfile(),
                configApi.getMedications(),
                configApi.getEmergencyContacts(),
                configApi.getBillReminders(),
            ]);
            setProfile(p ?? {});
            setMedications(m ?? []);
            setContacts(c ?? []);
            setBills(b ?? []);
        } catch (e) {
            setError(message(e, t("settings.error.load")));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    if (loading) {
        return (
            <main className="mx-auto flex max-w-5xl items-center justify-center gap-3 px-4 py-20 text-muted-foreground sm:px-6">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                {t("common.loading")}
            </main>
        );
    }

    return (
        <main className="mx-auto max-w-5xl space-y-6 px-4 pb-16 pt-6 sm:px-6">
            <PageHeader
                title="Cài đặt"
                subtitle="Quản lý thông tin Kề dùng để giúp ông bà mỗi ngày."
                eyebrow="Cấu hình gia đình"
            />

            {error ? (
                <div
                    role="alert"
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-urgent/40 bg-urgent-soft p-4 text-sm text-urgent"
                >
                    <AlertCircle className="h-5 w-5 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1">{error}</span>
                    <Button variant="ghost" size="sm" onClick={() => setError(null)}>
                        {t("common.dismiss")}
                    </Button>
                </div>
            ) : null}

            <Tabs defaultValue="account" className="space-y-6">
                <TabsList className="rounded-lg bg-surface-alt p-1">
                    <TabsTrigger value="account" className="gap-2">
                        <User className="h-4 w-4" aria-hidden />
                        Tài khoản
                    </TabsTrigger>
                    <TabsTrigger value="care-recipient" className="gap-2">
                        <Users className="h-4 w-4" aria-hidden />
                        Người được chăm sóc
                    </TabsTrigger>
                    <TabsTrigger value="notifications" className="gap-2">
                        <Receipt className="h-4 w-4" aria-hidden />
                        Thông báo &amp; nhắc nhở
                    </TabsTrigger>
                    <TabsTrigger value="privacy" className="gap-2">
                        <ShieldX className="h-4 w-4" aria-hidden />
                        Quyền riêng tư &amp; dữ liệu
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="account" className="mt-0 space-y-4">
                    <Card className="rounded-xl border border-border bg-surface p-4 shadow-none">
                        <p className="text-sm text-muted-foreground">
                            Bạn đang xem cài đặt cho người thân. Xoá dữ liệu hoặc thay đổi quyền riêng tư ở mục riêng biệt.
                        </p>
                    </Card>

                    <Card className="bg-card shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-lg">{t("settings.profile.title")}</CardTitle>
                            <p className="text-sm text-muted-foreground">{t("settings.profile.subtitle")}</p>
                        </CardHeader>
                        <CardContent>
                            <RecordForm
                                fields={PROFILE_FIELDS}
                                initial={profile as Draft}
                                submitLabel={t("settings.profile.save")}
                                submitIcon={<Save className="h-4 w-4" aria-hidden />}
                                busy={savingProfile}
                                resetAfterSubmit={false}
                                onSubmit={async (draft) => {
                                    setSavingProfile(true);
                                    try {
                                        setProfile(await configApi.putProfile(draft as Partial<UserProfile>));
                                        return true;
                                    } catch (e) {
                                        setError(message(e, t("settings.error.save")));
                                        return false;
                                    } finally {
                                        setSavingProfile(false);
                                    }
                                }}
                            />
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="care-recipient" className="mt-0">
                    <Card className="bg-card shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-lg">Người được chăm sóc</CardTitle>
                            <p className="text-sm text-muted-foreground">
                                Thông tin về thuốc dùng và người liên hệ khẩn cấp.
                            </p>
                        </CardHeader>
                        <CardContent>
                            <Tabs defaultValue="medications" className="space-y-4">
                                <TabsList variant="line" className="w-full justify-start border-b border-border rounded-none pb-0 p-0">
                                    <TabsTrigger value="medications" className="gap-2">
                                        <Pill className="h-4 w-4" aria-hidden />
                                        {t("settings.tab.medications")}
                                    </TabsTrigger>
                                    <TabsTrigger value="contacts-inner" className="gap-2">
                                        <Users className="h-4 w-4" aria-hidden />
                                        {t("settings.tab.contacts")}
                                    </TabsTrigger>
                                </TabsList>

                                <TabsContent value="medications" className="mt-0">
                                    <CollectionInner
                                        title={t("settings.med.title")}
                                        subtitle={t("settings.med.subtitle")}
                                        addLabel={t("settings.med.add")}
                                        emptyLabel={t("settings.med.none")}
                                        fields={MED_FIELDS}
                                        items={medications}
                                        onError={setError}
                                        summary={(m) => (
                                            <>
                                                <p className="font-medium">{m.name}</p>
                                                <p className="text-sm text-muted-foreground">
                                                    {[m.dosage, m.frequency, m.time_of_day].filter(Boolean).join(" · ")}
                                                </p>
                                                {m.notes ? <p className="mt-0.5 text-xs text-muted-foreground">{m.notes}</p> : null}
                                            </>
                                        )}
                                        onAdd={(d) => configApi.postMedication(d as Partial<Medication>)}
                                        onSave={(id, d) => configApi.putMedication(id, d as Partial<Medication>)}
                                        onDelete={configApi.deleteMedication}
                                        setItems={setMedications}
                                    />
                                </TabsContent>

                                <TabsContent value="contacts-inner" className="mt-0">
                                    <CollectionInner
                                        title={t("settings.contact.title")}
                                        subtitle={t("settings.contact.subtitle")}
                                        addLabel={t("settings.contact.add")}
                                        emptyLabel={t("settings.contact.none")}
                                        fields={CONTACT_FIELDS}
                                        items={contacts}
                                        onError={setError}
                                        summary={(c) => (
                                            <>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="font-medium">{c.name}</p>
                                                    {c.is_primary ? (
                                                        <Badge className="border-0 bg-accent text-xs text-primary">
                                                            {t("settings.contact.primary")}
                                                        </Badge>
                                                    ) : null}
                                                </div>
                                                <p className="text-sm text-muted-foreground">
                                                    {[c.relation, c.phone].filter(Boolean).join(" · ")}
                                                </p>
                                                {c.email ? <p className="text-xs text-muted-foreground">{c.email}</p> : null}
                                            </>
                                        )}
                                        onAdd={(d) => configApi.postEmergencyContact(d as Partial<EmergencyContact>)}
                                        onSave={(id, d) => configApi.putEmergencyContact(id, d as Partial<EmergencyContact>)}
                                        onDelete={configApi.deleteEmergencyContact}
                                        setItems={setContacts}
                                    />
                                </TabsContent>
                            </Tabs>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="notifications" className="mt-0 space-y-4">
                    <Card className="rounded-xl border border-border bg-surface p-4 shadow-none">
                        <p className="text-sm">
                            💡 Kề nhắc ông bà và nhắn cho bạn khi đến hạn. Tất cả nhắc nhở đều ghi nhận nội bộ; không gọi điện tự động đến ông bà hoặc chuyển khoản ngân hàng.
                        </p>
                    </Card>

                    <Collection
                        title={t("settings.bill.title")}
                        subtitle={t("settings.bill.subtitle")}
                        addLabel={t("settings.bill.add")}
                        emptyLabel={t("settings.bill.none")}
                        fields={BILL_FIELDS}
                        items={bills}
                        onError={setError}
                        summary={(b) => (
                            <>
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-medium">{b.name}</p>
                                    {b.paid ? (
                                        <Badge className="border-0 bg-ok-soft text-xs text-ok">
                                            {t("settings.bill.paid")}
                                        </Badge>
                                    ) : null}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                    {[billAmount(b.amount), billDue(b), b.notes].filter(Boolean).join(" · ")}
                                </p>
                            </>
                        )}
                        onAdd={(d) => configApi.postBillReminder(d as Partial<BillReminder>)}
                        onSave={(id, d) => configApi.putBillReminder(id, d as Partial<BillReminder>)}
                        onDelete={configApi.deleteBillReminder}
                        setItems={setBills}
                    />
                </TabsContent>

                <TabsContent value="privacy" className="mt-0">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Card className="bg-card shadow-sm">
                            <CardContent className="pt-6">
                                <div className="flex items-start gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface">
                                        <Mic className="h-5 w-5 text-primary" aria-hidden />
                                    </div>
                                    <div>
                                        <p className="font-semibold">Giọng nói không lưu</p>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            Bản ghi âm luôn xoá sau khi xử lý. Kề chỉ lưu bản chữ khi ông bà đồng ý.
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="bg-card shadow-sm">
                            <CardContent className="pt-6">
                                <div className="flex items-start gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface">
                                        <Users className="h-5 w-5 text-primary" aria-hidden />
                                    </div>
                                    <div>
                                        <p className="font-semibold">Chia sẻ với người thân</p>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            Chỉ trạng thái cần thiết mới được gia đình xem — không có tất cả lời nói.
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="bg-card shadow-sm">
                            <CardContent className="pt-6">
                                <div className="flex items-start gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface">
                                        <ShieldX className="h-5 w-5 text-primary" aria-hidden />
                                    </div>
                                    <div>
                                        <p className="font-semibold">Không có chẩn đoán y khoa</p>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            Kề không đo sức khoẻ, không kê thuốc, không kết luận bệnh.
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="bg-card shadow-sm">
                            <CardContent className="pt-6">
                                <div className="flex items-start gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface">
                                        <Trash2 className="h-5 w-5 text-primary" aria-hidden />
                                    </div>
                                    <div>
                                        <p className="font-semibold">Xoá dữ liệu của gia đình</p>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            Liên hệ người quản lý hộ gia đình để yêu cầu xoá toàn bộ dữ liệu.
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
            </Tabs>
        </main>
    );
}

/* ------------------------------------------------------------------ */
/*  Collection: list + add + edit + delete, once                       */
/* ------------------------------------------------------------------ */

function CollectionInner<T extends { _id: string }>({
    title,
    subtitle,
    addLabel,
    emptyLabel,
    fields,
    items,
    summary,
    onAdd,
    onSave,
    onDelete,
    setItems,
    onError,
}: {
    title: string;
    subtitle: string;
    addLabel: string;
    emptyLabel: string;
    fields: FieldSpec[];
    items: T[];
    summary: (item: T) => React.ReactNode;
    onAdd: (draft: Draft) => Promise<T>;
    onSave: (id: string, draft: Draft) => Promise<T>;
    onDelete: (id: string) => Promise<unknown>;
    setItems: React.Dispatch<React.SetStateAction<T[]>>;
    onError: (msg: string) => void;
}) {
    const [editing, setEditing] = useState<string | null>(null);
    const [confirming, setConfirming] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    return (
        <div className="space-y-4">
            <div className="space-y-1">
                <h3 className="text-base font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{subtitle}</p>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4">
                <p className="mb-3 text-sm font-medium">{addLabel}</p>
                <RecordForm
                    fields={fields}
                    initial={{}}
                    submitLabel={t("common.add")}
                    submitIcon={<Plus className="h-4 w-4" aria-hidden />}
                    busy={busy === "add"}
                    onSubmit={async (draft) => {
                        setBusy("add");
                        try {
                            const created = await onAdd(draft);
                            setItems((prev) => [...prev, created]);
                            return true;
                        } catch (e) {
                            onError(message(e, t("settings.error.save")));
                            return false;
                        } finally {
                            setBusy(null);
                        }
                    }}
                />
            </div>

            <div className="space-y-2">
                {items.map((item) =>
                    editing === item._id ? (
                        <div key={item._id} className="rounded-xl border border-primary/40 bg-accent p-4">
                            <RecordForm
                                fields={fields}
                                initial={item as unknown as Draft}
                                submitLabel={t("common.save")}
                                submitIcon={<Save className="h-4 w-4" aria-hidden />}
                                busy={busy === item._id}
                                resetAfterSubmit={false}
                                onCancel={() => setEditing(null)}
                                onSubmit={async (draft) => {
                                    setBusy(item._id);
                                    try {
                                        const updated = await onSave(item._id, draft);
                                        setItems((prev) => prev.map((p) => (p._id === item._id ? updated : p)));
                                        setEditing(null);
                                        return true;
                                    } catch (e) {
                                        onError(message(e, t("settings.error.save")));
                                        return false;
                                    } finally {
                                        setBusy(null);
                                    }
                                }}
                            />
                        </div>
                    ) : (
                        <div
                            key={item._id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4"
                        >
                            <div className="min-w-0">{summary(item)}</div>

                            {confirming === item._id ? (
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium">{t("common.confirm_delete")}</span>
                                    <Button
                                        size="sm"
                                        variant="destructive"
                                        disabled={busy === item._id}
                                        onClick={async () => {
                                            setBusy(item._id);
                                            try {
                                                await onDelete(item._id);
                                                setItems((prev) => prev.filter((p) => p._id !== item._id));
                                            } catch (e) {
                                                onError(message(e, t("settings.error.delete")));
                                            } finally {
                                                setBusy(null);
                                                setConfirming(null);
                                            }
                                        }}
                                    >
                                        {t("common.delete")}
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                                        {t("common.no")}
                                    </Button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={Boolean(busy)}
                                        onClick={() => setEditing(item._id)}
                                    >
                                        {t("common.edit")}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={t("common.delete")}
                                        className="text-urgent hover:bg-urgent-soft hover:text-urgent"
                                        disabled={Boolean(busy)}
                                        onClick={() => setConfirming(item._id)}
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden />
                                    </Button>
                                </div>
                            )}
                        </div>
                    ),
                )}

                {items.length === 0 ? <p className="py-2 text-sm text-muted-foreground">{emptyLabel}</p> : null}
            </div>
        </div>
    );
}

function Collection<T extends { _id: string }>({
    title,
    subtitle,
    addLabel,
    emptyLabel,
    fields,
    items,
    summary,
    onAdd,
    onSave,
    onDelete,
    setItems,
    onError,
}: {
    title: string;
    subtitle: string;
    addLabel: string;
    emptyLabel: string;
    fields: FieldSpec[];
    items: T[];
    summary: (item: T) => React.ReactNode;
    onAdd: (draft: Draft) => Promise<T>;
    onSave: (id: string, draft: Draft) => Promise<T>;
    onDelete: (id: string) => Promise<unknown>;
    setItems: React.Dispatch<React.SetStateAction<T[]>>;
    onError: (msg: string) => void;
}) {
    const [editing, setEditing] = useState<string | null>(null);
    const [confirming, setConfirming] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    return (
        <Card className="bg-card shadow-sm">
            <CardHeader>
                <CardTitle className="text-lg">{title}</CardTitle>
                <p className="text-sm text-muted-foreground">{subtitle}</p>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="rounded-xl border border-border bg-surface p-4">
                    <p className="mb-3 text-sm font-medium">{addLabel}</p>
                    <RecordForm
                        fields={fields}
                        initial={{}}
                        submitLabel={t("common.add")}
                        submitIcon={<Plus className="h-4 w-4" aria-hidden />}
                        busy={busy === "add"}
                        onSubmit={async (draft) => {
                            setBusy("add");
                            try {
                                const created = await onAdd(draft);
                                setItems((prev) => [...prev, created]);
                                return true;
                            } catch (e) {
                                onError(message(e, t("settings.error.save")));
                                return false;
                            } finally {
                                setBusy(null);
                            }
                        }}
                    />
                </div>

                <div className="space-y-2">
                    {items.map((item) =>
                        editing === item._id ? (
                            <div key={item._id} className="rounded-xl border border-primary/40 bg-accent p-4">
                                <RecordForm
                                    fields={fields}
                                    initial={item as unknown as Draft}
                                    submitLabel={t("common.save")}
                                    submitIcon={<Save className="h-4 w-4" aria-hidden />}
                                    busy={busy === item._id}
                                    resetAfterSubmit={false}
                                    onCancel={() => setEditing(null)}
                                    onSubmit={async (draft) => {
                                        setBusy(item._id);
                                        try {
                                            const updated = await onSave(item._id, draft);
                                            setItems((prev) => prev.map((p) => (p._id === item._id ? updated : p)));
                                            setEditing(null);
                                            return true;
                                        } catch (e) {
                                            onError(message(e, t("settings.error.save")));
                                            return false;
                                        } finally {
                                            setBusy(null);
                                        }
                                    }}
                                />
                            </div>
                        ) : (
                            <div
                                key={item._id}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4"
                            >
                                <div className="min-w-0">{summary(item)}</div>

                                {confirming === item._id ? (
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-medium">{t("common.confirm_delete")}</span>
                                        <Button
                                            size="sm"
                                            variant="destructive"
                                            disabled={busy === item._id}
                                            onClick={async () => {
                                                setBusy(item._id);
                                                try {
                                                    await onDelete(item._id);
                                                    setItems((prev) => prev.filter((p) => p._id !== item._id));
                                                } catch (e) {
                                                    onError(message(e, t("settings.error.delete")));
                                                } finally {
                                                    setBusy(null);
                                                    setConfirming(null);
                                                }
                                            }}
                                        >
                                            {t("common.delete")}
                                        </Button>
                                        <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                                            {t("common.no")}
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={Boolean(busy)}
                                            onClick={() => setEditing(item._id)}
                                        >
                                            {t("common.edit")}
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            aria-label={t("common.delete")}
                                            className="text-urgent hover:bg-urgent-soft hover:text-urgent"
                                            disabled={Boolean(busy)}
                                            onClick={() => setConfirming(item._id)}
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden />
                                        </Button>
                                    </div>
                                )}
                            </div>
                        ),
                    )}

                    {items.length === 0 ? <p className="py-2 text-sm text-muted-foreground">{emptyLabel}</p> : null}
                </div>
            </CardContent>
        </Card>
    );
}

/* ------------------------------------------------------------------ */
/*  RecordForm: one input grid for every record on this screen          */
/* ------------------------------------------------------------------ */

function RecordForm({
    fields,
    initial,
    submitLabel,
    submitIcon,
    busy,
    onSubmit,
    onCancel,
    resetAfterSubmit = true,
}: {
    fields: FieldSpec[];
    initial: Draft;
    submitLabel: string;
    submitIcon?: React.ReactNode;
    busy?: boolean;
    onSubmit: (draft: Draft) => Promise<boolean>;
    onCancel?: () => void;
    resetAfterSubmit?: boolean;
}) {
    const [draft, setDraft] = useState<Draft>(initial);
    const set = (key: string, value: Draft[string]) => setDraft((d) => ({ ...d, [key]: value }));

    const uid = useId();
    const fieldId = (key: string) => `${uid}-${key}`;

    const missingRequired = fields.some((f) => f.required && !String(draft[f.key] ?? "").trim());

    return (
        <form
            onSubmit={async (e) => {
                e.preventDefault();
                if (missingRequired || busy) return;
                if ((await onSubmit(draft)) && resetAfterSubmit) setDraft({});
            }}
            className="space-y-3"
        >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {fields.map((f) =>
                    f.type === "checkbox" ? (
                        <label
                            key={f.key}
                            className={`flex items-center gap-2 text-sm ${f.wide ? "md:col-span-2" : ""}`}
                        >
                            <input
                                type="checkbox"
                                checked={Boolean(draft[f.key])}
                                onChange={(e) => set(f.key, e.target.checked)}
                                className="rounded border-border-strong"
                            />
                            {f.label}
                        </label>
                    ) : (
                        <div key={f.key} className={f.wide ? "md:col-span-2" : undefined}>
                            <label
                                className="mb-1 block text-sm font-medium text-muted-foreground"
                                htmlFor={fieldId(f.key)}
                            >
                                {f.label}
                                {f.required ? <span className="text-urgent"> *</span> : null}
                            </label>
                            <Input
                                id={fieldId(f.key)}
                                data-field={f.key}
                                type={f.type ?? "text"}
                                value={String(draft[f.key] ?? "")}
                                placeholder={f.hint}
                                onChange={(e) =>
                                    set(f.key, f.type === "number" ? Number(e.target.value) || 0 : e.target.value)
                                }
                            />
                        </div>
                    ),
                )}
            </div>

            <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" className="gap-1.5" disabled={busy || missingRequired}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : submitIcon}
                    {submitLabel}
                </Button>
                {onCancel ? (
                    <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={busy}>
                        {t("common.cancel")}
                    </Button>
                ) : null}
            </div>
        </form>
    );
}

/** An API error the caregiver can act on, or a plain fallback if it has none. */
function message(e: unknown, fallback: string): string {
    return e instanceof Error && e.message ? e.message : fallback;
}
