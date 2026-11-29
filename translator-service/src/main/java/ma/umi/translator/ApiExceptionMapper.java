package ma.umi.translator;

import jakarta.json.JsonException;
import jakarta.json.bind.JsonbException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;
import ma.umi.translator.dto.ApiError;

import java.util.logging.Level;
import java.util.logging.Logger;

/** Transforme toute exception non gérée en {@link ApiError} JSON (400, 404, 405, 415, 500...). */
@Provider
public class ApiExceptionMapper implements ExceptionMapper<Throwable> {

    private static final Logger LOG = Logger.getLogger(ApiExceptionMapper.class.getName());

    @Override
    public Response toResponse(Throwable exception) {
        if (exception instanceof WebApplicationException web) {
            int status = web.getResponse().getStatus();
            String message = web.getMessage() != null ? web.getMessage() : "HTTP " + status;
            return build(status, message);
        }
        if (isMalformedJson(exception)) {
            return build(400, "Malformed JSON request.");
        }
        LOG.log(Level.SEVERE, "Unexpected error", exception);
        return build(500, "Internal server error.");
    }

    /** JSON invalide : l'exception peut être celle de JSON-B, de JSON-P ou de Jackson, parfois encapsulée. */
    private static boolean isMalformedJson(Throwable exception) {
        for (Throwable t = exception; t != null; t = t.getCause()) {
            if (t instanceof JsonbException
                    || t instanceof JsonException
                    || t.getClass().getName().startsWith("com.fasterxml.jackson.core")) {
                return true;
            }
        }
        return false;
    }

    private static Response build(int status, String message) {
        return Response.status(status)
                .type(MediaType.APPLICATION_JSON)
                .entity(new ApiError(status, message))
                .build();
    }
}
