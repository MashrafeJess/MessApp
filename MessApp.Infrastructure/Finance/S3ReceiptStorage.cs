using Amazon.S3;
using Amazon.S3.Model;
using MessApp.Application.Finance;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace MessApp.Infrastructure.Finance;

/// <summary>
/// Receipts in an S3-compatible bucket. Written against Cloudflare R2 (10 GB free,
/// no egress charge) but works unchanged against AWS S3 or MinIO.
///
/// Bytes are proxied through the API rather than handed out as presigned URLs, so
/// the existing [Authorize] on BazarsController still decides who may see a receipt
/// and the mobile app's GET /api/bazars/{id}/receipt keeps working untouched.
/// </summary>
public sealed class S3ReceiptStorage : IReceiptStorage
{
    private readonly IAmazonS3 _s3;
    private readonly ReceiptStorageOptions _options;
    private readonly ILogger<S3ReceiptStorage> _log;

    public S3ReceiptStorage(IAmazonS3 s3, IOptions<ReceiptStorageOptions> options, ILogger<S3ReceiptStorage> log)
    {
        _s3 = s3;
        _options = options.Value;
        _log = log;
    }

    public string Description => $"bucket '{_options.Bucket}'";
    public bool IsDurable => true;

    private string Key(string name) => _options.Prefix + Path.GetFileName(name);

    public async Task SaveAsync(string name, Stream content, string contentType, CancellationToken ct = default)
    {
        await _s3.PutObjectAsync(new PutObjectRequest
        {
            BucketName = _options.Bucket,
            Key = Key(name),
            InputStream = content,
            ContentType = contentType,
            // Cloudflare R2 does not implement AWS chunked payload signing
            // (STREAMING-AWS4-HMAC-SHA256-PAYLOAD). Left on, the SDK wraps the body
            // in aws-chunked framing and R2 stores that framing verbatim -- the
            // upload reports success and every downloaded receipt is corrupt. A
            // plain signed PUT is accepted by R2, AWS S3 and MinIO alike.
            UseChunkEncoding = false,
            // No ACL is set: R2 has no per-object ACLs, the bucket stays private,
            // and the API is the only way in.
            // DisablePayloadSigning is deliberately left off -- it would force every
            // request onto HTTPS, which R2 does not need and which makes the client
            // impossible to point at a local test endpoint.
        }, ct);
    }

    public async Task<Stream?> OpenAsync(string name, CancellationToken ct = default)
    {
        try
        {
            var response = await _s3.GetObjectAsync(_options.Bucket, Key(name), ct);
            return response.ResponseStream;
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            // The row says there is a receipt but the object is gone. Worth a log
            // line -- it usually means someone emptied the bucket.
            _log.LogWarning("Receipt {Key} is referenced by the database but missing from {Bucket}.",
                Key(name), _options.Bucket);
            return null;
        }
    }

    public async Task DeleteAsync(string name, CancellationToken ct = default)
    {
        // S3 delete is idempotent: a missing key is not an error.
        await _s3.DeleteObjectAsync(_options.Bucket, Key(name), ct);
    }
}
