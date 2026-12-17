"""Builds the text that is sent to the model, and puts real names back afterwards.

People's names are replaced by neutral labels (P1, P2, ...) before anything
leaves the system. The labels are mapped back in the answer.
"""
import re
from dataclasses import dataclass

SYSTEM_PROMPT = (
    "You summarise a short group chat. Write a few short bullet points that cover the main "
    "topics, any decisions, and open questions or next steps. Use only what is in the chat, "
    "do not invent anything. Refer to people by their labels (P1, P2, ...). "
    "If the chat has very little content, say so in one sentence."
)


@dataclass
class Prompt:
    text: str
    # label -> real name
    labels: dict[str, str]
    message_count: int


def build_prompt(messages: list[dict], max_messages: int, max_chars: int) -> Prompt:
    """Turns stored messages into a transcript, newest messages kept if it is too long."""
    usable = [m for m in messages if not m.get("deleted") and (m.get("text") or "").strip()]
    usable = usable[-max_messages:]

    labels: dict[str, str] = {}  # real name -> label
    lines: list[str] = []
    for m in usable:
        name = m.get("name", "someone")
        label = labels.setdefault(name, f"P{len(labels) + 1}")
        text = " ".join(m["text"].split())
        lines.append(f"{label}: {text}")

    # drop the oldest lines until the transcript fits
    while lines and sum(len(line) + 1 for line in lines) > max_chars:
        lines.pop(0)

    return Prompt(
        text="Chat transcript:\n" + "\n".join(lines),
        labels={label: name for name, label in labels.items()},
        message_count=len(lines),
    )


def restore_names(summary: str, labels: dict[str, str]) -> str:
    """Replaces P1, P2, ... in the model's answer with the real names."""
    return re.sub(r"\bP(\d+)\b", lambda m: labels.get(m.group(0), m.group(0)), summary)
