"""Codificação Terrarium em WebP sem perdas: altitude = R·256 + G + B/256 − 32768.

Perda no WebP corromperia a altitude. O peso se controla arredondando a altitude antes: cada
casa binária a menos zera um bit do canal B, que é o que não comprime.
"""

import warnings

import numpy as np
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile

OFFSET = 32768
# No modo sem perdas, QUALITY é esforço: 100 pesa quase o mesmo que 75 e demora 3 a 7 vezes mais.
EFFORT = 75


def encode(meters: np.ndarray, step: float) -> bytes:
    """Tile WebP com a altitude arredondada para múltiplos de `step` (potência de 2, em metros)."""
    value = np.round(meters.astype("float64") / step) * step + OFFSET
    units = np.clip(value * 256, 0, 2**24 - 1).astype("uint32")
    bands = np.stack([units >> 16, units >> 8, units]).astype("uint8")
    count, height, width = bands.shape
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", NotGeoreferencedWarning)  # o tile não leva georreferência
        with MemoryFile() as memory:
            options = {"driver": "WEBP", "LOSSLESS": True, "QUALITY": EFFORT}
            with memory.open(width=width, height=height, count=count, dtype="uint8", **options) as image:
                image.write(bands)
            return memory.read()


def decode(data: bytes) -> np.ndarray:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        with MemoryFile(data) as memory, memory.open() as image:
            red, green, blue = (image.read(band).astype("float64") for band in (1, 2, 3))
    return red * 256 + green + blue / 256 - OFFSET
