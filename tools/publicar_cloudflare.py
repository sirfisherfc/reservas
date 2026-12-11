"""Publica o portal de reservas no projeto Cloudflare Pages do Sir Fisher."""

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from preparar_cloudflare import RAIZ, preparar


PROJETO = "sirfisher-reservas"
DOMINIO = "reservas.sirfisher.com.br"
WRANGLER = "wrangler@4.173.0"


def publicar(producao: bool) -> None:
    sys.path.insert(0, str(RAIZ.parent / "gestao" / "scripts" / "cloudflare"))
    import cf  # Reutiliza a credencial do workspace, sem copiá-la para o portal.

    token = cf.credencial("CLOUDFLARE_API_TOKEN")
    if not token:
        raise SystemExit("Credencial Cloudflare indisponível no workspace.")
    zona = cf.api("GET", "/zones/" + cf.zona_id()).get("result") or {}
    if zona.get("name") != "sirfisher.com.br":
        raise SystemExit("Zona Cloudflare divergente.")
    conta = zona["account"]["id"]
    caminho = f"/accounts/{conta}/pages/projects/{PROJETO}"
    projeto = cf.api("GET", caminho).get("result") or {}
    if projeto.get("name") != PROJETO or projeto.get("production_branch") != "main":
        raise SystemExit("Projeto de destino ou branch de produção divergente.")

    revisao = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=RAIZ, text=True).strip()
    if producao:
        remoto = subprocess.check_output(
            ["git", "ls-remote", "--exit-code", "origin", "refs/heads/main"], cwd=RAIZ, text=True
        ).split()[0]
        dominio = cf.api("GET", f"{caminho}/domains/{DOMINIO}").get("result") or {}
        if revisao != remoto or dominio.get("status") != "active":
            raise SystemExit("Produção exige a revisão atual de origin/main e o domínio ativo.")

    npx = shutil.which("npx.cmd" if os.name == "nt" else "npx")
    if not npx:
        raise SystemExit("É necessário ter Node.js e npx disponíveis.")
    ambiente = {
        **os.environ,
        "CLOUDFLARE_API_TOKEN": token,
        "CLOUDFLARE_ACCOUNT_ID": conta,
        "WRANGLER_SEND_METRICS": "false",
    }
    branch = "main" if producao else "validar-portal"
    with TemporaryDirectory(prefix="sirfisher-reservas-") as pasta:
        preparar(Path(pasta))
        subprocess.run([
            npx, "--prefer-offline", "--yes", WRANGLER, "pages", "deploy", pasta,
            f"--project-name={PROJETO}", f"--branch={branch}",
            f"--commit-hash={revisao}", "--commit-dirty=false",
        ], cwd=RAIZ, env=ambiente, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--producao", action="store_true", help="publica a main no domínio oficial")
    publicar(parser.parse_args().producao)
