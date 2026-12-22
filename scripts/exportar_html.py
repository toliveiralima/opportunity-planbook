"""Cria uma cópia dos protótipos com a configuração de tema embutida."""
import argparse
from pathlib import Path
import re

def exportar(origem: Path, destino: Path) -> int:
    design = origem.resolve() / "design"
    destino = destino.resolve()
    if design == destino or design in destino.parents:
        raise ValueError("Escolha uma pasta nova fora de design.")
    tema = (design / "tailwind.config.js").read_bytes()
    if b"</script" in tema.lower():
        raise ValueError("O tema contém uma tag incompatível com o HTML embutido.")
    marcador = re.compile(rb'(<script id="tailwind-config" data-stitch-original-src="[^"]+") src="./tailwind[.]config[.]js"></script>')
    copia = {}
    for html in sorted(design.glob("*.html")):
        novo, n = marcador.subn(lambda m: m[1] + b'>' + tema + b'</script>', html.read_bytes())
        if n != 1:
            raise ValueError(f"Esperava uma configuração compartilhada em {html.name}. Verifique a versão do patch.")
        copia[html.name] = novo
    if not copia:
        raise ValueError("Nenhum protótipo encontrado.")
    destino.mkdir(parents=True, exist_ok=False)
    for nome, conteudo in copia.items():
        with (destino / nome).open("xb") as arquivo:
            arquivo.write(conteudo)
    return len(copia)

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("repositorio", type=Path, help="Raiz do repositório com o patch aplicado")
    cli.add_argument("destino", type=Path, help="Pasta nova de saída")
    args = cli.parse_args()
    print(f"{exportar(args.repositorio, args.destino)} protótipos exportados.")
