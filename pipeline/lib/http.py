"""Downloads de fontes oficiais, com retomada e verificação de MD5."""

import hashlib
import time
from pathlib import Path

import requests

# Identificação genérica: nenhum dado pessoal vai para serviços externos.
HEADERS = {"User-Agent": "imobiliary-pipeline/1.0"}
TIMEOUT = 60
ATTEMPTS = 5
CHUNK = 1 << 20


def get(url: str) -> requests.Response:
    response = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    response.raise_for_status()
    return response


def head(url: str) -> requests.Response:
    response = requests.head(url, headers=HEADERS, timeout=TIMEOUT, allow_redirects=True)
    response.raise_for_status()
    return response


def resolve_url(url: str) -> str:
    """URL final depois dos redirecionamentos (a Geofabrik aponta `-latest` para o arquivo datado)."""
    return head(url).url


def file_md5(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "md5").hexdigest()


def download(url: str, dest: Path, md5: str, log=print) -> None:
    """Baixa para `dest.part` (retomando o que já veio) e só promove se o MD5 conferir."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_name(f"{dest.name}.{md5[:12]}.part")
    for stale in dest.parent.glob(f"{dest.name}.*.part"):
        if stale != part:  # sobra de uma versão que a fonte já não publica
            stale.unlink()
    for attempt in range(1, ATTEMPTS + 1):
        try:
            _fetch_into(url, part)
            break
        except requests.RequestException as error:
            if attempt == ATTEMPTS:
                raise
            log(f"download interrompido ({type(error).__name__}); tentativa {attempt + 1}")
            time.sleep(2**attempt)
    actual = file_md5(part)
    if actual != md5:
        part.unlink()
        raise RuntimeError(f"MD5 não confere para {url}: esperado {md5}, obtido {actual}")
    part.replace(dest)


def _fetch_into(url: str, part: Path) -> None:
    done = part.stat().st_size if part.exists() else 0
    headers = {**HEADERS, **({"Range": f"bytes={done}-"} if done else {})}
    with requests.get(url, headers=headers, timeout=TIMEOUT, stream=True) as response:
        if done and response.status_code == 416:  # já está completo
            return
        response.raise_for_status()
        with part.open("ab" if response.status_code == 206 else "wb") as file:
            for chunk in response.iter_content(CHUNK):
                file.write(chunk)
