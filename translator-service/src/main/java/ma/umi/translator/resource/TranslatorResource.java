package ma.umi.translator.resource;

import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import ma.umi.translator.dto.ApiError;
import ma.umi.translator.dto.TranslationRequest;
import ma.umi.translator.dto.TranslationResponse;
import ma.umi.translator.service.LlmException;
import ma.umi.translator.service.LlmService;

/**
 * Endpoint REST : {@code POST /api/translate}.
 * L'authentification Basic est imposée par le conteneur (voir WEB-INF/web.xml).
 */
@Path("/translate")
@Produces(MediaType.APPLICATION_JSON)
@RequestScoped
public class TranslatorResource {

    public static final int MAX_TEXT_LENGTH = 5000;
    public static final String TARGET_LANG = "Darija";

    @Inject
    LlmService llmService;

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    public Response translate(TranslationRequest request) {
        if (request == null || request.getText() == null || request.getText().isBlank()) {
            return error(Response.Status.BAD_REQUEST, "The 'text' field is required.");
        }
        String text = request.getText().trim();
        if (text.length() > MAX_TEXT_LENGTH) {
            return error(Response.Status.BAD_REQUEST,
                    "The text is too long (max " + MAX_TEXT_LENGTH + " characters).");
        }

        try {
            String translation = llmService.translate(text, request.getSourceLang());
            return Response.ok(new TranslationResponse(text, translation, TARGET_LANG)).build();
        } catch (LlmException e) {
            return error(Response.Status.BAD_GATEWAY, "Translation failed: " + e.getMessage());
        }
    }

    /** Vérification de disponibilité, publique (non couverte par la contrainte de sécurité). */
    @GET
    @Path("/health")
    public Response health() {
        return Response.ok("{\"status\":\"UP\"}").build();
    }

    private static Response error(Response.Status status, String message) {
        return Response.status(status)
                .type(MediaType.APPLICATION_JSON)
                .entity(new ApiError(status.getStatusCode(), message))
                .build();
    }
}
