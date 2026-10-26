"""Notification channel providers. Each is independent and reports whether it is configured.
WhatsApp uses the official WhatsApp Business Cloud API only — never unofficial automation."""

import asyncio
import smtplib
from abc import ABC, abstractmethod
from email.message import EmailMessage

import httpx

from app.config import get_settings


class Notifier(ABC):
    channel: str

    @abstractmethod
    def configured(self) -> bool: ...

    @abstractmethod
    async def send(self, address: str, title: str, body: str) -> None: ...


class EmailNotifier(Notifier):
    channel = "email"

    def configured(self) -> bool:
        s = get_settings()
        return bool(s.smtp_host and s.smtp_from)

    async def send(self, address: str, title: str, body: str) -> None:
        s = get_settings()
        msg = EmailMessage()
        msg["Subject"] = title
        msg["From"] = s.smtp_from
        msg["To"] = address
        msg.set_content(body)

        def _send():
            with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=30) as smtp:
                smtp.starttls()
                if s.smtp_username:
                    smtp.login(s.smtp_username, s.smtp_password)
                smtp.send_message(msg)

        await asyncio.to_thread(_send)


class TelegramNotifier(Notifier):
    channel = "telegram"

    def configured(self) -> bool:
        return bool(get_settings().telegram_bot_token)

    async def send(self, address: str, title: str, body: str) -> None:
        token = get_settings().telegram_bot_token
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(f"https://api.telegram.org/bot{token}/sendMessage",
                                     json={"chat_id": address, "text": f"{title}\n\n{body}"})
        if resp.status_code >= 400:
            raise RuntimeError(f"Telegram HTTP {resp.status_code}")


class WhatsAppNotifier(Notifier):
    """WhatsApp Business Cloud API. Business-initiated messages outside the 24h service window
    require an approved message template; configure one in Meta Business Manager and adapt payload."""

    channel = "whatsapp"

    def configured(self) -> bool:
        s = get_settings()
        return bool(s.whatsapp_access_token and s.whatsapp_phone_number_id)

    async def send(self, address: str, title: str, body: str) -> None:
        s = get_settings()
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                f"https://graph.facebook.com/v20.0/{s.whatsapp_phone_number_id}/messages",
                headers={"Authorization": f"Bearer {s.whatsapp_access_token}"},
                json={"messaging_product": "whatsapp", "to": address, "type": "text",
                      "text": {"body": f"{title}\n\n{body}"[:4000]}},
            )
        if resp.status_code >= 400:
            raise RuntimeError(f"WhatsApp HTTP {resp.status_code}")


PROVIDERS: dict[str, Notifier] = {n.channel: n for n in (EmailNotifier(), TelegramNotifier(), WhatsAppNotifier())}


def provider_status() -> dict[str, bool]:
    return {name: p.configured() for name, p in PROVIDERS.items()}
