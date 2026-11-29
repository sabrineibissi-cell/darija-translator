package ma.umi.translator.dto;

/**
 * Corps de {@code POST /api/translate}.
 * <ul>
 *   <li>{@code text} : texte à traduire (obligatoire)</li>
 *   <li>{@code sourceLang} : langue source, ex. "en" ou "French" (optionnel, détectée sinon)</li>
 * </ul>
 */
public class TranslationRequest {

    private String text;
    private String sourceLang;

    public TranslationRequest() {
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text;
    }

    public String getSourceLang() {
        return sourceLang;
    }

    public void setSourceLang(String sourceLang) {
        this.sourceLang = sourceLang;
    }
}
