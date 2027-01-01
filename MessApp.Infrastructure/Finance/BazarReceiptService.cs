using MessApp.Application.Finance;
using MessApp.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace MessApp.Infrastructure.Finance;

/// <summary>
/// Validates receipt uploads and keeps the Bazar row in step with the stored
/// object. Where the bytes actually live is <see cref="IReceiptStorage"/>'s problem.
/// </summary>
public sealed class BazarReceiptService : IBazarReceiptService
{
    private const long MaxFileSize = 5 * 1024 * 1024;
    private readonly AppDbContext _db;
    private readonly IReceiptStorage _storage;
    private readonly ILogger<BazarReceiptService> _log;

    public BazarReceiptService(AppDbContext db, IReceiptStorage storage, ILogger<BazarReceiptService> log)
    {
        _db = db;
        _storage = storage;
        _log = log;
    }

    public async Task<(bool Success, string? Error)> UploadAsync(int bazarId, Stream content, string contentType, long length)
    {
        if (length <= 0 || length > MaxFileSize) return (false, "Receipt image must be between 1 byte and 5 MB.");
        var bazar = await _db.Bazars.Include(x => x.MessMonth).FirstOrDefaultAsync(x => x.Id == bazarId);
        if (bazar is null) return (false, "Bazar entry not found.");
        if (bazar.MessMonth.IsClosed) return (false, "This month is closed.");

        // Trust the bytes, not the declared content type.
        var header = new byte[12];
        var bytesRead = 0;
        while (bytesRead < header.Length)
        {
            var read = await content.ReadAsync(header.AsMemory(bytesRead));
            if (read == 0) break;
            bytesRead += read;
        }
        var (extension, verifiedType) = DetectImage(header.AsSpan(0, bytesRead));
        if (extension is null) return (false, "Only JPEG, PNG, or WebP receipt images are accepted.");
        if (!string.Equals(contentType, verifiedType, StringComparison.OrdinalIgnoreCase))
            return (false, "Image content type does not match the uploaded file.");

        if (content.CanSeek) content.Position = 0;
        else
        {
            // Rewind by rebuilding the stream: the S3 client needs to seek in order
            // to sign and length the body.
            var remainder = new MemoryStream();
            remainder.Write(header, 0, bytesRead);
            await content.CopyToAsync(remainder);
            remainder.Position = 0;
            content = remainder;
        }

        var newName = $"{Guid.NewGuid():N}{extension}";
        await _storage.SaveAsync(newName, content, verifiedType!);

        var oldName = bazar.ReceiptFileName;
        bazar.ReceiptFileName = newName;
        try
        {
            await _db.SaveChangesAsync();
        }
        catch
        {
            // The row still points at the old receipt, so the one just written is
            // unreachable. Drop it rather than leave it to be paid for forever.
            await SafeDeleteAsync(newName);
            throw;
        }

        await SafeDeleteAsync(oldName);
        return (true, null);
    }

    public async Task<(Stream? Content, string? ContentType)> GetAsync(int bazarId)
    {
        var fileName = await _db.Bazars.AsNoTracking().Where(x => x.Id == bazarId)
            .Select(x => x.ReceiptFileName).FirstOrDefaultAsync();
        if (fileName is null) return (null, null);
        var contentType = Path.GetExtension(fileName).ToLowerInvariant() switch
        {
            ".jpg" or ".jpeg" => "image/jpeg",
            ".png" => "image/png",
            ".webp" => "image/webp",
            _ => null
        };
        if (contentType is null) return (null, null);
        var stream = await _storage.OpenAsync(fileName);
        return stream is null ? (null, null) : (stream, contentType);
    }

    public async Task<(bool Success, string? Error)> DeleteAsync(int bazarId)
    {
        var bazar = await _db.Bazars.Include(x => x.MessMonth).FirstOrDefaultAsync(x => x.Id == bazarId);
        if (bazar is null) return (false, "Bazar entry not found.");
        if (bazar.MessMonth.IsClosed) return (false, "This month is closed.");
        if (bazar.ReceiptFileName is null) return (false, "This bazar entry has no receipt.");
        var fileName = bazar.ReceiptFileName;
        bazar.ReceiptFileName = null;
        await _db.SaveChangesAsync();
        await SafeDeleteAsync(fileName);
        return (true, null);
    }

    public Task DeleteStoredFileAsync(string? fileName) => SafeDeleteAsync(fileName);

    /// <summary>
    /// The database is already the source of truth by the time we get here, so a
    /// failed cleanup must not fail the request -- it only leaves an orphan.
    /// </summary>
    private async Task SafeDeleteAsync(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return;
        try
        {
            await _storage.DeleteAsync(name);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Could not delete orphaned receipt {Name} from {Store}.", name, _storage.Description);
        }
    }

    private static (string? Extension, string? ContentType) DetectImage(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
            return (".jpg", "image/jpeg");
        if (bytes.Length >= 8 && bytes[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }))
            return (".png", "image/png");
        if (bytes.Length >= 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes[8..12].SequenceEqual("WEBP"u8))
            return (".webp", "image/webp");
        return (null, null);
    }
}
