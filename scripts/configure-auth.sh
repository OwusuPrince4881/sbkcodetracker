#!/usr/bin/env bash
# Configures Supabase Auth for the hosted dashboard through the Management API:
# site URL + redirect allow-list, GitHub login, Resend SMTP. Only sections whose
# credentials are present in .secrets.env are changed. Secrets are never printed.
# Usage: scripts/configure-auth.sh https://your-dashboard-url
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . <(tr -d $'\r' < ./.secrets.env); set +a  # tolerate CRLF from Windows editors
: "${SUPABASE_ACCESS_TOKEN:?SUPABASE_ACCESS_TOKEN is empty in .secrets.env}"
export SITE_URL="${1:?usage: scripts/configure-auth.sh <dashboard-url>}"
REF="kchojhxabunkbhljvwnm"
API="https://api.supabase.com/v1/projects/$REF/config/auth"

body=$(node -e '
  const e = process.env, site = e.SITE_URL.replace(/\/+$/, "");
  const b = {
    site_url: site,
    uri_allow_list: [site + "/**", "http://localhost:3000/**"].join(","),
  };
  if (e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET) {
    Object.assign(b, { external_github_enabled: true, external_github_client_id: e.GITHUB_CLIENT_ID, external_github_secret: e.GITHUB_CLIENT_SECRET });
  }
  // Resend only sends from domains you have verified; a free-mail sender (gmail.com, outlook.com, ...)
  // can never be verified, and configuring it would break every sign-in email.
  const freeMail = /@(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|me|aol|proton|protonmail|gmx|zoho)\.[a-z.]+$/i;
  if (e.RESEND_API_KEY && e.RESEND_FROM_EMAIL && freeMail.test(e.RESEND_FROM_EMAIL)) {
    console.error("SMTP skipped: RESEND_FROM_EMAIL must be on a domain you verified in Resend (not a free-mail address).");
  } else if (e.RESEND_API_KEY && e.RESEND_FROM_EMAIL) {
    Object.assign(b, {
      smtp_host: "smtp.resend.com", smtp_port: "465", smtp_user: "resend", smtp_pass: e.RESEND_API_KEY,
      smtp_admin_email: e.RESEND_FROM_EMAIL, smtp_sender_name: "SBK CodeTracker", rate_limit_email_sent: 60,
      // Free-tier projects may only customise email templates once custom SMTP is set.
      mailer_subjects_magic_link: "Your SBK CodeTracker sign-in link",
    });
  }
  process.stdout.write(JSON.stringify(b));
')

code=$(curl -sS -o /tmp/auth_patch.json -w "%{http_code}" -X PATCH "$API" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" --data-binary "$body")
echo "PATCH auth config -> HTTP $code"
[ "$code" -ge 300 ] && { head -c 600 /tmp/auth_patch.json; echo; }

# Stronger minimum password length (available on every plan).
code=$(curl -sS -o /dev/null -w "%{http_code}" -X PATCH "$API" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" \
  --data-binary '{"password_min_length":10}')
echo "PATCH password_min_length -> HTTP $code"

# Leaked-password protection (HaveIBeenPwned) needs the Pro plan; try it on its own.
code=$(curl -sS -o /tmp/auth_hibp.json -w "%{http_code}" -X PATCH "$API" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" \
  --data-binary '{"password_hibp_enabled":true}')
echo "PATCH leaked-password protection -> HTTP $code"
[ "$code" -ge 300 ] && { head -c 300 /tmp/auth_hibp.json; echo; }

# Redacted read-back of what is now configured.
curl -sS "$API" -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" | node -e '
  let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
    const c = JSON.parse(s);
    const pick = ["site_url","uri_allow_list","external_email_enabled","external_github_enabled","external_github_client_id",
                  "smtp_host","smtp_port","smtp_admin_email","smtp_sender_name","rate_limit_email_sent",
                  "password_hibp_enabled","password_min_length"];
    for (const k of pick) console.log(k.padEnd(26), JSON.stringify(c[k]));
    console.log("external_github_secret".padEnd(26), c.external_github_secret ? "(set)" : "(not set)");
    console.log("smtp_pass".padEnd(26), c.smtp_pass ? "(set)" : "(not set)");
  });'
rm -f /tmp/auth_patch.json /tmp/auth_hibp.json
