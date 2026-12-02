// Extensão para a camada de imersão (§10.5.4): o E06 desenha no mesmo contexto WebGL e esconde
// prédios por aqui, sem editar o estilo.
import type { CustomLayerInterface, Map } from 'maplibre-gl';

import { buildingFeatureId } from '../buildings';
import { slotOf, SLOTS } from '../style/theme';
import type { ImmersionContext, MapImmersion } from '../types';

type Building = ReturnType<ImmersionContext['buildings']>[number];

type Sources = Pick<ImmersionContext, 'buildings' | 'trees'>;

export function immersionApi(map: Map, { buildings, trees }: Sources) {
  const hidden = new Set<number>();
  const mark = (sources: Building[], ids: Iterable<number>, foco: boolean) => {
    for (const id of ids) {
      for (const building of sources) map.setFeatureState({ ...building, id }, { foco });
    }
  };
  return {
    registerImmersion: (layer: MapImmersion): (() => void) => {
      const custom: CustomLayerInterface = {
        id: layer.id,
        type: 'custom',
        renderingMode: '3d',
        onAdd: (_map, gl) => layer.onAdd({ map, gl, buildings, trees }),
        render: (_gl, frame) => layer.render(frame),
        onRemove: () => layer.onRemove(),
      };
      // Abaixo dos rótulos, para o nome das ruas ficar legível sobre os volumes.
      const labels = map.getLayersOrder().find((id) => slotOf(id) === SLOTS.indexOf('rotulo'));
      map.addLayer(custom, labels);
      return () => {
        if (map.getLayer(layer.id)) map.removeLayer(layer.id);
      };
    },
    /** Texto = ID GERS (`buildingRef`); número = id da feição no tile. */
    setFocusBuildings: (ids: readonly (string | number)[], oculto: boolean) => {
      const features = ids.flatMap((id) => {
        const feature = typeof id === 'number' ? id : buildingFeatureId(id);
        return feature === null ? [] : [feature];
      });
      for (const id of features) {
        if (oculto) hidden.add(id);
        else hidden.delete(id);
      }
      mark(buildings(), features, oculto);
    },
    /** Um pacote que entrou depois herda os prédios já escondidos. */
    applyHidden: (sources: Building[]) => mark(sources, hidden, true),
  };
}
