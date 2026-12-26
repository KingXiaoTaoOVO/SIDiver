#!/usr/bin/env python3
"""SIDiver StreamVox sidecar worker.

Runs in an isolated Python 3.12 environment managed by the SIDiver installer.
It exposes a tiny newline-delimited JSON protocol on stdout while keeping all
library / ModelScope progress output on stderr so the protocol is never
polluted. Audio is streamed back as base64 PCM16LE chunks and rendered by the
Electron renderer through WebAudio, which keeps the Node main process free of
native audio dependencies.

Protocol (one JSON object per line):
  stdin  -> {"type":"probe"}
            {"type":"synthesize","id":...,"text":...,"model":...,"device":...,
             "language":"zh|en|es","referenceAudio":...,"referenceText":...,
             "mode":"voice_clone|continuation"}
            {"type":"cancel","id":...}
            {"type":"shutdown"}
  stdout -> {"type":"ready","version":...}
            {"type":"probe_result","installed":true,"version":...,
             "modelLoaded":...,"running":...}
            {"type":"status","id":...,"stage":"loading_model|synthesizing"}
            {"type":"chunk","id":...,"sampleRate":...,"pcm":"<base64 PCM16LE>"}
            {"type":"done","id":...,"cancelled":false,"chunks":...,
             "samples":...,"telemetry":{...}}
            {"type":"error","id":...,"code":"...","message":"..."}
            {"type":"fatal","code":"...","message":"..."}
"""

from __future__ import annotations

import base64
import contextlib
import hashlib
import json
import os
import queue
import sys
import threading
import traceback
from pathlib import Path

# Keep the protocol stream pristine. Everything printed by third-party
# libraries (ModelScope progress bars, llama.cpp logs, warnings) goes to stderr.
try:
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
_PROTOCOL_OUT = sys.stdout
try:
    _PROTOCOL_OUT.reconfigure(encoding="utf-8", newline="\n")
except Exception:
    pass
try:
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
sys.stdout = sys.stderr

_LANGUAGE_NAMES = {
    "zh": "chinese",
    "zh-cn": "chinese",
    "zh-tw": "chinese",
    "en": "english",
    "en-us": "english",
    "en-gb": "english",
    "es": "spanish",
    "ja": "japanese",
    "ko": "korean",
    "fr": "french",
    "de": "german",
    "it": "italian",
    "pt": "portuguese",
    "ru": "russian",
    "ar": "arabic",
}

_PROTOCOL_LOCK = threading.Lock()


def emit(payload: dict) -> None:
    line = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    with _PROTOCOL_LOCK:
        try:
            _PROTOCOL_OUT.write(line + "\n")
            _PROTOCOL_OUT.flush()
        except Exception:
            # The parent process went away; nothing else we can do.
            os._exit(1)


def _error_payload(exc: BaseException, request_id: str | None, code: str = "synthesis_failed") -> dict:
    return {
        "type": "error",
        "id": request_id,
        "code": code,
        "message": str(exc).strip()[:500] or exc.__class__.__name__,
    }


def main() -> int:
    try:
        import numpy as np  # type: ignore
        import streamvox  # type: ignore
        from streamvox import TTSEngine  # type: ignore
    except Exception as exc:  # pragma: no cover - environment dependent
        emit(
            {
                "type": "fatal",
                "code": "streamvox_import_failed",
                "message": (
                    "StreamVox Python runtime is not installed or failed to import: "
                    f"{exc}"
                ),
            }
        )
        return 1

    state = {
        "engine": None,
        "model": None,
        "device": None,
        "voices": {},
        "current_id": None,
        "cancel": None,
        "running": False,
        "package_version": getattr(streamvox, "__version__", "unknown"),
    }
    state_lock = threading.Lock()
    jobs: "queue.Queue[dict | None]" = queue.Queue()

    def close_engine() -> None:
        eng = state.get("engine")
        state["engine"] = None
        state["model"] = None
        state["device"] = None
        state["voices"] = {}
        if eng is not None:
            try:
                eng.shutdown()
            except Exception:
                traceback.print_exc(file=sys.stderr)

    def ensure_engine(model: str, device: str) -> "TTSEngine":
        device = (device or "auto").strip().lower() or "auto"
        # StreamVox accepts auto / cpu / gpu / gpu:<N>. Normalize common alias
        # spellings so older settings or direct worker callers keep working.
        if device in {"cuda", "dml", "directml", "onnx-cuda", "llama-cuda"}:
            device = "gpu"
        elif device.startswith("cuda:"):
            device = "gpu:" + device.split(":", 1)[1]
        if state["engine"] is not None and state["model"] == model and state["device"] == device:
            return state["engine"]
        close_engine()
        try:
            eng = TTSEngine(model=model, device=device, fast_verify=True)
        except TypeError:
            # Older SDKs may not expose fast_verify; keep compatibility.
            eng = TTSEngine(model=model, device=device)
        state["engine"] = eng
        state["model"] = model
        state["device"] = device
        return eng

    def resolve_voice(engine: "TTSEngine", model: str, req: dict):
        audio = str(req.get("referenceAudio") or "").strip()
        text = str(req.get("referenceText") or "").strip()
        if not audio:
            return None, None
        path = Path(audio).expanduser()
        if not path.is_file():
            raise FileNotFoundError(f"reference audio not found: {path}")
        stat = path.stat()
        key = (
            model,
            str(path.resolve()),
            stat.st_mtime_ns,
            stat.st_size,
            text,
        )
        cached = state["voices"].get(key)
        if cached is not None:
            return cached, None
        digest = hashlib.sha256(
            f"{key[0]}|{key[1]}|{key[2]}|{key[3]}|{key[4]}".encode("utf-8")
        ).hexdigest()[:16]
        voice = engine.create_voice(
            voice_id=f"sidiver-{digest}",
            audio_path=str(path),
            prompt_text=text,
            persist=False,
        )
        state["voices"][key] = voice
        return voice, None

    def synth(req: dict) -> None:
        request_id = str(req.get("id") or "")
        text = str(req.get("text") or "").strip()
        model = str(req.get("model") or "moss-tts-nano-onnx").strip()
        device = str(req.get("device") or "auto").strip()
        language = str(req.get("language") or "").strip().lower()
        cancel_event = threading.Event()
        with state_lock:
            state["current_id"] = request_id
            state["cancel"] = cancel_event
            state["running"] = True
        if not text:
            emit(_error_payload(ValueError("text must not be empty"), request_id, "invalid_request"))
            with state_lock:
                state["running"] = False
            return

        try:
            emit({"type": "status", "id": request_id, "stage": "loading_model", "model": model})
            engine = ensure_engine(model, device)
            if cancel_event.is_set():
                emit({"type": "done", "id": request_id, "cancelled": True, "chunks": 0, "samples": 0})
                return

            voice, _ = resolve_voice(engine, model, req)
            is_moss = model.startswith("moss-tts-nano")
            if not is_moss and voice is None:
                raise RuntimeError(
                    "reference_audio_required: this voice-cloning model needs reference audio and reference text"
                )

            kwargs: dict = {}
            if is_moss:
                kwargs["mode"] = str(req.get("mode") or ("voice_clone" if voice is not None else "continuation"))
                kwargs["seed"] = 42
                if voice is not None and str(req.get("referenceText") or "").strip():
                    # MOSS continuation/clone can use the prompt transcript too.
                    pass
            else:
                lang_name = _LANGUAGE_NAMES.get(language.split("-")[0] if language else "")
                if lang_name:
                    kwargs["language"] = lang_name

            emit({"type": "status", "id": request_id, "stage": "synthesizing", "model": model})
            chunks = 0
            samples = 0
            cancelled = False
            gen = engine.stream(text=text, voice=voice, **kwargs)
            with contextlib.closing(gen):
                for chunk in gen:
                    if cancel_event.is_set():
                        cancelled = True
                        break
                    arr = np.asarray(chunk, dtype=np.float32).reshape(-1)
                    if arr.size == 0:
                        continue
                    pcm16 = (np.clip(arr, -1.0, 1.0) * 32767.0).astype("<i2", copy=False)
                    data = base64.b64encode(pcm16.tobytes()).decode("ascii")
                    emit(
                        {
                            "type": "chunk",
                            "id": request_id,
                            "sampleRate": int(engine.sample_rate),
                            "pcm": data,
                        }
                    )
                    chunks += 1
                    samples += int(arr.size)

            telemetry = None
            try:
                telem = getattr(engine, "last_telemetry", None)
                telemetry = telem.to_dict() if telem is not None and hasattr(telem, "to_dict") else None
            except Exception:
                telemetry = None
            emit(
                {
                    "type": "done",
                    "id": request_id,
                    "cancelled": cancelled,
                    "chunks": chunks,
                    "samples": samples,
                    "sampleRate": int(getattr(engine, "sample_rate", 24000) or 24000),
                    "telemetry": telemetry,
                }
            )
        except Exception as exc:
            traceback.print_exc(file=sys.stderr)
            emit(_error_payload(exc, request_id))
        finally:
            with state_lock:
                state["running"] = False
                state["current_id"] = None
                state["cancel"] = None

    def worker_loop() -> None:
        while True:
            req = jobs.get()
            if req is None:
                close_engine()
                return
            kind = req.get("type")
            if kind == "probe":
                with state_lock:
                    payload = {
                        "type": "probe_result",
                        "installed": True,
                        "version": state["package_version"],
                        "modelLoaded": state["model"],
                        "running": state["running"],
                    }
                emit(payload)
            elif kind == "synthesize":
                synth(req)

    worker = threading.Thread(target=worker_loop, name="streamvox-worker", daemon=True)
    worker.start()
    emit(
        {
            "type": "ready",
            "version": getattr(streamvox, "__version__", "unknown"),
            "platform": sys.platform,
        }
    )

    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError:
                emit({"type": "error", "code": "bad_json", "message": "invalid JSON request"})
                continue
            if not isinstance(msg, dict):
                emit({"type": "error", "code": "bad_request", "message": "request must be an object"})
                continue
            kind = msg.get("type")
            if kind == "cancel":
                with state_lock:
                    if state["cancel"] is not None:
                        state["cancel"].set()
                continue
            if kind == "shutdown":
                with state_lock:
                    if state["cancel"] is not None:
                        state["cancel"].set()
                jobs.put(None)
                break
            if kind in {"probe", "synthesize"}:
                jobs.put(msg)
                continue
            emit(
                {
                    "type": "error",
                    "code": "unsupported_request",
                    "message": f"unsupported request type: {kind}",
                }
            )
    finally:
        with state_lock:
            if state["cancel"] is not None:
                state["cancel"].set()
        jobs.put(None)
        worker.join(timeout=8.0)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())