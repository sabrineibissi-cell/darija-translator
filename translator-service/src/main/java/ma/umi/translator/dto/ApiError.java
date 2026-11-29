package ma.umi.translator.dto;

/** Corps JSON de toutes les erreurs gérées par l'application : { "status": 400, "message": "..." }. */
public class ApiError {

    private int status;
    private String message;

    public ApiError() {
    }

    public ApiError(int status, String message) {
        this.status = status;
        this.message = message;
    }

    public int getStatus() {
        return status;
    }

    public void setStatus(int status) {
        this.status = status;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
