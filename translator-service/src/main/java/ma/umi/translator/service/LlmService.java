package ma.umi.translator.service;

/**
 * Abstraction over the LLM provider. The REST resource only depends on this interface,
 * so Gemini can be replaced by another provider or by a local model.
 */
public interface LlmService {

    /**
     * Translates {@code text} to Moroccan Arabic (Darija).
     *
     * @param text       the text to translate (non-blank)
     * @param sourceLang source language name or code, or {@code null} to auto-detect
     * @return the translation only, without commentary
     * @throws LlmException when the LLM cannot produce a translation
     */
    String translate(String text, String sourceLang);
}
