package ma.umi.translator;

import jakarta.ws.rs.ApplicationPath;
import jakarta.ws.rs.core.Application;

/**
 * Point d'entrée Jakarta REST. WildFly (RESTEasy) découvre automatiquement les ressources
 * et les providers annotés du WAR : l'API est servie sous {@code /translator/api}.
 */
@ApplicationPath("/api")
public class TranslatorApplication extends Application {
}
