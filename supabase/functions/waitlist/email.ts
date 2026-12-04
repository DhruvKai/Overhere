// The two waitlist emails. Change the words here, then redeploy the function.
//   1. confirmEmail: straight after the form. Keep the "Confirm my place" button: the page tells people to look for it.
//   2. welcomeEmail: after they click it. They're on the waitlist.
// `name` is what someone typed into a public form, so it goes through esc() wherever it is used in the HTML.
export type Mail = { subject: string; text: string; html: string };

const FONT = "'Plus Jakarta Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const P = 'margin:0 0 24px;font-size:16px;line-height:1.6;color:#3F3F3F';

export function confirmEmail(name: string, url: string): Mail {
  const u = esc(url);
  return {
    subject: 'Confirm your place on the Overhere waitlist',
    text: `Hi ${name},

Thanks for your interest in Overhere: small plans near you, with people who want to go too.

Open this link to confirm your email and take your place on the waitlist:
${url}

If you didn't sign up, ignore this email and you won't be put on the waitlist.
Questions? Write to admin@overhere.social.`,
    html: layout('Confirm your place', 'One click and you\'re on the waitlist.', `
          <p style="${P}">Hi ${esc(name)}, thanks for your interest in Overhere: small plans near you, with people who want to go too.</p>
          <p style="${P}">Click the button to confirm your email and take your place on the waitlist.</p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="background:#336842;border-radius:12px">
            <a href="${u}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none">Confirm my place</a>
          </td></tr></table>
          <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#6B6B6B">Button not working? Open this link:<br><a href="${u}" style="color:#336842;word-break:break-all">${u}</a></p>`,
      "If you didn't sign up, ignore this email and you won't be put on the waitlist."),
  };
}

export function welcomeEmail(name: string): Mail {
  return {
    subject: "You're on the Overhere waitlist",
    text: `Hi ${name},

Your place is confirmed. We're opening Overhere one zone at a time, and we'll email you an invite when yours opens. There's nothing else you need to do.

On Overhere, you post a plan you're already making, like a movie, a coffee or a concert, and choose who joins. Or you find a plan near you and ask to come along.

You're getting this because you joined the Overhere waitlist. To be taken off it, or with any questions, write to admin@overhere.social.`,
    html: layout("You're on the waitlist", "Your place is confirmed. We'll email you when your zone opens.", `
          <p style="${P}">Hi ${esc(name)}, your place is confirmed. We're opening Overhere one zone at a time, and we'll email you an invite when yours opens. There's nothing else you need to do.</p>
          <p style="${P};margin-bottom:0">On Overhere, you post a plan you're already making, like a movie, a coffee or a concert, and choose who joins. Or you find a plan near you and ask to come along.</p>`,
      "You're getting this because you joined the Overhere waitlist. To be taken off it, write to admin@overhere.social."),
  };
}

// the same layout and colours as the welcome email and the templates in supabase/templates
const layout = (title: string, preview: string, body: string, why: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${title}</title>
<style>body{margin:0;padding:0;background:#F5F0E6}a{color:#336842}@media (max-width:600px){.card{border-radius:0!important;border-left:0!important;border-right:0!important}.pad{padding-left:24px!important;padding-right:24px!important}.h1{font-size:24px!important}}</style>
</head>
<body style="margin:0;padding:0;background:#F5F0E6;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F5F0E6">${preview}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#F5F0E6">
<tr><td align="center" style="padding:32px 12px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px">
    <tr><td style="padding:0 8px 20px;font-family:${FONT}">
      <a href="https://overhere.social" style="text-decoration:none;color:#1A1A1A;font-size:20px;font-weight:700;letter-spacing:-.3px">
        <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#1A1A1A;border:3px solid #3F7D4E;vertical-align:-2px"></span><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#1A1A1A;border:3px solid #3F7D4E;vertical-align:-2px;margin-left:2px"></span>&nbsp;&nbsp;Overhere</a>
    </td></tr>
    <tr><td class="card" style="background:#FFFDF8;border:1px solid #E7DFCF;border-top:6px solid #3F7D4E;border-radius:20px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        <tr><td class="pad" style="padding:36px 40px;font-family:${FONT};color:#1A1A1A">
          <h1 class="h1" style="margin:0 0 14px;font-size:28px;line-height:1.2;font-weight:700;letter-spacing:-.5px">${title}</h1>${body}
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:24px 16px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:#6B6B6B;text-align:center">
      ${why}<br><br>
      <a href="https://overhere.social/privacy" style="color:#6B6B6B">Privacy</a> &nbsp;&middot;&nbsp; <a href="mailto:admin@overhere.social" style="color:#6B6B6B">admin@overhere.social</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;
