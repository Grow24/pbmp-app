#!/usr/bin/env python3
"""Parse an exported WhatsApp chat with WhatsApp Chat Exporter and write JSON."""

import json
import sys

from Whatsapp_Chat_Exporter import exported_handler
from Whatsapp_Chat_Exporter.data_model import ChatCollection, ChatStore


def main():
    if len(sys.argv) != 3:
        sys.stderr.write("usage: whatsapp-export-json.py CHAT.txt OUT.json\n")
        return 2
    source, target = sys.argv[1], sys.argv[2]
    data = ChatCollection()
    exported_handler.messages(source, data, assume_first_as_me=True)
    payload = {}
    for chat_id in data:
        chat = data[chat_id]
        if isinstance(chat, ChatStore):
            payload[chat_id] = chat.to_json()
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
