namespace MessApp.Application.Finance;

public interface IBazarReceiptService
{
    Task<(bool Success, string? Error)> UploadAsync(int bazarId, Stream content, string contentType, long length);
    Task<(Stream? Content, string? ContentType)> GetAsync(int bazarId);
    Task<(bool Success, string? Error)> DeleteAsync(int bazarId);

    /// <summary>
    /// Removes an orphaned object after its Bazar row is gone. Async because the
    /// store may be remote.
    /// </summary>
    Task DeleteStoredFileAsync(string? fileName);
}
