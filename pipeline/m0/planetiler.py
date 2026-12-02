"""Planetiler com o perfil padrão (OpenMapTiles), jar das releases oficiais no GitHub."""

import hashlib
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

import requests

from lib.cache import atomic_path, cache_dir
from lib.http import HEADERS

# Última release que roda em Java 21 (da 0.11 em diante exige Java 25).
VERSION = "0.10.2"
URL = f"https://github.com/onthegomap/planetiler/releases/download/v{VERSION}/planetiler.jar"
SHA256 = "f310bd0413e2e4512b27f4046d418664e8e1d3bf31603c2a70e23de06c167e4d"
# A máquina tem 16 GB divididos com outros processos.
HEAP = "3g"
THREADS = 4


def _sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def ensure_jar(*, offline: bool = False, log=print) -> Path:
    """Jar fixado por versão e SHA-256; só é executado se o conteúdo conferir."""
    jar = cache_dir() / "tools" / f"planetiler-{VERSION}" / "planetiler.jar"
    if jar.exists() and _sha256(jar) == SHA256:
        return jar
    if offline:
        raise RuntimeError(f"Sem o Planetiler {VERSION} em cache ({jar}); rode sem --offline.")
    log(f"baixando {URL}")
    with atomic_path(jar) as tmp:
        with requests.get(URL, headers=HEADERS, timeout=60, stream=True) as response:
            response.raise_for_status()
            with tmp.open("wb") as file:
                for chunk in response.iter_content(1 << 20):
                    file.write(chunk)
        actual = _sha256(tmp)
        if actual != SHA256:
            raise RuntimeError(f"SHA-256 não confere para {URL}: obtido {actual}")
    return jar


def command(jar: Path, osm: Path, output: Path, workdir: Path, options, *, offline: bool) -> list:
    """Linha de comando: fontes auxiliares (água, Natural Earth) ficam no cache compartilhado."""
    return [
        "java",
        f"-Xmx{HEAP}",
        "-jar",
        str(jar),
        f"--osm-path={osm}",
        f"--output={output}",
        f"--download-dir={cache_dir() / 'planetiler' / 'sources'}",
        f"--tmpdir={workdir / 'tmp'}",
        f"--threads={THREADS}",
        "--force",
        *([] if offline else ["--download"]),
        *options,
    ]


def run(osm: Path, output: Path, options=(), *, offline: bool = False, log=print) -> float:
    """Gera `output` (.pmtiles) e devolve a duração em segundos."""
    jar = ensure_jar(offline=offline, log=log)
    (cache_dir() / "tmp").mkdir(parents=True, exist_ok=True)
    # Pasta de trabalho vazia e própria: o Java não roda de dentro de uma pasta de downloads.
    workdir = Path(tempfile.mkdtemp(prefix="planetiler-", dir=cache_dir() / "tmp"))
    started = time.monotonic()
    try:
        with atomic_path(output) as tmp:
            subprocess.run(
                command(jar, osm, tmp, workdir, options, offline=offline), cwd=workdir, check=True
            )
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    return round(time.monotonic() - started, 1)
