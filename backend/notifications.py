"""Optional support notifications. Keep ticket content and access links private."""

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from email_validator import EmailNotValidError, validate_email

if __package__:
    from .email_templates import support_email
else:
    from email_templates import support_email


def notify_support_reply(recipient: str, ticket_id: str) -> None:
    host = os.getenv("SMTP_HOST")
    if not host:
        return
    try:
        address = validate_email(recipient, check_deliverability=False).normalized
        message = EmailMessage()
        reference = ticket_id.split("-")[0].upper()
        message["From"] = formataddr(("Career OS Support", os.environ["SMTP_FROM"]))
        message["To"] = address
        message["Subject"] = "Career OS support replied to your request"
        message.set_content(
            f"Career OS Support replied to ticket #{reference}.\n\n"
            "Open the private ticket link you saved when you submitted your request "
            "to read the reply. If you did not request support, ignore this email."
        )
        message.add_alternative(support_email(reference), subtype="html")
        with smtplib.SMTP_SSL(host, int(os.getenv("SMTP_PORT", "465")),
                              timeout=10, context=ssl.create_default_context()) as smtp:
            smtp.login(os.environ["SMTP_USERNAME"], os.environ["SMTP_PASSWORD"])
            smtp.send_message(message)
    except (OSError, KeyError, ValueError, EmailNotValidError, UnicodeError):
        logging.getLogger(__name__).warning("Support reply notification failed")
