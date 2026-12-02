// Perfil Planetiler da base 2D do Brasil (E04-08, D32): só ruas, água, verde e rótulos, z0–z14, com
// as camadas e classes da base municipal (E04-04) para o mesmo estilo servir às duas.
// Roda pelo lançador de arquivo único do Java 21: java -cp planetiler.jar Brasil.java ...
import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.FeatureMerge;
import com.onthegomap.planetiler.Planetiler;
import com.onthegomap.planetiler.Profile;
import com.onthegomap.planetiler.VectorTile;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.geo.GeometryException;
import com.onthegomap.planetiler.geo.GeometryType;
import com.onthegomap.planetiler.reader.SourceFeature;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

public class Brasil implements Profile {
  static final int MAX_ZOOM = 14;
  /** Até este zoom as áreas vizinhas são fundidas (o mar chega em milhares de pedaços). */
  static final int UNION_ZOOM = 9;

  /** Classe no mapa, primeiro zoom da via, primeiro zoom do nome e ordem de desenho. */
  record Road(String kind, int zoom, int nameZoom, int order) {}

  static final Road RESIDENTIAL = new Road("residential", 12, 14, 40);
  static final Road PATH = new Road("path", 14, 14, 10);
  static final Map<String, Road> ROADS = Map.ofEntries(
    Map.entry("motorway", new Road("motorway", 4, 10, 90)),
    Map.entry("trunk", new Road("trunk", 5, 10, 80)),
    Map.entry("primary", new Road("primary", 7, 11, 70)),
    Map.entry("secondary", new Road("secondary", 9, 12, 60)),
    Map.entry("tertiary", new Road("tertiary", 10, 13, 50)),
    Map.entry("residential", RESIDENTIAL),
    Map.entry("unclassified", RESIDENTIAL),
    Map.entry("road", RESIDENTIAL),
    Map.entry("living_street", new Road("residential", 13, 14, 35)),
    Map.entry("pedestrian", new Road("pedestrian", 13, 14, 30)),
    Map.entry("service", new Road("service", 14, 14, 20)),
    Map.entry("track", new Road("track", 14, 14, 15)),
    Map.entry("footway", PATH),
    Map.entry("path", PATH),
    Map.entry("cycleway", PATH),
    Map.entry("bridleway", PATH),
    Map.entry("steps", PATH));

  static final Map<String, Integer> WATERWAYS = Map.of("river", 8, "canal", 11, "stream", 13);

  static boolean yes(SourceFeature source, String key) {
    return source.hasTag(key) && !source.hasTag(key, "no");
  }

  @Override
  public void processFeature(SourceFeature source, FeatureCollector features) {
    if ("water_polygons".equals(source.getSource())) {
      // Nenhum pedaço de mar é pequeno demais: descartar um abre um buraco no oceano.
      area(features, "water", "ocean", 0).setMinPixelSize(0);
      return;
    }
    if (source.canBeLine()) {
      road(source, features);
      waterway(source, features);
    }
    if (source.canBePolygon()) {
      inlandWater(source, features);
      green(source, features);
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
    if (road == null || source.hasTag("footway", "sidewalk", "crossing")) {
      return;
    }
    int zoom = road.zoom();
    if (link) {
      zoom = Math.max(zoom, 11);
    } else if (source.hasTag("service", "parking_aisle", "driveway")) {
      zoom = MAX_ZOOM;
    }
    // Ponte e túnel só de perto: antes disso, o atributo impediria emendar a rodovia.
    int detail = Math.max(zoom, 13);
    line(features, "roads", road.kind(), zoom)
      .setAttr("link", link ? true : null)
      .setAttrWithMinzoom("bridge", yes(source, "bridge") ? true : null, detail)
      .setAttrWithMinzoom("tunnel", yes(source, "tunnel") ? true : null, detail)
      .setAttrWithMinzoom("name", source.getString("name"), Math.max(zoom, road.nameZoom()))
      .setSortKey(road.order());
  }

  private void waterway(SourceFeature source, FeatureCollector features) {
    String waterway = source.getString("waterway");
    Integer zoom = waterway == null ? null : WATERWAYS.get(waterway);
    if (zoom != null && !yes(source, "tunnel")) {
      line(features, "water", waterway, zoom);
    }
  }

  private void inlandWater(SourceFeature source, FeatureCollector features) {
    boolean bank = source.hasTag("waterway", "riverbank");
    if (!(bank || source.hasTag("natural", "water") || source.hasTag("landuse", "reservoir"))
        || yes(source, "tunnel")) {
      return;
    }
    boolean river = bank || source.hasTag("water", "river", "canal");
    boolean reservoir = source.hasTag("water", "reservoir") || source.hasTag("landuse", "reservoir");
    area(features, "water", river ? "river" : reservoir ? "reservoir" : "lake", 4);
  }

  private void green(SourceFeature source, FeatureCollector features) {
    if (source.hasTag("natural", "wood", "scrub", "wetland") || source.hasTag("landuse", "forest")) {
      area(features, "green", "wood", 6).setMinPixelSizeBelowZoom(11, 4);
    } else if (source.hasTag("leisure", "park", "garden", "nature_reserve", "golf_course")
        || source.hasTag("landuse", "recreation_ground", "village_green")) {
      area(features, "green", "park", 9);
    } else if (source.hasTag("landuse", "grass", "meadow") || source.hasTag("natural", "grassland")) {
      area(features, "green", "grass", 12);
    }
  }

  /** Primeiro zoom do rótulo; 0 quando o lugar não entra. */
  static int placeZoom(String place, boolean capital, long population) {
    return switch (place) {
      case "country" -> 2;
      case "state" -> 4;
      case "city" -> capital || population >= 1_000_000 ? 4 : population >= 300_000 ? 5 : population >= 100_000 ? 6 : 7;
      case "town" -> population >= 30_000 ? 8 : 9;
      case "village", "suburb" -> 11;
      case "quarter" -> 12;
      case "neighbourhood", "hamlet" -> 13;
      default -> 0;
    };
  }

  static long population(String value) {
    if (value == null) {
      return 0;
    }
    String digits = value.replaceAll("[^0-9]", "");
    return digits.isEmpty() || digits.length() > 10 ? 0 : Long.parseLong(digits);
  }

  private void place(SourceFeature source, FeatureCollector features) {
    String place = source.getString("place");
    String name = source.getString("name");
    if (place == null || name == null || !(source.isPoint() || source.canBePolygon())) {
      return;
    }
    long population = population(source.getString("population"));
    int zoom = placeZoom(place, source.hasTag("capital", "yes", "4"), population);
    // País e estado só pelo ponto: o contorno deles repetiria o rótulo.
    boolean region = "country".equals(place) || "state".equals(place);
    if (zoom == 0 || region && !source.isPoint()) {
      return;
    }
    var label = source.isPoint() ? features.point("place_labels") : features.pointOnSurface("place_labels");
    label
      .setAttr("class", place)
      .setAttr("name", name)
      .setZoomRange(zoom, "country".equals(place) ? 5 : "state".equals(place) ? 8 : MAX_ZOOM)
      .setBufferPixels(64)
      // Primeiro o de maior hierarquia e, dentro dela, o mais populoso.
      .setSortKey(zoom * 100_000 - (int) Math.min(population / 200, 99_999))
      // De longe, no máximo 4 rótulos por quadrado de 64 px.
      .setPointLabelGridSizeAndLimit(12, 64, 4);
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

  private static FeatureCollector.Feature area(FeatureCollector features, String layer, String kind, int zoom) {
    return features.polygon(layer)
      .setAttr("class", kind)
      .setZoomRange(zoom, MAX_ZOOM)
      .setPixelTolerance(0.5)
      .setMinPixelSize(2)
      .setBufferPixels(4);
  }

  @Override
  public List<VectorTile.Feature> postProcessLayerFeatures(String layer, int zoom, List<VectorTile.Feature> items)
      throws GeometryException {
    if ("place_labels".equals(layer)) {
      return items;
    }
    boolean detailed = zoom == MAX_ZOOM;
    // Linhas (vias e rios) e áreas (água e verde): cada tipo é emendado do seu jeito.
    var lines = items.stream().filter(item -> item.geometry().geomType() == GeometryType.LINE).toList();
    var areas = items.stream().filter(item -> item.geometry().geomType() != GeometryType.LINE).toList();
    double shortest = detailed ? 0 : zoom <= 10 && "water".equals(layer) ? 4 : zoom <= 8 ? 1 : 0.5;
    lines = FeatureMerge.mergeLineStrings(lines, shortest, detailed ? 0.1 : 0.5, 4);
    areas = zoom <= UNION_ZOOM
      ? FeatureMerge.mergeNearbyPolygons(areas, 4, 4, 0.5, 0.5)
      : FeatureMerge.mergeMultiPolygon(areas);
    return Stream.concat(areas.stream(), lines.stream()).toList();
  }

  @Override
  public String name() {
    return "Imobiliary — base do Brasil";
  }

  @Override
  public String attribution() {
    return "© OpenStreetMap contributors";
  }

  public static void main(String[] args) throws Exception {
    Arguments arguments = Arguments.fromArgs(args);
    Planetiler planetiler = Planetiler.create(arguments)
      .setProfile(new Brasil())
      .addOsmSource("osm", Path.of(arguments.getString("osm_path", "extrato Brasil de entrada")));
    // Mar (derivado da linha de costa do OSM).
    String ocean = arguments.getString("water_path", "polígonos de mar (zip); vazio para não usar", "");
    if (!ocean.isEmpty()) {
      planetiler.addShapefileSource("water_polygons", Path.of(ocean),
        "https://osmdata.openstreetmap.de/download/water-polygons-split-3857.zip");
    }
    planetiler.overwriteOutput(Path.of(arguments.getString("output", "PMTiles de saída"))).run();
  }
}
