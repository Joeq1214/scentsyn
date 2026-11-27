#!/usr/bin/env python3
"""
从真实录音提取无缝循环（48kHz / 16bit）
- 扫描候选起点，选首尾差异最小处
- 去直流、等功率交叉淡化、峰值归一化、TPDF 抖动
- 支持 wav 直接读取；mp3/m4a/ogg 需系统 ffmpeg

用法：
  python tools/extract_loops.py input.wav out.wav --seconds 16 --fade 1.2
  python tools/extract_loops.py ./recordings ./audio/loops --seconds 16 --manifest audio/manifest.json
"""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".ogg", ".flac", ".aiff", ".aif"}


def decode_to_wav(src: Path, dst: Path, rate: int) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("读取非 wav 需要安装 ffmpeg（或先转成 16bit wav）")
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-i", str(src), "-ac", "2", "-ar", str(rate), "-c:a", "pcm_s16le", str(dst)]
    subprocess.run(cmd, check=True)


def read_wav(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), "rb") as wf:
        channels = wf.getnchannels()
        width = wf.getsampwidth()
        rate = wf.getframerate()
        frames = wf.readframes(wf.getnframes())
    if width == 2:
        data = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    elif width == 3:
        raw = np.frombuffer(frames, dtype=np.uint8).reshape(-1, 3)
        vals = (raw[:, 0].astype(np.int32) | (raw[:, 1].astype(np.int32) << 8) | (raw[:, 2].astype(np.int32) << 16))
        vals = np.where(vals & 0x800000, vals - 0x1000000, vals)
        data = vals.astype(np.float32) / 8388608.0
    elif width == 4:
        data = np.frombuffer(frames, dtype="<i4").astype(np.float32) / 2147483648.0
    else:
        raise RuntimeError(f"不支持的位深：{width * 8}bit")
    data = data.reshape(-1, channels)
    return data, rate


def resample(data: np.ndarray, src_rate: int, dst_rate: int) -> np.ndarray:
    if src_rate == dst_rate:
        return data
    n_out = int(round(data.shape[0] * dst_rate / src_rate))
    x_old = np.linspace(0, 1, data.shape[0], endpoint=False)
    x_new = np.linspace(0, 1, n_out, endpoint=False)
    out = np.empty((n_out, data.shape[1]), dtype=np.float32)
    for ch in range(data.shape[1]):
        out[:, ch] = np.interp(x_new, x_old, data[:, ch]).astype(np.float32)
    return out


def pick_start(data: np.ndarray, rate: int, seconds: float, fade: float) -> int:
    seg = int((seconds + fade) * rate)
    fade_n = int(fade * rate)
    if seg >= data.shape[0]:
        return 0
    step = max(1, int(0.2 * rate))
    best_start, best_err = 0, float("inf")
    for start in range(0, data.shape[0] - seg, step):
        head = data[start:start + fade_n]
        tail = data[start + seg - fade_n:start + seg]
        # 比较首尾包络与波形，越小越适合做循环
        err = float(np.mean(np.abs(head - tail)))
        err += 0.15 * abs(float(np.sqrt(np.mean(head ** 2))) - float(np.sqrt(np.mean(tail ** 2))))
        if err < best_err:
            best_err, best_start = err, start
    return best_start


def make_loop(src: Path, dst: Path, seconds: float, fade: float, rate: int) -> dict:
    tmp = None
    try:
        if src.suffix.lower() == ".wav":
            try:
                data, src_rate = read_wav(src)
            except Exception:
                tmp = Path(tempfile.gettempdir()) / f"scentsyn_{os.getpid()}.wav"
                decode_to_wav(src, tmp, rate)
                data, src_rate = read_wav(tmp)
        else:
            tmp = Path(tempfile.gettempdir()) / f"scentsyn_{os.getpid()}.wav"
            decode_to_wav(src, tmp, rate)
            data, src_rate = read_wav(tmp)

        data = resample(data, src_rate, rate)
        data = data - np.mean(data, axis=0, keepdims=True)

        start = pick_start(data, rate, seconds, fade)
        seg_len = int((seconds + fade) * rate)
        seg = data[start:start + seg_len].copy()
        fade_n = min(int(fade * rate), seg.shape[0] // 3)

        if fade_n > 8:
            t = np.linspace(0, math.pi / 2, fade_n, dtype=np.float32)
            a = np.sin(t)[:, None]
            b = np.cos(t)[:, None]
            head = seg[:fade_n].copy()
            tail = seg[-fade_n:].copy()
            seg[:fade_n] = head * a + tail * b
            seg = seg[:-fade_n]  # 去掉已被混合进头部的尾巴

        peak = float(np.max(np.abs(seg))) or 1.0
        seg = seg * (0.89 / peak)

        # TPDF 抖动
        rng = np.random.default_rng(20260101)
        dither = (rng.random(seg.shape, dtype=np.float32) - rng.random(seg.shape, dtype=np.float32)) / 32768.0
        pcm = np.clip(seg + dither, -1.0, 1.0)
        pcm = (pcm * 32767.0).astype("<i2")

        dst.parent.mkdir(parents=True, exist_ok=True)
        with wave.open(str(dst), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(rate)
            wf.writeframes(pcm.tobytes())

        return {
            "file": str(dst).replace("\\", "/"),
            "source": src.name,
            "seconds": round(seg.shape[0] / rate, 3),
            "sampleRate": rate,
            "channels": 2,
            "peak": round(float(np.max(np.abs(pcm))) / 32767, 4),
            "fade": fade,
            "loopStart": round(start / rate, 3),
        }
    finally:
        if tmp and tmp.exists():
            tmp.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="从真实录音提取无缝循环")
    parser.add_argument("input", help="音频文件或目录")
    parser.add_argument("output", help="输出 wav 或目录（批量时）")
    parser.add_argument("--seconds", type=float, default=16.0)
    parser.add_argument("--fade", type=float, default=1.2)
    parser.add_argument("--rate", type=int, default=48000)
    parser.add_argument("--manifest", default="", help="生成 JSON 清单")
    args = parser.parse_args()

    src = Path(args.input)
    out = Path(args.output)
    entries = []

    if src.is_dir():
        out.mkdir(parents=True, exist_ok=True)
        files = sorted(p for p in src.iterdir() if p.suffix.lower() in AUDIO_EXT)
        if not files:
            print("目录中没有音频文件")
            return 1
        for f in files:
            dst = out / f"{f.stem}.wav"
            print(f"→ {f.name}")
            entries.append(make_loop(f, dst, args.seconds, args.fade, args.rate))
    else:
        if out.suffix.lower() != ".wav":
            out = out / f"{src.stem}.wav"
        entries.append(make_loop(src, out, args.seconds, args.fade, args.rate))

    for e in entries:
        print(f"  {e['file']}  {e['seconds']}s  peak {e['peak']}  fade {e['fade']}s")

    if args.manifest:
        mpath = Path(args.manifest)
        mpath.parent.mkdir(parents=True, exist_ok=True)
        mpath.write_text(json.dumps({"generated": True, "items": entries}, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"清单：{mpath}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
