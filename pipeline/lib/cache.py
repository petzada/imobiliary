"""Cache compartilhado (downloads e saídas) e escrita atômica."""

import json
import os
import subprocess
from contextlib import contextmanager
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parents[1]


def _main_checkout_root() -> Path:
    """Raiz do checkout principal: as worktrees dividem o mesmo cache."""
    try:
        git_dir = subprocess.run(
            ["git", "-C", str(PIPELINE_DIR), "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return PIPELINE_DIR.parent
    return Path(git_dir).parent


def cache_dir() -> Path:
    """`PIPELINE_CACHE` ou `pipeline/.cache` do checkout principal."""
    override = os.environ.get("PIPELINE_CACHE")
    if override:
        return Path(override).resolve()
    return _main_checkout_root() / "pipeline" / ".cache"


@contextmanager
def atomic_path(dest: Path):
    """Entrega um caminho temporário ao lado de `dest` e só o promove se não houver erro.

    O temporário preserva o sufixo (`.osm.pbf`), que o libosmium usa para escolher o formato.
    """
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f".tmp-{os.getpid()}-{dest.name}")
    tmp.unlink(missing_ok=True)
    try:
        yield tmp
        os.replace(tmp, dest)
    finally:
        tmp.unlink(missing_ok=True)


def write_json(dest: Path, data) -> None:
    with atomic_path(dest) as tmp:
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_json(path: Path):
    """Conteúdo do arquivo, ou `None` se não existir ou estiver corrompido."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
