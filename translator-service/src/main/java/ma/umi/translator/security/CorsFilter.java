package ma.umi.translator.security;

import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.container.ContainerResponseContext;
import jakarta.ws.rs.container.ContainerResponseFilter;
import jakarta.ws.rs.ext.Provider;
import ma.umi.translator.config.AppConfig;

import java.io.IOException;

/**
 * Ajoute les en-têtes CORS aux réponses de l'API, pour les clients exécutés dans un navigateur.
 * Origine autorisée : variable CORS_ALLOWED_ORIGIN (par défaut "*").
 *
 * <p>Une extension Chrome qui déclare le serveur dans {@code host_permissions} n'est pas soumise à CORS ;
 * ce filtre sert aux pages web classiques.
 */
@Provider
public class CorsFilter implements ContainerResponseFilter {

    private final String allowedOrigin = AppConfig.get("CORS_ALLOWED_ORIGIN", "*");

    @Override
    public void filter(ContainerRequestContext request, ContainerResponseContext response) throws IOException {
        var headers = response.getHeaders();
        headers.putSingle("Access-Control-Allow-Origin", allowedOrigin);
        headers.putSingle("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        headers.putSingle("Access-Control-Allow-Headers", "Authorization, Content-Type");
        headers.putSingle("Access-Control-Max-Age", "86400");
    }
}
