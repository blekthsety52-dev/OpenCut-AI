"""LLM tool-calling route -- function calling for the agentic editor.

The frontend sends the conversation; this endpoint prepends the agent system
prompt, forwards the editor tool schemas to the LLM backend, and returns any
native tool calls. Small models that ignore native tool calling fall back to
a lenient JSON parse of the message content.
"""

import json
import logging
import re

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services import cloud_llm
from app.services.editor_tools import EDITOR_TOOLS, TOOL_PLAN_SYSTEM_PROMPT
from app.services.model_backend import llm_backend
from app.services.stream_utils import streamed_llm_response

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/llm", tags=["tools"])


class ChatMessage(BaseModel):
    role: str
    content: str


class ToolPlanRequest(BaseModel):
    messages: list[ChatMessage]
    model: str | None = None
    temperature: float | None = None
    timeline_state: dict | None = Field(default=None, alias="timelineState")
    # Cloud provider override: "gemini" | "openai" (OpenAI-compatible via
    # base_url). api_key comes from the client's Settings → API Keys store.
    provider: str | None = None
    api_key: str | None = Field(default=None, alias="apiKey")
    base_url: str | None = Field(default=None, alias="baseUrl")


class ToolCallResult(BaseModel):
    name: str
    arguments: dict = Field(default_factory=dict)


class ToolPlanResponse(BaseModel):
    message: str = ""
    tool_calls: list[ToolCallResult] = Field(default_factory=list)


def _extract_json_block(text: str) -> dict | None:
    """Pull the first JSON object out of a model response, tolerating fences."""
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    candidates = [cleaned]
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        candidates.append(cleaned[start : end + 1])

    for candidate in candidates:
        try:
            data = json.loads(candidate)
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            continue
    return None


def _calls_from_payload(data: dict) -> list[dict]:
    """Normalize tool calls from a parsed JSON payload into our shape."""
    raw_calls: list = []
    if isinstance(data.get("tool_calls"), list):
        raw_calls = data["tool_calls"]
    elif isinstance(data.get("tool_call"), dict):
        raw_calls = [data["tool_call"]]
    elif data.get("name") and isinstance(data.get("arguments", {}), (dict, str)):
        # Model emitted a bare single call
        raw_calls = [{"name": data["name"], "arguments": data.get("arguments", {})}]

    calls: list[dict] = []
    for call in raw_calls:
        if not isinstance(call, dict):
            continue
        fn = call.get("function", call)
        name = fn.get("name") if isinstance(fn, dict) else None
        if not name:
            continue
        args = fn.get("arguments", {}) if isinstance(fn, dict) else {}
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except json.JSONDecodeError:
                args = {}
        calls.append({"name": str(name), "arguments": args if isinstance(args, dict) else {}})
    return calls


def _fallback_tool_calls(content: str) -> list[dict]:
    """Best-effort extraction of tool calls from plain-text model output."""
    data = _extract_json_block(content)
    if not data:
        return []
    return _calls_from_payload(data)


@router.post("/tool-plan")
async def tool_plan(request: ToolPlanRequest):
    """One turn of the agent loop: LLM decides which editor tools to call.

    Returns {"message": str, "tool_calls": [{name, arguments}]}.
    The client executes the calls and posts the results back as new messages.
    """
    use_cloud = (
        request.provider in ("gemini", "openai") and bool(request.api_key)
    )
    if not use_cloud:
        available = await llm_backend.check_available()
        if not available:
            raise HTTPException(
                status_code=503,
                detail="No LLM backend available. Start Ollama or TurboQuant service.",
            )

    messages: list[dict] = [{"role": "system", "content": TOOL_PLAN_SYSTEM_PROMPT}]
    if request.timeline_state:
        messages.append(
            {
                "role": "system",
                "content": "Current timeline state:\n"
                + json.dumps(request.timeline_state, indent=2)[:8000],
            }
        )
    for msg in request.messages:
        if msg.role in ("user", "assistant", "tool"):
            messages.append({"role": msg.role, "content": msg.content})

    async def _work():
        temperature = (
            request.temperature if request.temperature is not None else 0.3
        )
        if use_cloud:
            try:
                if request.provider == "gemini":
                    result = await cloud_llm.gemini_chat_tools(
                        messages=messages,
                        tools=EDITOR_TOOLS,
                        api_key=request.api_key or "",
                        model=request.model,
                        temperature=temperature,
                    )
                else:
                    result = await cloud_llm.openai_chat_tools(
                        messages=messages,
                        tools=EDITOR_TOOLS,
                        api_key=request.api_key or "",
                        model=request.model,
                        base_url=request.base_url,
                        temperature=temperature,
                    )
            except httpx.HTTPStatusError as exc:
                raise HTTPException(
                    status_code=502,
                    detail=f"{request.provider} API error: {exc.response.status_code}",
                ) from exc
            except Exception as exc:
                logger.exception("Cloud LLM tool-plan failed")
                raise HTTPException(
                    status_code=502, detail=f"Cloud LLM request failed: {exc}"
                ) from exc
        else:
            result = await llm_backend.chat_tools(
                messages=messages,
                tools=EDITOR_TOOLS,
                model=request.model,
                temperature=temperature,
            )
        content = result.get("content", "") or ""
        tool_calls = result.get("tool_calls") or []

        if not tool_calls:
            tool_calls = _fallback_tool_calls(content)
            # If we recovered calls from the text, strip the JSON blob so the
            # user doesn't see raw tool syntax in the chat bubble.
            if tool_calls:
                data = _extract_json_block(content)
                if data:
                    remainder = content.replace(json.dumps(data, indent=2), "")
                    remainder = re.sub(r"```(?:json)?|```", "", remainder).strip()
                    if remainder:
                        content = remainder
                    else:
                        content = ""

        # Clamp tool_calls to known tools so hallucinated names never reach the client
        known = {t["function"]["name"] for t in EDITOR_TOOLS}
        tool_calls = [c for c in tool_calls if c.get("name") in known]

        return {
            "message": content.strip(),
            "tool_calls": tool_calls,
        }

    return streamed_llm_response(_work, error_detail="Tool planning failed.")
