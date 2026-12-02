/**
 * The newsletter's two mails (PRD US-005): the double opt-in confirmation and
 * the bulletin itself. Plain text plus a simple HTML version in the v4 palette
 * (white tile on paper, gold-brown links). Pure: the URLs come in absolute.
 */
import { formatDayHeading, formatTime } from "@/lib/dates";

export const CONFIRM_SUBJECT = "Potrdite prijavo na oznanila Župnije Pirniče";

export type Mail = { subject: string; text: string; html: string };

const C = { paper: "#fafaf8", surface: "#ffffff", line: "#e5e2dc", ink: "#1f1c18", ink2: "#4d4840", ink3: "#6f685e", moss: "#7a5c1e", gold: "#7d5f1c" };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Helvetica,Arial,sans-serif";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const para = (s: string) => esc(s).replace(/\n/g, "<br>");

/** The page around every mail: paper background, one white tile, a grey footer line. */
export function frame(title: string, body: string, foot: string): string {
  return `<!doctype html><html lang="sl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};color:${C.ink};font-family:${FONT};font-size:16px;line-height:1.55">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="padding:0 8px 16px;font-size:15px;font-weight:700;letter-spacing:-0.02em;color:${C.ink}">Župnija Pirniče</td></tr>
<tr><td style="background:${C.surface};border:1px solid ${C.line};border-radius:20px;padding:32px 28px">${body}</td></tr>
<tr><td style="padding:16px 8px 0;font-size:13px;color:${C.ink3}">${foot}</td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:${C.moss};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${esc(label)}</a>`;
export const link = (href: string, label: string) => `<a href="${esc(href)}" style="color:${C.moss};font-weight:600">${esc(label)}</a>`;
export const h = (text: string) => `<h2 style="margin:28px 0 8px;font-size:17px;font-weight:700;letter-spacing:-0.02em;color:${C.ink}">${esc(text)}</h2>`;

/** The confirmation mail's wording, verbatim from ZUP-19 (the link is the "Potrdi prijavo" button). */
export const CONFIRM_GREETING = "Pozdravljeni!";
export const CONFIRM_BODY = "Na spletni strani zupnija-pirnice.si ste se naročili na prejemanje mesečnih oznanil. S klikom na spodnjo povezavo potrdite svoj namen.";
export const CONFIRM_BUTTON = "Potrdi prijavo";
export const CONFIRM_IGNORE = "Če se niste naročili, sporočilo prezrite – brez potrditve vam oznanil ne bomo pošiljali.";

/** What a subscriber gets (US-006): the monthly bulletin, the weekly mail, or both. */
export type Lists = { monthly: boolean; weekly: boolean };
export const MONTHLY_LABEL = "mesečna oznanila";
export const WEEKLY_LABEL = "tedenska obvestila (vsako nedeljo)";
/** "mesečna oznanila in tedenska obvestila (vsako nedeljo)". */
export const listsLabel = (l: Lists) => [l.monthly && MONTHLY_LABEL, l.weekly && WEEKLY_LABEL].filter(Boolean).join(" in ");

/**
 * The confirmation mail. Monthly only (as before US-006): ZUP-19's wording,
 * verbatim. With the weekly mail it names what was chosen.
 */
export function confirmMail(confirmUrl: string, lists: Lists = { monthly: true, weekly: false }): Mail {
  const onlyMonthly = lists.monthly && !lists.weekly;
  const subject = onlyMonthly ? CONFIRM_SUBJECT : "Potrdite prijavo na obvestila Župnije Pirniče";
  const bodyText = onlyMonthly
    ? CONFIRM_BODY
    : `Na spletni strani zupnija-pirnice.si ste se naročili na ${listsLabel(lists)}. S klikom na spodnjo povezavo potrdite svoj namen.`;
  const ignore = onlyMonthly ? CONFIRM_IGNORE : "Če se niste naročili, sporočilo prezrite – brez potrditve vam ne bomo pošiljali ničesar.";
  const text = [CONFIRM_GREETING, "", bodyText, "", `${CONFIRM_BUTTON}: ${confirmUrl}`, "", ignore].join("\n");
  const body = `<p style="margin:0 0 14px">${esc(CONFIRM_GREETING)}</p>
<p style="margin:0 0 24px;color:${C.ink2}">${esc(bodyText)}</p>
<p style="margin:0 0 24px">${button(confirmUrl, CONFIRM_BUTTON)}</p>
<p style="margin:0;color:${C.ink2}">${esc(ignore)}</p>`;
  return { subject, text, html: frame(subject, body, "") };
}

export type BulletinMailInput = {
  /** "oktober 2026" or "1.–7. november 2026" (bulletin/types.ts periodLabel). */
  period: string;
  issue?: string | null;
  article?: { title: string; text: string } | null;
  notices: string[];
  events: { title: string; date: string; time?: string | null; place?: string | null }[];
  /** Absolute: the site's /oznanila. */
  pageUrl: string;
  /** Absolute, or null when the bulletin was not uploaded as a PDF. */
  pdfUrl: string | null;
};

/** "Petek, 6. november ob 19.00, župnišče" */
const when = (e: BulletinMailInput["events"][number]) =>
  [formatDayHeading(e.date) + (e.time && e.time !== "00:00" ? ` ob ${formatTime(e.time)}` : ""), e.place].filter(Boolean).join(", ");

/** The bulletin as a mail; the same body for everyone, the unsubscribe link is per person. */
export function bulletinMail(b: BulletinMailInput, unsubscribeUrl: string): Mail {
  const subject = `Oznanila za ${b.period}`;
  const t: string[] = [subject + (b.issue ? ` (${b.issue})` : ""), ""];
  if (b.article) t.push(b.article.title, "", b.article.text, "");
  if (b.notices.length) t.push("OBVESTILA", "", ...b.notices.map((n) => `• ${n}`), "");
  if (b.events.length) t.push("DOGODKI", "", ...b.events.map((e) => `• ${e.title} — ${when(e)}`), "");
  t.push(`Vsa oznanila: ${b.pageUrl}`);
  if (b.pdfUrl) t.push(`Oznanila v PDF: ${b.pdfUrl}`);
  t.push("", "—", "Župnija Pirniče", `Odjava od oznanil po e-pošti: ${unsubscribeUrl}`);

  let body = `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:${C.gold}">Oznanila${b.issue ? ` · ${esc(b.issue)}` : ""}</p>
<h1 style="margin:0;font-size:26px;font-weight:700;letter-spacing:-0.03em">${esc(subject)}</h1>`;
  if (b.article) body += `${h(b.article.title)}<p style="margin:0;color:${C.ink2}">${para(b.article.text)}</p>`;
  if (b.notices.length) {
    body += h("Obvestila");
    body += `<ul style="margin:0;padding:0 0 0 20px;color:${C.ink2}">${b.notices.map((n) => `<li style="margin:0 0 8px">${para(n)}</li>`).join("")}</ul>`;
  }
  if (b.events.length) {
    body += h("Dogodki");
    body += b.events
      .map((e) => `<p style="margin:0 0 10px"><b style="color:${C.ink}">${esc(e.title)}</b><br><span style="font-size:14px;color:${C.ink3}">${esc(when(e))}</span></p>`)
      .join("");
  }
  body += `<p style="margin:28px 0 0">${button(b.pageUrl, "Oznanila na spletni strani")}</p>`;
  if (b.pdfUrl) body += `<p style="margin:14px 0 0;font-size:14px">${link(b.pdfUrl, "Prenesi oznanila v PDF")}</p>`;
  const foot = `Oznanila prejemate, ker ste se prijavili na spletni strani župnije. <a href="${esc(unsubscribeUrl)}" style="color:${C.ink3}">Odjava</a>`;
  return { subject, text: t.join("\n"), html: frame(subject, body, foot) };
}
