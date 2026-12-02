// Perfil Planetiler dos prédios (E04-04): uma feição por prédio, com id estável, z14–z15.
// Roda pelo lançador de arquivo único do Java 21: java -cp planetiler.jar Predios.java ...
// O id numérico da feição vale nos dois zooms; o texto do ID GERS só entra no z15 porque, no z14,
// ele sozinho levava o tile mais denso do ABC a quase o dobro do máximo de 500 KB (PRD §9.9).
import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.Planetiler;
import com.onthegomap.planetiler.Profile;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.reader.SourceFeature;
import java.nio.file.Path;
import java.util.List;

public class Predios implements Profile {
  static final String LAYER = "buildings";
  static final int MAX_ZOOM = 15;
  // No z14 (cerca de 9 m por pixel) um contorno menor que isto não chega a um pixel.
  static final double MIN_AREA_Z14_M2 = 40;

  /**
   * Id numérico da feição (usado pelo feature-state): os 13 últimos dígitos hexadecimais do ID GERS,
   * 52 bits aleatórios que cabem num inteiro seguro do JavaScript. No cliente:
   * {@code parseInt(id.replaceAll('-', '').slice(-13), 16)}.
   */
  static long featureId(String gers) {
    String hex = gers.replace("-", "");
    return Long.parseLong(hex.substring(hex.length() - 13), 16);
  }

  @Override
  public void processFeature(SourceFeature source, FeatureCollector features) {
    if (!source.canBePolygon()) {
      return;
    }
    String id = source.getString("id");
    double area = ((Number) source.getTag("area_m2")).doubleValue();
    double height = ((Number) source.getTag("render_height")).doubleValue();
    features.polygon(LAYER)
      .setId(featureId(id))
      .setAttrWithMinzoom("id", id, MAX_ZOOM)
      .setAttr("class", source.getString("class"))
      .setAttr("render_height", Math.round(height * 10) / 10.0)
      .setZoomRange(area < MIN_AREA_Z14_M2 ? MAX_ZOOM : MAX_ZOOM - 1, MAX_ZOOM)
      .setMinPixelSize(0)
      .setMinPixelSizeAtMaxZoom(0)
      .setPixelTolerance(0.25)
      .setPixelToleranceAtMaxZoom(0.0625);
  }

  @Override
  public String name() {
    return "Imobiliary — prédios";
  }

  @Override
  public String attribution() {
    return "© OpenStreetMap contributors, Overture Maps Foundation";
  }

  public static void main(String[] args) throws Exception {
    Arguments arguments = Arguments.fromArgs(args);
    Planetiler.create(arguments)
      .setProfile(new Predios())
      .addParquetSource("predios", List.of(Path.of(arguments.getString("predios_path", "GeoParquet de entrada"))))
      .overwriteOutput(Path.of(arguments.getString("output", "PMTiles de saída")))
      .run();
  }
}
