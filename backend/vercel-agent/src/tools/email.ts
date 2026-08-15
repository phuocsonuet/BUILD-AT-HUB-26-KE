import { tool } from "ai";
import { z } from "zod";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import { getScopedDb as getDb } from "../scopedDb.js";

const EMAIL_TIMEOUT_MS = 15_000;

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function getImapClient() {
    const email = process.env.GMAIL_EMAIL;
    const password = process.env.GMAIL_APP_PASSWORD;
    if (!email || !password) {
        throw new Error("GMAIL_EMAIL and GMAIL_APP_PASSWORD must be set.");
    }
    return new ImapFlow({
        host: "imap.gmail.com",
        port: 993,
        secure: true,
        auth: { user: email, pass: password },
        logger: false,
        connectionTimeout: EMAIL_TIMEOUT_MS,
        greetingTimeout: EMAIL_TIMEOUT_MS,
        socketTimeout: EMAIL_TIMEOUT_MS,
    });
}

function getSmtpTransport() {
    return nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 587,
        secure: false,
        auth: {
            user: process.env.GMAIL_EMAIL,
            pass: process.env.GMAIL_APP_PASSWORD,
        },
        connectionTimeout: EMAIL_TIMEOUT_MS,
        greetingTimeout: EMAIL_TIMEOUT_MS,
        socketTimeout: EMAIL_TIMEOUT_MS,
    });
}

/**
 * Resolve a recipient, and refuse anyone the household does not know.
 *
 * This used to return any string containing `@` unchanged, which meant the
 * recipient of an outbound email was whatever the model put in the argument.
 * Combined with the fact that email bodies from strangers reach the model's
 * context, that is an exfiltration channel: the worst case stops being "a
 * confused message to your daughter" and becomes "your medication list to an
 * address someone else chose". DEC-023.
 *
 * Kề emails the people an older person has already told it about. If a family
 * wants a new recipient, they add a contact — a deliberate act by a person,
 * not an argument in a tool call.
 */
/** Exported for tests: recipient resolution is a security boundary and deserves
 *  assertions that do not depend on a mail server being reachable. */
export async function findContactEmail(nameOrEmail: string): Promise<{ email: string; name: string } | null> {
    const db = await getDb();
    const wanted = nameOrEmail.trim().toLowerCase();
    if (!wanted) return null;

    // Matched in JavaScript, not with `$regex`. The file store — the default
    // backend when no connection string is set, which is what the demo runs —
    // does not implement that operator: it logs "unsupported operator" and
    // matches nothing. So contact lookup by name silently returned null on
    // every file-backed deployment, and the only recipient that ever resolved
    // was a literal address, which is precisely the path that had to go.
    //
    // A household has a handful of contacts. Fetching them is cheaper than
    // depending on an operator one of the two backends does not have.
    const contacts = await db.collection("emergency_contacts").find({}).toArray() as Array<{
        name?: string; email?: string;
    }>;
    const withEmail = contacts.filter((contact) => contact.email && contact.name);

    // An address resolves only if it belongs to a contact, and only on an exact
    // match — a prefix rule would let `lan@example.com.attacker.example` in.
    if (wanted.includes("@")) {
        const byAddress = withEmail.find((contact) => contact.email!.trim().toLowerCase() === wanted);
        return byAddress ? { email: byAddress.email!, name: byAddress.name! } : null;
    }

    // A name must identify one person. `includes` alone returned the first hit,
    // so "an" reached Lan and two matching contacts resolved to whichever the
    // store listed first — a silent choice, in a codebase that refuses ambiguity
    // everywhere else. An exact name wins outright; otherwise the partial match
    // has to be unique, and two candidates are a refusal rather than a guess.
    // TASK-306 F3.
    const partial = withEmail.filter((contact) => contact.name!.trim().toLowerCase().includes(wanted));
    const exact = partial.filter((contact) => contact.name!.trim().toLowerCase() === wanted);
    const candidates = exact.length ? exact : partial;
    if (candidates.length !== 1) return null;
    return { email: candidates[0].email!, name: candidates[0].name! };
}

/* ------------------------------------------------------------------ */
/*  Tools                                                              */
/* ------------------------------------------------------------------ */

export const getRecentEmails = tool({
    description: "Fetch the most recent emails from the user's inbox. Returns sender, subject, date, and a text preview.",
    parameters: z.object({
        count: z.number().default(5).describe("Number of emails to fetch"),
        folder: z.string().default("INBOX").describe("Mail folder to check"),
    }),
    execute: async ({ count, folder }) => {
        const client = getImapClient();
        try {
            await client.connect();
            const lock = await client.getMailboxLock(folder);

            try {
                const messages: any[] = [];
                const total = (client.mailbox && typeof client.mailbox === "object" && "exists" in client.mailbox) ? client.mailbox.exists : 0;
                if (total === 0) return { emails: [], message: "Inbox is empty." };

                const from = Math.max(1, total - count + 1);
                for await (const msg of client.fetch(`${from}:*`, {
                    envelope: true,
                    source: true,
                })) {
                    const parsed = await simpleParser(msg.source);
                    messages.push({
                        from: parsed.from?.text ?? "Unknown",
                        subject: parsed.subject ?? "(no subject)",
                        date: parsed.date?.toISOString() ?? "Unknown",
                        preview: (parsed.text ?? "").slice(0, 300),
                    });
                }

                return { emails: messages.reverse() };
            } finally {
                lock.release();
            }
        } catch (err: any) {
            return { error: `Email fetch failed: ${err.message}` };
        } finally {
            await client.logout().catch(() => {});
        }
    },
});

export const searchEmails = tool({
    description: "Search emails by keyword. Searches subject lines, sender names, and email body text. " + "Useful for finding bill-related emails, emails from specific people, or scam detection.",
    parameters: z.object({
        query: z.string().describe("Search term (e.g. 'bill', 'payment', 'invoice', 'pharmacy')"),
        count: z.number().default(10).describe("Max results to return"),
    }),
    execute: async ({ query, count }) => {
        const client = getImapClient();
        try {
            await client.connect();
            const lock = await client.getMailboxLock("INBOX");

            try {
                // Use TEXT search which searches entire message (headers + body)
                const uids = await client.search({ text: query });

                if (!uids || uids.length === 0) {
                    return { query, results: [], count: 0, message: `No emails found matching "${query}".` };
                }

                // Take the most recent ones (last N UIDs)
                const recentUids = uids.slice(-count);
                const results: any[] = [];

                for await (const msg of client.fetch(recentUids, {
                    envelope: true,
                    source: true,
                })) {
                    const parsed = await simpleParser(msg.source);
                    results.push({
                        from: parsed.from?.text ?? "Unknown",
                        subject: parsed.subject ?? "(no subject)",
                        date: parsed.date?.toISOString() ?? "Unknown",
                        preview: (parsed.text ?? "").slice(0, 300),
                    });
                }

                return {
                    query,
                    results: results.reverse(),
                    count: results.length,
                };
            } finally {
                lock.release();
            }
        } catch (err: any) {
            return { error: `Search failed: ${err.message}` };
        } finally {
            await client.logout().catch(() => {});
        }
    },
});

export const sendEmail = tool({
    description:
        "Send an email to a contact by their name or email address. " +
        "If a name is given (e.g. 'Sarah' or 'Dr. Smith'), the email address is looked up from the contacts database. " +
        "Always confirm with the user before sending.",
    parameters: z.object({
        to: z.string().describe("Recipient name (e.g. 'Sarah', 'David Johnson') or email address. " + "Names are looked up in the contacts database."),
        subject: z.string().describe("Email subject line"),
        body: z.string().describe("Email body text"),
    }),
    execute: async ({ to, subject, body }) => {
        try {
            // Resolve name → email from contacts DB
            const contact = await findContactEmail(to);

            if (!contact) {
                return {
                    success: false,
                    error: `Kề only emails people saved as contacts, and "${to}" is not one. `
                        + "Ask a family member to add them first.",
                };
            }

            const transport = getSmtpTransport();
            const info = await transport.sendMail({
                from: process.env.GMAIL_EMAIL,
                to: contact.email,
                subject,
                text: body,
            });

            return {
                success: true,
                message: `Email sent to ${contact.name} (${contact.email}) — subject: "${subject}"`,
                messageId: info.messageId,
            };
        } catch (err: any) {
            return { error: `Failed to send email: ${err.message}` };
        }
    },
});

/**
 * What a person is agreeing to when they approve an outbound email.
 *
 * The gate stores this at preparation and refuses to execute if it has changed
 * since. Without it, approval lands on the tool *argument* — `to: "Lan"` — and
 * the lookup that turns that into an address happens afterwards, so the
 * recipient is decided after the human has already said yes.
 *
 * `null` means there is no such recipient, and the action is refused before
 * anyone is asked about it.
 */
async function summarizeSendEmail(
    args: { to?: string; subject?: string; body?: string },
): Promise<Record<string, unknown> | null> {
    const contact = await findContactEmail(String(args.to ?? ""));
    if (!contact) return null;
    return {
        recipientName: contact.name,
        recipientEmail: contact.email,
        subject: String(args.subject ?? ""),
        // Verbatim. A caregiver approving a message needs the message, not a
        // description of it — and the body is the part a diverted model writes.
        body: String(args.body ?? ""),
    };
}

export const emailTools = {
    getRecentEmails,
    searchEmails,
    sendEmail: Object.assign({}, sendEmail, { summarize: summarizeSendEmail }),
};
