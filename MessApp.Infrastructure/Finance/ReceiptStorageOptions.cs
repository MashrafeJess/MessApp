namespace MessApp.Infrastructure.Finance;

/// <summary>
/// Bound from the "ReceiptStorage" configuration section. Leave <see cref="Bucket"/>
/// empty to keep receipts on local disk, which is correct for development and wrong
/// for anything deployed.
/// </summary>
public sealed class ReceiptStorageOptions
{
    /// <summary>R2/S3 bucket name. Empty means "use local disk".</summary>
    public string? Bucket { get; set; }

    /// <summary>
    /// For Cloudflare R2: https://&lt;account-id&gt;.r2.cloudflarestorage.com
    /// Leave empty for real AWS S3, where the region determines the endpoint.
    /// </summary>
    public string? ServiceUrl { get; set; }

    public string? AccessKeyId { get; set; }
    public string? SecretAccessKey { get; set; }

    /// <summary>R2 ignores the region but the SDK still requires one.</summary>
    public string Region { get; set; } = "auto";

    /// <summary>Optional key prefix, so one bucket can hold several environments.</summary>
    public string Prefix { get; set; } = "bazar-receipts/";

    public bool UsesObjectStorage => !string.IsNullOrWhiteSpace(Bucket);
}
