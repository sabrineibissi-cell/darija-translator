package ma.umi.translator.service;

/** Raised when the LLM provider is unreachable, rejects the call, or returns no usable text. */
public class LlmException extends RuntimeException {

    private final int upstreamStatus;

    public LlmException(String message) {
        this(message, 0, null);
    }

    public LlmException(String message, Throwable cause) {
        this(message, 0, cause);
    }

    public LlmException(String message, int upstreamStatus) {
        this(message, upstreamStatus, null);
    }

    public LlmException(String message, int upstreamStatus, Throwable cause) {
        super(message, cause);
        this.upstreamStatus = upstreamStatus;
    }

    /** HTTP status returned by the LLM provider, or 0 when not applicable. */
    public int getUpstreamStatus() {
        return upstreamStatus;
    }
}
