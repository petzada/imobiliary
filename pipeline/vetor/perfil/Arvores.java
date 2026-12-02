// Perfil Planetiler das árvores (E04-05): pontos num único zoom, lidos só pela camada three.js.
// Roda pelo lançador de arquivo único do Java 21: java -cp planetiler.jar Arvores.java ...
import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.Planetiler;
import com.onthegomap.planetiler.Profile;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.reader.SourceFeature;
import java.nio.file.Path;
import java.util.List;

public class Arvores implements Profile {
  static final int ZOOM = 15;

  @Override
  public void processFeature(SourceFeature source, FeatureCollector features) {
    features.point("trees")
      .setId(((Number) source.getTag("id")).longValue())
      .setAttr("especie", source.getString("especie"))
      .setAttr("porte", source.getString("porte"))
      .setZoomRange(ZOOM, ZOOM)
      // Sem borda: a mesma árvore não aparece em dois tiles.
      .setBufferPixels(0);
  }

  @Override
  public String name() {
    return "Imobiliary — árvores";
  }

  @Override
  public String attribution() {
    return "© OpenStreetMap contributors";
  }

  public static void main(String[] args) throws Exception {
    Arguments arguments = Arguments.fromArgs(args);
    Planetiler.create(arguments)
      .setProfile(new Arvores())
      .addParquetSource("arvores", List.of(Path.of(arguments.getString("arvores_path", "GeoParquet de entrada"))))
      .overwriteOutput(Path.of(arguments.getString("output", "PMTiles de saída")))
      .run();
  }
}
