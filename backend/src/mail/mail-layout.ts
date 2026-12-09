const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

export interface MailContent {
  subject: string;
  /** Plain paragraphs; each is HTML-escaped. */
  paragraphs: string[];
  action?: { label: string; url: string };
  /** Small print under the button, e.g. link expiry. */
  footnote?: string;
}

export function renderMail(content: MailContent, orgName = 'Monja HRMS') {
  const paragraphs = content.paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.55">${escapeHtml(p)}</p>`).join('');
  const action = content.action
    ? `<p style="margin:22px 0"><a href="${escapeHtml(content.action.url)}" style="background:#4f46e5;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;display:inline-block">${escapeHtml(content.action.label)}</a></p>`
    : '';
  const footnote = content.footnote ? `<p style="margin:0;color:#64748b;font-size:12px">${escapeHtml(content.footnote)}</p>` : '';

  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#0f172a">
<div style="max-width:560px;margin:0 auto;padding:28px 16px">
<div style="font-weight:700;font-size:16px;margin-bottom:14px">${escapeHtml(orgName)}</div>
<div style="background:#fff;border-radius:12px;padding:26px 24px;font-size:14px">${paragraphs}${action}${footnote}</div>
<p style="color:#94a3b8;font-size:11px;margin-top:14px">This is an automated message from your HR system.</p>
</div></body></html>`;

  const text = [...content.paragraphs, content.action ? `${content.action.label}: ${content.action.url}` : '', content.footnote ?? '']
    .filter(Boolean)
    .join('\n\n');

  return { subject: content.subject, html, text };
}
