"""Cloud LLM providers with function calling (Gemini, OpenAI-compatible).

Used by the /api/llm/tool-plan route when the client supplies a provider +
API key. Returns the same {"content", "tool_calls"} shape as
LLMBackend.chat_tools so the agent loop is provider-agnostic.
"""

import json
import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)

GEMINI_DEFAULT_MODEL = "gemini-2.0-flash"
OPENAI_DEFAULT_MODEL = "gpt-4o-mini"
OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1"

_TIMEOUT = httpx.Timeout(120, connect=10.0)


def _flatten_messages(messages: list[dict[str, Any]]) -> tuple[str, list[dict[str, str]]]:
    """Split system prompt from chat messages and normalize roles.

    `tool` result messages are flattened into user-role text — both Gemini
    and the OpenAI-compatible path understand them as plain context, and it
    avoids needing provider-specific tool_call_id bookkeeping.
    """
    system_parts: list[str] = []
    chat: list[dict[str, str]] = []
    for msg in messages:
        role = msg.get("role", "user")
        content = msg.get("content") or ""
        if role == "system":
            system_parts.append(content)
        elif role == "assistant":
            chat.append({"role": "assistant", "content": content})
        elif role == "tool":
            chat.append({"role": "user", "content": f"[tool result] {content}"})
        else:
            chat.append({"role": "user", "content": content})
    return "\n\n".join(system_parts), chat


def _gemini_declarations(tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Convert OpenAI-style tool defs to Gemini function_declarations."""
    declarations = []
    for tool in tools:
        fn = tool.get("function", {})
        declarations.append(
            {
                "name": fn.get("name"),
                "description": fn.get("description", ""),
                "parameters": fn.get("parameters", {"type": "object", "properties": {}}),
            }
        )
    return [d for d in declarations if d.get("name")]


async def gemini_chat_tools(
    *,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    temperature: float = 0.3,
) -> dict[str, Any]:
    """Gemini generateContent with function calling."""
    system, chat = _flatten_messages(messages)
    model_name = model or GEMINI_DEFAULT_MODEL

    contents = []
    for msg in chat:
        role = "model" if msg["role"] == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": msg["content"]}]})

    body: dict[str, Any] = {
        "contents": contents,
        "tools": [{"function_declarations": _gemini_declarations(tools)}],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": 2048,
        },
    }
    if system:
        body["system_instruction"] = {"parts": [{"text": system}]}

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model_name}:generateContent"
    )
    async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
        resp = await client.post(
            url,
            params={"key": api_key},
            json=body,
            headers={"Content-Type": "application/json"},
        )
        resp.raise_for_status()
        data = resp.json()

    content_text = ""
    tool_calls: list[dict[str, Any]] = []
    candidates = data.get("candidates") or []
    if candidates:
        parts = candidates[0].get("content", {}).get("parts", [])
        for part in parts:
            if "text" in part:
                content_text += part["text"]
            fc = part.get("functionCall")
            if fc and fc.get("name"):
                args = fc.get("args") or {}
                tool_calls.append(
                    {
                        "name": fc["name"],
                        "arguments": args if isinstance(args, dict) else {},
                    }
                )
    return {"content": content_text.strip(), "tool_calls": tool_calls}


async def openai_chat_tools(
    *,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    base_url: str | None = None,
    temperature: float = 0.3,
) -> dict[str, Any]:
    """OpenAI-compatible chat completions with tool calling.

    Works with OpenAI, OpenRouter, Groq, Together, local vLLM, etc. via
    base_url.
    """
    system, chat = _flatten_messages(messages)
    model_name = model or OPENAI_DEFAULT_MODEL
    root = (base_url or OPENAI_DEFAULT_BASE_URL).rstrip("/")

    oai_messages: list[dict[str, str]] = []
    if system:
        oai_messages.append({"role": "system", "content": system})
    oai_messages.extend(chat)

    async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
        resp = await client.post(
            f"{root}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model_name,
                "messages": oai_messages,
                "tools": tools,
                "tool_choice": "auto",
                "temperature": temperature,
                "max_tokens": 2048,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    choices = data.get("choices") or []
    message = choices[0].get("message", {}) if choices else {}
    content = message.get("content") or ""

    tool_calls: list[dict[str, Any]] = []
    for call in message.get("tool_calls") or []:
        fn = call.get("function", {})
        name = fn.get("name")
        if not name:
            continue
        args = fn.get("arguments", {})
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except json.JSONDecodeError:
                args = {}
        tool_calls.append(
            {"name": name, "arguments": args if isinstance(args, dict) else {}}
        )
    return {"content": content.strip(), "tool_calls": tool_calls}
