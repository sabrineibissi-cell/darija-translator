package ma.umi.translator;

import com.sun.net.httpserver.HttpServer;
import jakarta.json.Json;
import jakarta.json.JsonObject;
import ma.umi.translator.service.GeminiLlmService;
import ma.umi.translator.service.LlmException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.StringReader;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Teste le client Gemini contre un faux serveur local (aucun appel réel, aucune clé nécessaire). */
class GeminiLlmServiceTest {

    private HttpServer fake;
    private int status;
    private String responseBody;
    private final AtomicReference<String> path = new AtomicReference<>();
    private final AtomicReference<String> apiKeyHeader = new AtomicReference<>();
    private final AtomicReference<String> requestBody = new AtomicReference<>();

    @BeforeEach
    void startFake() throws Exception {
        fake = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        fake.createContext("/", exchange -> {
            path.set(exchange.getRequestURI().getPath());
            apiKeyHeader.set(exchange.getRequestHeaders().getFirst("x-goog-api-key"));
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] bytes = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        fake.start();
    }

    @AfterEach
    void stopFake() {
        fake.stop(0);
    }

    private GeminiLlmService service() {
        return new GeminiLlmService("test-key", "test-model", "http://localhost:" + fake.getAddress().getPort() + "/");
    }

    private static JsonObject parse(String json) {
        return Json.createReader(new StringReader(json)).readObject();
    }

    @Test
    void sendsExpectedRequestAndParsesTranslation() {
        status = 200;
        responseBody = "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"  لابا\"},{\"text\":\"س عليك  \"}]}}]}";

        String result = service().translate("How are you?", "English");

        assertEquals("لاباس عليك", result);
        assertEquals("/v1beta/models/test-model:generateContent", path.get());
        assertEquals("test-key", apiKeyHeader.get());

        JsonObject body = parse(requestBody.get());
        String userText = body.getJsonArray("contents").getJsonObject(0)
                .getJsonArray("parts").getJsonObject(0).getString("text");
        assertEquals("How are you?", userText);
        String system = body.getJsonObject("systemInstruction")
                .getJsonArray("parts").getJsonObject(0).getString("text");
        assertTrue(system.contains("Moroccan Arabic (Darija)"));
        assertTrue(system.contains("English"));
    }

    @Test
    void specialCharactersInTextAreEscaped() {
        status = 200;
        responseBody = "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"ok\"}]}}]}";

        service().translate("Il a dit : \"Où est la gare ?\"\nمرحبا", "French");

        String userText = parse(requestBody.get()).getJsonArray("contents").getJsonObject(0)
                .getJsonArray("parts").getJsonObject(0).getString("text");
        assertEquals("Il a dit : \"Où est la gare ?\"\nمرحبا", userText);
    }

    @Test
    void autoDetectsSourceLanguageWhenAbsent() {
        status = 200;
        responseBody = "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"ok\"}]}}]}";

        service().translate("Bonjour", null);

        String system = parse(requestBody.get()).getJsonObject("systemInstruction")
                .getJsonArray("parts").getJsonObject(0).getString("text");
        assertTrue(system.contains("detect it automatically"));
    }

    @Test
    void upstreamErrorBecomesLlmExceptionWithStatus() {
        status = 429;
        responseBody = "{\"error\":{\"message\":\"quota\"}}";

        LlmException e = assertThrows(LlmException.class, () -> service().translate("Hello", "en"));
        assertEquals(429, e.getUpstreamStatus());
    }

    @Test
    void emptyCandidatesBecomesLlmException() {
        status = 200;
        responseBody = "{\"candidates\":[]}";

        assertThrows(LlmException.class, () -> service().translate("Hello", "en"));
    }

    @Test
    void invalidJsonBecomesLlmException() {
        status = 200;
        responseBody = "<html>not json</html>";

        assertThrows(LlmException.class, () -> service().translate("Hello", "en"));
    }

    @Test
    void unexpectedJsonShapeBecomesLlmException() {
        status = 200;
        responseBody = "{\"candidates\":[{\"content\":\"not-an-object\"}]}";

        assertThrows(LlmException.class, () -> service().translate("Hello", "en"));
    }
}
