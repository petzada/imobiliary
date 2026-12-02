"""Planetiler: jar das releases oficiais no GitHub, com o perfil padrão ou um perfil `.java` nosso."""

import hashlib
import os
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
LOG_TAIL = 40


def _sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def jar_path() -> Path:
    return cache_dir() / "tools" / f"planetiler-{VERSION}" / "planetiler.jar"


def sources_dir() -> Path:
    """Fontes auxiliares (água, Natural Earth), compartilhadas entre os passos."""
    return cache_dir() / "planetiler" / "sources"


def ensure_jar(*, offline: bool = False, log=print) -> Path:
    """Jar fixado por versão e SHA-256; só é executado se o conteúdo conferir."""
    jar = jar_path()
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


def command(jar: Path, output: Path, workdir: Path, options, *, profile=None, offline: bool) -> list:
    """Linha de comando. Com `profile`, o Java 21 compila e roda o arquivo `.java` sobre o jar."""
    launch = ["-cp", str(jar), str(profile)] if profile else ["-jar", str(jar)]
    return [
        "java",
        f"-Xmx{HEAP}",
        *launch,
        f"--output={output}",
        f"--download-dir={sources_dir()}",
        f"--tmpdir={workdir / 'tmp'}",
        f"--threads={THREADS}",
        "--force",
        *([] if offline else ["--download"]),
        *options,
    ]


def _low_priority() -> dict:
    """Argumentos do `subprocess` para o Java ceder a CPU aos outros processos da máquina."""
    if os.name == "nt":
        return {"creationflags": subprocess.BELOW_NORMAL_PRIORITY_CLASS}
    return {"preexec_fn": lambda: os.nice(10)}


def run(
    output: Path,
    options,
    *,
    profile=None,
    logfile=None,
    offline: bool = False,
    low_priority: bool = False,
    log=print,
) -> float:
    """Gera `output` (.pmtiles) e devolve a duração em segundos.

    Com `logfile`, a saída do Java vai para o arquivo e só o final aparece em caso de erro.
    """
    jar = ensure_jar(offline=offline, log=log)
    (cache_dir() / "tmp").mkdir(parents=True, exist_ok=True)
    # Pasta de trabalho vazia e própria: o Java não roda de dentro de uma pasta de downloads.
    workdir = Path(tempfile.mkdtemp(prefix="planetiler-", dir=cache_dir() / "tmp"))
    started = time.monotonic()
    try:
        with atomic_path(output) as tmp:
            args = command(jar, tmp, workdir, options, profile=profile, offline=offline)
            priority = _low_priority() if low_priority else {}
            if logfile is None:
                subprocess.run(args, cwd=workdir, check=True, **priority)
            else:
                _run_logged(args, workdir, Path(logfile), priority)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    return round(time.monotonic() - started, 1)


def _run_logged(args, workdir: Path, logfile: Path, priority: dict) -> None:
    logfile.parent.mkdir(parents=True, exist_ok=True)
    with logfile.open("wb") as sink:
        code = subprocess.run(
            args, cwd=workdir, stdout=sink, stderr=subprocess.STDOUT, **priority
        ).returncode
    if code:
        tail = logfile.read_text(encoding="utf-8", errors="replace").splitlines()[-LOG_TAIL:]
        raise RuntimeError("\n".join([f"Planetiler falhou ({code}); log em {logfile}:", *tail]))
