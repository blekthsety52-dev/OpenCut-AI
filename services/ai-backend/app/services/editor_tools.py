"""Editor tool definitions for LLM function calling.

These schemas are sent to the LLM (Ollama /api/chat `tools` parameter) so it can
invoke real editing operations instead of returning a static action list. The
frontend executes the calls against the editor and feeds results back.
"""

EDITOR_TOOLS: list[dict] = [
    {
        "type": "function",
        "function": {
            "name": "get_timeline_state",
            "description": "Get a summary of the current timeline: canvas size, fps, duration, and every track with its clips (id, name, type, start, end, duration). Call this first when you need to know what is on the timeline.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_elements_at_time",
            "description": "List all clips/elements present at a given timeline time (seconds). Useful before editing 'the clip at 12s'.",
            "parameters": {
                "type": "object",
                "properties": {"time": {"type": "number", "description": "Time in seconds"}},
                "required": ["time"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "split_clip",
            "description": "Split a clip at a time point. If track_id/element_id are omitted, splits the clip(s) under the playhead.",
            "parameters": {
                "type": "object",
                "properties": {
                    "time": {"type": "number", "description": "Split time in seconds"},
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                },
                "required": ["time"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_clip",
            "description": "Delete a clip from the timeline. Identify it by track_id+element_id, or omit both to delete the clip(s) under the playhead.",
            "parameters": {
                "type": "object",
                "properties": {
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                    "time": {"type": "number", "description": "Delete whatever is at this time instead"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "trim_clip",
            "description": "Trim a clip's timeline in/out points. Provide new start and/or end times in seconds (absolute timeline time).",
            "parameters": {
                "type": "object",
                "properties": {
                    "start": {"type": "number", "description": "New start time (s)"},
                    "end": {"type": "number", "description": "New end time (s)"},
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "move_clip",
            "description": "Move a clip to a new start time on the timeline (slip in time, not ripple).",
            "parameters": {
                "type": "object",
                "properties": {
                    "to_time": {"type": "number", "description": "New start time in seconds"},
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                },
                "required": ["to_time"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_volume",
            "description": "Set audio volume for a clip or the whole track. volume is linear 0.0-1.0 (or up to ~2.0 for boost).",
            "parameters": {
                "type": "object",
                "properties": {
                    "volume": {"type": "number"},
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                    "muted": {"type": "boolean"},
                },
                "required": ["volume"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_text",
            "description": "Add a text overlay/title to the timeline. position is one of top|center|bottom.",
            "parameters": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "start": {"type": "number", "description": "Start time s (default: playhead)"},
                    "duration": {"type": "number", "description": "Duration s (default 3)"},
                    "position": {"type": "string", "enum": ["top", "center", "bottom"]},
                    "font_size": {"type": "number"},
                    "color": {"type": "string", "description": "CSS color e.g. #ffffff"},
                    "font_family": {"type": "string"},
                },
                "required": ["text"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_transition",
            "description": "Add an outgoing transition to a visual clip. type is one of: fade, wipe-left, wipe-right, wipe-up, wipe-down, slide-left, slide-right, slide-up, slide-down, zoom-in, zoom-out, spin, glitch. Omit ids to apply to selected clips or all visual clips.",
            "parameters": {
                "type": "object",
                "properties": {
                    "type": {"type": "string"},
                    "duration": {"type": "number", "description": "Seconds (default 0.5)"},
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                },
                "required": ["type"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "remove_transition",
            "description": "Remove the outgoing transition from a visual clip (or selected clips).",
            "parameters": {
                "type": "object",
                "properties": {
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "apply_color_grade",
            "description": "Apply a color grading effect over a clip's time range. params keys: brightness, contrast, saturation, temperature, tint, gamma, highlights, shadows, fade, vignette (typical range 0-2, centered ~1; fade 0-1).",
            "parameters": {
                "type": "object",
                "properties": {
                    "params": {"type": "object", "additionalProperties": {"type": "number"}},
                    "name": {"type": "string", "description": "Label e.g. 'Cinematic'"},
                    "start": {"type": "number"},
                    "duration": {"type": "number"},
                    "track_id": {"type": "string"},
                    "element_id": {"type": "string"},
                },
                "required": ["params"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "apply_filter_preset",
            "description": "Apply a named color filter preset. Presets: Cinematic, Vintage, Cyberpunk, Pastel Dream, Inferno, Arctic, Faded Film, Noir, Sepia, Vivid, Cool, Warm, Dramatic, Fade, Inverse, Grayscale.",
            "parameters": {
                "type": "object",
                "properties": {
                    "preset": {"type": "string"},
                    "start": {"type": "number"},
                    "duration": {"type": "number"},
                },
                "required": ["preset"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_canvas_size",
            "description": "Change project canvas size/aspect ratio. preset: '16:9' (1920x1080), '9:16' (1080x1920), '1:1' (1080x1080), '4:5' (1080x1350), 'source' (restore original). Or give explicit width/height.",
            "parameters": {
                "type": "object",
                "properties": {
                    "preset": {"type": "string"},
                    "width": {"type": "number"},
                    "height": {"type": "number"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_fps",
            "description": "Set project frame rate. Common values: 24, 25, 30, 60.",
            "parameters": {
                "type": "object",
                "properties": {"fps": {"type": "number"}},
                "required": ["fps"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "seek_to",
            "description": "Move the playhead to a time (seconds).",
            "parameters": {
                "type": "object",
                "properties": {"time": {"type": "number"}},
                "required": ["time"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "export_project",
            "description": "Start exporting the project. format: mp4|webm, quality: low|medium|high|very_high.",
            "parameters": {
                "type": "object",
                "properties": {
                    "format": {"type": "string"},
                    "quality": {"type": "string"},
                },
                "required": [],
            },
        },
    },
]

TOOL_PLAN_SYSTEM_PROMPT = """\
You are an autonomous video-editing agent inside OpenCut AI. You control the \
timeline through function calls (tools). The user describes what they want in \
natural language; you translate it into tool calls.

Rules:
- Use get_timeline_state first when the request depends on what's on the \
timeline (clip names, times, counts).
- Chain multiple tool calls when needed (e.g. inspect, then edit).
- Times are in seconds on the timeline. Prefer element ids over guessing.
- When the user says "this/that clip", use the currently selected clips if \
any, otherwise the clip under the playhead.
- Every edit is undoable — do not ask for confirmation, just do it.
- Keep replies short: one or two sentences describing what you did or will do.
- If a request is ambiguous and you cannot resolve it from the timeline \
state, ask a short clarifying question instead of calling tools.
- After tool results come back, either call more tools or give the final \
answer. Do not repeat a tool call that already succeeded.
- Never invent clip ids — only use ids returned by get_timeline_state or \
get_elements_at_time.
"""
