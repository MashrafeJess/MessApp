namespace MessApp.Application.Finance;

/// <summary>
/// Where receipt images physically live. The container filesystem is not a valid
/// answer in production: Fly.io replaces the machine on every deploy, which would
/// leave every Bazar row pointing at a file that no longer exists.
/// </summary>
public interface IReceiptStorage
{
    /// <summary>Human-readable name of the backing store, for logs and /health.</summary>
    string Description { get; }

    /// <summary>True when this store survives a redeploy.</summary>
    bool IsDurable { get; }

    Task SaveAsync(string name, Stream content, string contentType, CancellationToken ct = default);

    /// <summary>Returns null when the object is absent.</summary>
    Task<Stream?> OpenAsync(string name, CancellationToken ct = default);

    /// <summary>Deleting something that is not there is not an error.</summary>
    Task DeleteAsync(string name, CancellationToken ct = default);
}
