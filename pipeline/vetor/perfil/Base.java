// Perfil Planetiler da base (E04-04): só o que o estilo usa, z8–z14. Camadas: roads, rail, water,
// green, landuse, place_labels e poi_labels (as categorias do entorno, vindas do E04-05). Sem POIs
// comerciais detalhados nem limites administrativos.
// Roda pelo lançador de arquivo único do Java 21: java -cp planetiler.jar Base.java ...
import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.FeatureMerge;
import com.onthegomap.planetiler.Planetiler;
import com.onthegomap.planetiler.Profile;
import com.onthegomap.planetiler.VectorTile;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.geo.GeometryException;
import com.onthegomap.planetiler.reader.SourceFeature;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class Base implements Profile {
  static final int MIN_ZOOM = 8;
  static final int MAX_ZOOM = 14;

  /** Classe no mapa, primeiro zoom da via, primeiro zoom do nome e ordem de desenho. */
  record Road(String kind, int zoom, int nameZoom, int order) {}

  static final Map<String, Road> ROADS = Map.ofEntries(
    Map.entry("motorway", new Road("motorway", 8, 11, 90)),
    Map.entry("trunk", new Road("trunk", 8, 11, 80)),
    Map.entry("primary", new Road("primary", 9, 12, 70)),
    Map.entry("secondary", new Road("secondary", 10, 12, 60)),
    Map.entry("tertiary", new Road("tertiary", 11, 13, 50)),
    Map.entry("residential", new Road("residential", 12, 14, 40)),
    Map.entry("unclassified", new Road("residential", 12, 14, 40)),
    Map.entry("road", new Road("residential", 12, 14, 40)),
    Map.entry("living_street", new Road("residential", 13, 14, 35)),
    Map.entry("pedestrian", new Road("pedestrian", 13, 14, 30)),
    Map.entry("service", new Road("service", 13, 14, 20)),
    Map.entry("track", new Road("track", 13, 14, 15)),
    Map.entry("footway", new Road("path", 14, 14, 10)),
    Map.entry("path", new Road("path", 14, 14, 10)),
    Map.entry("cycleway", new Road("path", 14, 14, 10)),
    Map.entry("bridleway", new Road("path", 14, 14, 10)),
    Map.entry("steps", new Road("path", 14, 14, 10)));

  static final Map<String, Integer> RAIL = Map.of(
    "rail", 9, "subway", 11, "light_rail", 11, "monorail", 11, "tram", 12, "narrow_gauge", 12);
  static final Map<String, Integer> WATERWAYS = Map.of("river", 10, "canal", 11, "stream", 13);
  static final Map<String, Integer> PLACES = Map.of(
    "city", 8, "town", 8, "suburb", 11, "village", 11, "quarter", 12, "neighbourhood", 13, "hamlet", 13);
  static final Set<String> POLYGON_LAYERS = Set.of("water", "green", "landuse");

  /** Rótulo de um ponto de interesse: primeiro zoom e ordem de importância. */
  record Label(int zoom, int order) {}

  /** As categorias do entorno (RF-31), as mesmas da tabela `poi`. */
  static final Map<String, Label> POIS = Map.of(
    "estacao", new Label(12, 1),
    "shopping", new Label(13, 2),
    "parque", new Label(13, 3),
    "saude", new Label(14, 4),
    "escola", new Label(14, 5),
    "mercado", new Label(14, 6));

  static boolean yes(SourceFeature source, String key) {
    return source.hasTag(key) && !source.hasTag(key, "no");
  }

  @Override
  public void processFeature(SourceFeature source, FeatureCollector features) {
    if ("water_polygons".equals(source.getSource())) {
      polygon(features, "water", "ocean", MIN_ZOOM);
      return;
    }
    if ("pois".equals(source.getSource())) {
      poi(source, features);
      return;
    }
    if (source.canBeLine()) {
      road(source, features);
      rail(source, features);
      waterway(source, features);
    }
    if (source.canBePolygon()) {
      areas(source, features);
    }
    place(source, features);
  }

  private void road(SourceFeature source, FeatureCollector features) {
    String highway = source.getString("highway");
    if (highway == null || source.hasTag("area", "yes")) {
      return;
    }
    boolean link = highway.endsWith("_link");
    Road road = ROADS.get(link ? highway.substring(0, highway.length() - 5) : highway);
    // Calçadas e travessias mapeadas à parte só poluem: a rua já está no mapa.
    if (road == null || source.hasTag("footway", "sidewalk", "crossing")) {
      return;
    }
    int zoom = road.zoom();
    if (link) {
      zoom = Math.max(zoom, 12);
    } else if (source.hasTag("service", "parking_aisle", "driveway")) {
      zoom = MAX_ZOOM;
    }
    line(features, "roads", road.kind(), zoom)
      .setAttr("link", link ? true : null)
      .setAttr("bridge", yes(source, "bridge") ? true : null)
      .setAttr("tunnel", yes(source, "tunnel") ? true : null)
      .setAttrWithMinzoom("name", source.getString("name"), Math.max(zoom, road.nameZoom()))
      .setSortKey(road.order());
  }

  private void rail(SourceFeature source, FeatureCollector features) {
    String railway = source.getString("railway");
    Integer zoom = railway == null ? null : RAIL.get(railway);
    if (zoom == null) {
      return;
    }
    // Pátios e desvios só no zoom mais próximo.
    line(features, "rail", railway, source.hasTag("service") ? MAX_ZOOM : zoom)
      .setAttr("bridge", yes(source, "bridge") ? true : null)
      .setAttr("tunnel", yes(source, "tunnel") ? true : null);
  }

  private void waterway(SourceFeature source, FeatureCollector features) {
    String waterway = source.getString("waterway");
    Integer zoom = waterway == null ? null : WATERWAYS.get(waterway);
    // Córregos canalizados sob a cidade não aparecem.
    if (zoom != null && !yes(source, "tunnel")) {
      line(features, "water", waterway, zoom);
    }
  }

  private void areas(SourceFeature source, FeatureCollector features) {
    if (source.hasTag("natural", "water") || source.hasTag("waterway", "riverbank")
        || source.hasTag("landuse", "reservoir")) {
      if (!yes(source, "tunnel")) {
        boolean river = source.hasTag("water", "river", "canal") || source.hasTag("waterway", "riverbank");
        boolean reservoir = source.hasTag("water", "reservoir") || source.hasTag("landuse", "reservoir");
        polygon(features, "water", river ? "river" : reservoir ? "reservoir" : "lake", MIN_ZOOM);
      }
      return;
    }
    if (source.hasTag("natural", "wood", "scrub", "wetland") || source.hasTag("landuse", "forest")) {
      polygon(features, "green", "wood", MIN_ZOOM);
    } else if (source.hasTag("leisure", "park", "garden", "nature_reserve", "golf_course")
        || source.hasTag("landuse", "recreation_ground", "village_green")) {
      polygon(features, "green", "park", 10);
    } else if (source.hasTag("landuse", "grass", "meadow") || source.hasTag("natural", "grassland")) {
      polygon(features, "green", "grass", 12);
    }
    if (source.hasTag("landuse", "residential")) {
      polygon(features, "landuse", "residential", 10);
    } else if (source.hasTag("landuse", "commercial", "retail")) {
      polygon(features, "landuse", "commercial", 11);
    } else if (source.hasTag("landuse", "industrial")) {
      polygon(features, "landuse", "industrial", 11);
    } else if (source.hasTag("landuse", "cemetery") || source.hasTag("amenity", "grave_yard")) {
      polygon(features, "landuse", "cemetery", 12);
    } else if (source.hasTag("amenity", "school", "college", "university", "hospital")) {
      polygon(features, "landuse", "institutional", 13);
    }
  }

  private void place(SourceFeature source, FeatureCollector features) {
    String place = source.getString("place");
    String name = source.getString("name");
    Integer zoom = place == null ? null : PLACES.get(place);
    if (zoom == null || name == null || !(source.isPoint() || source.canBePolygon())) {
      return;
    }
    var label = source.isPoint() ? features.point("place_labels") : features.pointOnSurface("place_labels");
    label
      .setAttr("class", place)
      .setAttr("name", name)
      .setZoomRange(zoom, MAX_ZOOM)
      .setBufferPixels(64)
      // O estilo desenha primeiro os lugares de maior hierarquia.
      .setSortKey(zoom);
  }

  private void poi(SourceFeature source, FeatureCollector features) {
    String kind = source.getString("class");
    Label label = POIS.get(kind);
    features.point("poi_labels")
      .setAttr("class", kind)
      .setAttr("name", source.getString("name"))
      .setZoomRange(label.zoom(), MAX_ZOOM)
      .setBufferPixels(32)
      .setSortKey(label.order());
  }

  private static FeatureCollector.Feature line(FeatureCollector features, String layer, String kind, int zoom) {
    return features.line(layer)
      .setAttr("class", kind)
      .setZoomRange(zoom, MAX_ZOOM)
      // Trechos curtos só saem depois de emendados (postProcessLayerFeatures).
      .setMinPixelSize(0)
      .setPixelTolerance(0.5)
      .setBufferPixels(4);
  }

  private static void polygon(FeatureCollector features, String layer, String kind, int zoom) {
    features.polygon(layer)
      .setAttr("class", kind)
      .setZoomRange(zoom, MAX_ZOOM)
      .setPixelTolerance(0.5)
      .setMinPixelSize("landuse".equals(layer) ? 4 : 2)
      .setBufferPixels(4);
  }

  @Override
  public List<VectorTile.Feature> postProcessLayerFeatures(String layer, int zoom, List<VectorTile.Feature> items)
      throws GeometryException {
    boolean detailed = zoom == MAX_ZOOM;
    if ("roads".equals(layer) || "rail".equals(layer)) {
      return FeatureMerge.mergeLineStrings(items, detailed ? 0 : 0.5, detailed ? 0.1 : 0.5, 4);
    }
    if ("water".equals(layer)) {
      // A camada mistura linhas (rios) e áreas: cada tipo é emendado do seu jeito.
      var lines = FeatureMerge.mergeLineStrings(
        items.stream().filter(item -> item.geometry().geomType() == com.onthegomap.planetiler.geo.GeometryType.LINE).toList(),
        detailed ? 0 : 0.5, detailed ? 0.1 : 0.5, 4);
      var areas = FeatureMerge.mergeMultiPolygon(
        items.stream().filter(item -> item.geometry().geomType() != com.onthegomap.planetiler.geo.GeometryType.LINE).toList());
      return java.util.stream.Stream.concat(areas.stream(), lines.stream()).toList();
    }
    return POLYGON_LAYERS.contains(layer) ? FeatureMerge.mergeMultiPolygon(items) : items;
  }

  @Override
  public String name() {
    return "Imobiliary — base";
  }

  @Override
  public String attribution() {
    return "© OpenStreetMap contributors";
  }

  public static void main(String[] args) throws Exception {
    Arguments arguments = Arguments.fromArgs(args);
    Planetiler planetiler = Planetiler.create(arguments)
      .setProfile(new Base())
      .addOsmSource("osm", Path.of(arguments.getString("osm_path", "recorte OSM de entrada")))
      .addParquetSource("pois", List.of(Path.of(arguments.getString("pois_path", "pontos de interesse (GeoParquet)"))));
    // Mar (derivado da linha de costa do OSM): vazio no ABC, necessário em município litorâneo.
    String ocean = arguments.getString("water_path", "polígonos de mar (zip); vazio para não usar", "");
    if (!ocean.isEmpty()) {
      planetiler.addShapefileSource("water_polygons", Path.of(ocean),
        "https://osmdata.openstreetmap.de/download/water-polygons-split-3857.zip");
    }
    planetiler.overwriteOutput(Path.of(arguments.getString("output", "PMTiles de saída"))).run();
  }
}
