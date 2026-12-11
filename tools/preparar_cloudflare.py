"""Prepara uma revisão do portal para validar em Cloudflare Pages."""

import argparse
from io import BytesIO
from pathlib import Path, PurePosixPath
import subprocess
from zipfile import ZipFile


RAIZ = Path(__file__).resolve().parents[1]
ENTRADAS = ("index.html", "cancelar.html", "reveillon.html", "robots.txt", "sitemap.xml")
PASTAS = ("admin", "assets")
EXCLUIDOS = {"assets/img/README.md", "assets/js/config.example.js"}


def preparar(destino: Path) -> None:
    destino.mkdir(parents=True, exist_ok=True)
    if any(destino.iterdir()):
        raise ValueError("Use um diretório de saída vazio.")

    revisao = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=RAIZ, text=True).strip()
    arquivo_git = subprocess.check_output(
        ["git", "archive", "--format=zip", revisao, "--", *ENTRADAS, *PASTAS], cwd=RAIZ
    )
    with ZipFile(BytesIO(arquivo_git)) as arquivo:
        publicos = [entrada for entrada in arquivo.infolist()
                   if not entrada.is_dir() and entrada.filename not in EXCLUIDOS]
        for entrada in publicos:
            caminho = PurePosixPath(entrada.filename)
            if (caminho.is_absolute() or caminho.parts[0] not in (*ENTRADAS, *PASTAS)
                    or any(parte.startswith(".") for parte in caminho.parts)
                    or (entrada.external_attr >> 16) & 0o170000 == 0o120000):
                raise ValueError(f"Entrada inesperada no pacote: {entrada.filename}")
        for entrada in publicos:
            arquivo.extract(entrada, destino)

    (destino / "404.html").write_text(
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8">'
        '<title>Página não encontrada</title><h1>Página não encontrada</h1>'
        '<p><a href="/">Voltar às reservas do Sir Fisher</a></p></html>\n', encoding="utf-8"
    )
    (destino / "_headers").write_text(
        "https://sirfisher-reservas.pages.dev/*\n  X-Robots-Tag: noindex\n"
        "/admin/*\n  X-Robots-Tag: noindex\n"
        "/cancelar\n  X-Robots-Tag: noindex\n"
        "/cancelar.html\n  X-Robots-Tag: noindex\n", encoding="utf-8"
    )
    print(f"{len(publicos) + 2} arquivos preparados da revisão {revisao[:12]} em {destino}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destino", type=Path)
    preparar(parser.parse_args().destino.resolve())
