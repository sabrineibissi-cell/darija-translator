package ma.umi.translator.dto;

/** Résultat d'une traduction : texte reçu, traduction en Darija, langue cible. */
public class TranslationResponse {

    private String original;
    private String translation;
    private String targetLang;

    public TranslationResponse() {
    }

    public TranslationResponse(String original, String translation, String targetLang) {
        this.original = original;
        this.translation = translation;
        this.targetLang = targetLang;
    }

    public String getOriginal() {
        return original;
    }

    public void setOriginal(String original) {
        this.original = original;
    }

    public String getTranslation() {
        return translation;
    }

    public void setTranslation(String translation) {
        this.translation = translation;
    }

    public String getTargetLang() {
        return targetLang;
    }

    public void setTargetLang(String targetLang) {
        this.targetLang = targetLang;
    }
}
