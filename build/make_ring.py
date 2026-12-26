#!/usr/bin/env python3
"""Makes the ring of incoming calls on the iPhone, like the one the app plays while it is open.
An iPhone plays the sound of a notification for less than 30 seconds, and the server sends a second one after 28.
Run from the repository root: python3 build/make_ring.py"""
import math
import struct
import wave

RATE, SECONDS = 16000, 28
TONES, PERIOD, TIMES = (740, 920, 740), 1.55, 18

burst = [0.0] * int(PERIOD * RATE)
for index, tone in enumerate(TONES):
    start = int(index * 0.18 * RATE)
    for n in range(RATE // 2):
        t = n / RATE
        # Quickly there, then fading like a bell. The last tone rings on a little longer.
        fade = min(1, t / 0.012) * math.exp(-t / (0.16 if index == 2 else 0.09))
        burst[start + n] += fade * sum(
            share * math.sin(2 * math.pi * times * tone * t) for times, share in ((1, 1), (2, 0.35), (3, 0.12))
        )

loudest = max(map(abs, burst))
samples = [int(round(29500 * value / loudest)) for value in burst] * TIMES
samples += [0] * (SECONDS * RATE - len(samples))

with wave.open("ios/App/App/ring.wav", "wb") as file:
    file.setnchannels(1)
    file.setsampwidth(2)
    file.setframerate(RATE)
    file.writeframes(struct.pack(f"<{len(samples)}h", *samples))
