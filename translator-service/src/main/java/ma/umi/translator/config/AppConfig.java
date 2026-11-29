package ma.umi.translator.config;

/**
 * Reads configuration from JVM system properties first (-Dkey=value), then from
 * environment variables. Secrets (API key, credentials) are never hard-coded.
 */
public final class AppConfig {

    private AppConfig() {
    }

    /** Returns the configured value, or {@code null} when missing or blank. */
    public static String get(String key) {
        String value = System.getProperty(key);
        if (value == null || value.isBlank()) {
            value = System.getenv(key);
        }
        return (value == null || value.isBlank()) ? null : value.trim();
    }

    public static String get(String key, String defaultValue) {
        String value = get(key);
        return value == null ? defaultValue : value;
    }

    public static int getInt(String key, int defaultValue) {
        String value = get(key);
        if (value == null) {
            return defaultValue;
        }
        try {
            return Integer.parseInt(value);
        } catch (NumberFormatException e) {
            throw new IllegalStateException("Configuration '" + key + "' must be an integer, got: " + value);
        }
    }
}
