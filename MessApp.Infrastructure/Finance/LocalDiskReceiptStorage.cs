using MessApp.Application.Finance;
using Microsoft.Extensions.Hosting;

namespace MessApp.Infrastructure.Finance;

/// <summary>
/// Receipts on the local filesystem. Fine for development; in a container this is
/// erased on every deploy, which is why <see cref="IsDurable"/> is false and
/// Program.cs refuses to start with it in production.
/// </summary>
public sealed class LocalDiskReceiptStorage : IReceiptStorage
{
    private readonly string _root;

    public LocalDiskReceiptStorage(IHostEnvironment environment)
        => _root = Path.Combine(environment.ContentRootPath, "App_Data", "bazar-receipts");

    public string Description => $"local disk ({_root})";
    public bool IsDurable => false;

    public async Task SaveAsync(string name, Stream content, string contentType, CancellationToken ct = default)
    {
        Directory.CreateDirectory(_root);
        // CreateNew, not Create: names are GUIDs, so a collision means something is
        // badly wrong and silently overwriting someone's receipt would hide it.
        await using var target = new FileStream(Resolve(name), FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await content.CopyToAsync(target, ct);
    }

    public Task<Stream?> OpenAsync(string name, CancellationToken ct = default)
    {
        var path = Resolve(name);
        if (!File.Exists(path)) return Task.FromResult<Stream?>(null);
        return Task.FromResult<Stream?>(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read));
    }

    public Task DeleteAsync(string name, CancellationToken ct = default)
    {
        var path = Resolve(name);
        if (File.Exists(path)) File.Delete(path);
        return Task.CompletedTask;
    }

    // Path.GetFileName strips any directory part, so a crafted name cannot escape
    // the receipts folder.
    private string Resolve(string name) => Path.Combine(_root, Path.GetFileName(name));
}
