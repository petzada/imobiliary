"""Grava id e coordenada de todos os nós de um `.osm.pbf`, sem passar pelo Python nó a nó.

Um callback Python por nó levaria mais de meia hora no Brasil; o índice `sparse_file_array`
do libosmium é escrito em C++ e depois filtrado em lote com numpy. Roda em processo próprio
porque o libosmium não fecha o arquivo do índice, e o Windows não apaga arquivo aberto.
"""

import sys

import numpy as np
import osmium

# Registro do índice: id e coordenada em 1e-7 grau. A folga no fim do arquivo vem com
# coordenada inválida (máximo do int32), que nenhum recorte seleciona.
RECORD = np.dtype([("id", "<u8"), ("x", "<i4"), ("y", "<i4")])
SCALE = 1e7


def main(source: str, dest: str) -> None:
    index = osmium.index.create_map(f"sparse_file_array,{dest}")
    reader = osmium.io.Reader(source, osmium.osm.NODE)
    try:
        osmium.apply(reader, osmium.NodeLocationsForWays(index))
    finally:
        reader.close()


if __name__ == "__main__":
    main(*sys.argv[1:])
