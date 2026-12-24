"""Shared Career OS email layout for SMTP and hosted Supabase Auth."""

from html import escape
from pathlib import Path


def render_email(section, title, intro, note, *, button=None, reference=None, code=False):
    action = ""
    if button:
        action = f"""
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr><td bgcolor="#246044" style="border-radius:9px">
            <a href="{{{{ .ConfirmationURL }}}}" style="display:inline-block;padding:15px 24px;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px">{escape(button)}</a>
          </td></tr>
        </table>"""
    elif code:
        action = '<p style="margin:0;color:#246044;font-size:26px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>'
    elif reference:
        action = f'<p style="margin:0;color:#246044;font-size:14px;font-weight:bold">Ticket reference &nbsp; #{escape(reference)}</p>'
    action_line = f"      {action.strip()}\n" if action else ""
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)}</title>
  <style>@media only screen and (max-width:480px) {{ .card {{padding:24px 20px!important}} h1 {{font-size:26px!important}} }}</style>
</head>
<body style="margin:0;background:#f3f6f2">
<div style="display:none;max-height:0;overflow:hidden">{escape(intro)}</div>
<table width="100%" role="presentation" bgcolor="#f3f6f2" cellspacing="0" cellpadding="0" border="0">
<tr><td align="center" style="padding:32px 12px">
  <table width="100%" role="presentation" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;font-family:Arial,Helvetica,sans-serif;color:#18372b">
    <tr><td style="padding:0 0 22px 4px">
      <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
        <td width="36" height="36" align="center" bgcolor="#246044" style="border-radius:11px 11px 11px 4px;color:white;font:italic 23px Georgia,serif">C</td>
        <td style="padding-left:10px;font:bold 23px Arial,sans-serif;color:#18372b;letter-spacing:-1px">career<span style="color:#64766a;font-weight:normal">os</span></td>
      </tr></table>
    </td></tr>
    <tr><td bgcolor="#ffffff" class="card" style="padding:38px;border:1px solid #dce5dd;border-radius:16px">
      <p style="margin:0 0 14px;color:#246044;font-size:12px;letter-spacing:1.6px;font-weight:bold">{escape(section.upper())}</p>
      <h1 style="margin:0 0 16px;font-size:30px;line-height:1.2;letter-spacing:-0.8px">{escape(title)}</h1>
      <p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#364d41">{escape(intro)}</p>
{action_line}      <p style="margin:28px 0 0;padding:16px;background:#eef5ef;border-radius:9px;color:#395946;font-size:14px;line-height:1.55">{escape(note)}</p>
    </td></tr>
    <tr><td style="padding:20px 6px;font-size:13px;line-height:1.6;color:#53685b">Career OS &middot; Your job search workspace<br>This is an automated email. Please do not reply.</td></tr>
  </table>
</td></tr></table>
</body></html>"""


def support_email(reference):
    return render_email(
        "Support", "Your support reply is ready",
        "The Career OS team replied to your request. Open the private ticket link you saved when you submitted it to read the reply and continue the conversation.",
        "Keep your ticket link private. Anyone with the link can read the conversation. If you didn’t request support, you can ignore this email.",
        reference=reference,
    )


def interview_email(when):
    return render_email(
        "Interview reminder", f"Your interview starts in about {when}",
        "Open Scheduled interviews in Career OS to check the latest time, meeting details and preparation notes.",
        "For your privacy, we keep company names and meeting links out of reminder emails.",
    )


def auth_templates():
    templates = {
        "confirmation": render_email(
            "Welcome", "Confirm your email",
            "Thanks for joining Career OS. Confirm your email address to start tracking applications and preparing for interviews.",
            "If you didn’t create a Career OS account, you can ignore this email.",
            button="Confirm email address"),
        "recovery": render_email(
            "Account security", "Reset your password",
            "We received a request to reset your Career OS password. Use the button below to choose a new one.",
            "If you didn’t request a reset, ignore this email. Your password will stay the same.",
            button="Reset password"),
        "magic_link": render_email(
            "Account recovery", "Sign in to Career OS",
            "Use this one-time link to sign in. Then return to the recovery page to finish restoring access to your account.",
            "Never forward this sign-in link. If you didn’t request it, ignore this email.",
            button="Sign in to Career OS"),
        "email_change": render_email(
            "Account security", "Confirm your email change",
            "We received a request to change the email address for your Career OS account. Confirm the change below.",
            "If you didn’t request this change, leave the link unopened and contact support.",
            button="Confirm email change"),
        "invite": render_email(
            "Invitation", "Join Career OS",
            "You’ve been invited to track job applications and prepare for interviews with Career OS.",
            "This invitation is personal. If you weren’t expecting it, you can ignore this email.",
            button="Accept invitation"),
        "reauthentication": render_email(
            "Account security", "Verify your identity",
            "Enter this code in Career OS to continue.",
            "Never share this code. If you didn’t request it, you can ignore this email.", code=True),
    }
    for key, title in {
        "password_changed": "Your password was changed",
        "email_changed": "Your email address was changed",
        "phone_changed": "Your phone number was changed",
        "identity_linked": "A sign-in method was linked",
        "identity_unlinked": "A sign-in method was unlinked",
        "mfa_factor_enrolled": "A verification method was added",
        "mfa_factor_unenrolled": "A verification method was removed",
    }.items():
        templates[key + "_notification"] = render_email(
            "Account security", title, "This change was made to your Career OS account. If you made it, no action is needed.",
            "If you didn’t make this change, reset your password and contact Career OS support immediately.")
    return templates


if __name__ == "__main__":
    folder = Path(__file__).resolve().parents[1] / "supabase" / "templates"
    folder.mkdir(exist_ok=True)
    for name, html in auth_templates().items():
        (folder / f"{name}.html").write_text(html, encoding="utf-8")
