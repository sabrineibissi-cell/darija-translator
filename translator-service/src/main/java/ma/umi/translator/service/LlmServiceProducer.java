package ma.umi.translator.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Produces;

/** CDI producer : fournit l'implémentation {@link LlmService} (Gemini) à injecter dans la ressource REST. */
@ApplicationScoped
public class LlmServiceProducer {

    @Produces
    @ApplicationScoped
    public LlmService llmService() {
        return GeminiLlmService.fromConfig();
    }
}
