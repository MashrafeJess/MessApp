using System.Text;
using Serilog.Formatting.Compact;
using Serilog.Events;
using Serilog;
using System.Security.Claims;
using Amazon.S3;
using FluentValidation;
using MessApp.Application.Auth;
using MessApp.Application.Members;      // NEW
using MessApp.Application.Months;       // NEW
using MessApp.Application.Meals;
using MessApp.Application.Finance;
using MessApp.Application.Notifications;
using MessApp.Domain.Entities;
using MessApp.Domain.Enums;
using MessApp.Infrastructure.Auth;
using MessApp.Infrastructure.Data;
using MessApp.Infrastructure.Members;   // NEW
using MessApp.Infrastructure.Months;    // NEW
using MessApp.Infrastructure.Meals;
using MessApp.Infrastructure.Finance;
using MessApp.Infrastructure.Notifications;
using MessApp.API;
using MessApp.API.Middleware;
using MessApp.API.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// Structured logging.
//
// Production writes newline-delimited JSON to stdout, which is what Fly.io
// collects -- so every log line is queryable by field (StatusCode, UserId,
// Elapsed) instead of being scraped out of prose. Development keeps a readable
// console, because nobody wants to read JSON while running `dotnet run`.
//
// Nothing here logs request or response bodies, and EF Core's sensitive-data
// logging stays off, so passwords and tokens never reach the log.
builder.Host.UseSerilog((context, services, configuration) =>
{
    configuration
        .ReadFrom.Configuration(context.Configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext()
        .Enrich.WithProperty("Application", "MessApp.API")
        // EF Core logs every SQL statement at Information. Useful when chasing a
        // query, far too loud the rest of the time.
        .MinimumLevel.Override("Microsoft.EntityFrameworkCore.Database.Command", LogEventLevel.Warning)
        .MinimumLevel.Override("Microsoft.AspNetCore", LogEventLevel.Warning)
        .MinimumLevel.Override("Microsoft.Hosting.Lifetime", LogEventLevel.Information);

    if (context.HostingEnvironment.IsDevelopment())
    {
        configuration.WriteTo.Console(
            outputTemplate: "[{Timestamp:HH:mm:ss} {Level:u3}] {Message:lj}{NewLine}{Exception}");
    }
    else
    {
        configuration.WriteTo.Console(new CompactJsonFormatter());
    }
});

// Database (SQL Server). The connection string can be overridden with
// ConnectionStrings__DefaultConnection in the environment.
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException(
        "Connection string 'DefaultConnection' was not found. Configure ConnectionStrings:DefaultConnection.");
}

builder.Services.AddDbContext<AppDbContext>(opt =>
    opt.UseNpgsql(NormalisePostgresConnectionString(connectionString),
        npgsql => npgsql.MigrationsAssembly("MessApp.Infrastructure")));

// Neon, Fly and most hosts hand out a postgres:// URL, which Npgsql cannot parse.
// Accept either that or a normal key/value connection string.
static string NormalisePostgresConnectionString(string value)
{
    if (!value.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
        && !value.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
    {
        return value;
    }

    var uri = new Uri(value);
    var credentials = uri.UserInfo.Split(':', 2);
    var query = System.Web.HttpUtility.ParseQueryString(uri.Query);

    var builder = new Npgsql.NpgsqlConnectionStringBuilder
    {
        Host = uri.Host,
        Port = uri.IsDefaultPort ? 5432 : uri.Port,
        Database = uri.AbsolutePath.TrimStart('/'),
        Username = Uri.UnescapeDataString(credentials[0]),
        Password = credentials.Length > 1 ? Uri.UnescapeDataString(credentials[1]) : string.Empty,
    };

    // Managed Postgres is TLS-only; honour an explicit sslmode when one is given.
    builder.SslMode = (query["sslmode"] ?? "require").ToLowerInvariant() switch
    {
        "disable" => Npgsql.SslMode.Disable,
        "allow" => Npgsql.SslMode.Allow,
        "prefer" => Npgsql.SslMode.Prefer,
        "verify-ca" => Npgsql.SslMode.VerifyCA,
        "verify-full" => Npgsql.SslMode.VerifyFull,
        _ => Npgsql.SslMode.Require,
    };

    return builder.ConnectionString;
}

// JWT settings
var jwt = builder.Configuration.GetSection("Jwt").Get<JwtSettings>()
    ?? throw new InvalidOperationException("JWT settings were not configured.");
if (string.IsNullOrWhiteSpace(jwt.Key) || Encoding.UTF8.GetByteCount(jwt.Key) < 32)
{
    throw new InvalidOperationException(
        "Jwt:Key is missing or shorter than 32 bytes. Anyone holding this key can mint "
        + "Manager tokens for any member, so it is never committed -- set it per "
        + "environment. Locally: appsettings.Development.json (gitignored). In "
        + "production: the Jwt__Key environment variable, e.g. "
        + "fly secrets set Jwt__Key=\"$(openssl rand -base64 64)\".");
}

// Keys that have been committed to this repository at some point. Git history is
// public forever, so these are burned: refuse them in EVERY environment, not just
// production. Otherwise a developer who copies one out of an old commit signs real
// tokens with a secret that anyone can read.
string[] burnedKeys =
[
    "ChangeThisToAVeryLongRandomSecretKey_AtLeast32Chars!",
];
if (burnedKeys.Contains(jwt.Key))
{
    throw new InvalidOperationException(
        "Jwt:Key is a key that leaked through source control and must never be used "
        + "again. Generate a fresh one with: openssl rand -base64 64");
}

builder.Services.Configure<JwtSettings>(builder.Configuration.GetSection("Jwt"));

// Services
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IMemberService, MemberService>();   // NEW
builder.Services.AddScoped<IMonthService, MonthService>();     // NEW
builder.Services.AddScoped<ICalculationService, CalculationService>();
builder.Services.AddScoped<IMealService, MealService>();
builder.Services.AddScoped<IFinanceService, FinanceService>();
builder.Services.AddScoped<IReportExportService, ReportExportService>();
builder.Services.AddScoped<IMealRequestService, MealRequestService>();
builder.Services.AddScoped<IBazarReceiptService, BazarReceiptService>();

// Receipt images. The container filesystem is wiped on every deploy, so local disk
// is a development-only answer: in production the bytes go to an S3-compatible
// bucket (Cloudflare R2) while the Bazar row keeps only the object name.
var receiptOptions = builder.Configuration.GetSection("ReceiptStorage").Get<ReceiptStorageOptions>()
    ?? new ReceiptStorageOptions();
builder.Services.Configure<ReceiptStorageOptions>(builder.Configuration.GetSection("ReceiptStorage"));

if (receiptOptions.UsesObjectStorage)
{
    if (string.IsNullOrWhiteSpace(receiptOptions.AccessKeyId) || string.IsNullOrWhiteSpace(receiptOptions.SecretAccessKey))
    {
        throw new InvalidOperationException(
            "ReceiptStorage:Bucket is set but the credentials are not. Supply "
            + "ReceiptStorage__AccessKeyId and ReceiptStorage__SecretAccessKey.");
    }

    builder.Services.AddSingleton<IAmazonS3>(_ =>
    {
        var config = new AmazonS3Config
        {
            // R2 presents one endpoint for all buckets and ignores the region, but
            // the SDK still insists on having one.
            AuthenticationRegion = receiptOptions.Region,
            ServiceURL = string.IsNullOrWhiteSpace(receiptOptions.ServiceUrl) ? null : receiptOptions.ServiceUrl,
            // R2 has no DNS for <bucket>.<endpoint>, so keep the bucket in the path.
            ForcePathStyle = true,
        };
        return new AmazonS3Client(receiptOptions.AccessKeyId, receiptOptions.SecretAccessKey, config);
    });
    builder.Services.AddScoped<IReceiptStorage, S3ReceiptStorage>();
}
else
{
    // Refuse to deploy with disappearing receipts. Uploads would appear to work and
    // the images would be gone at the next release, with the database still
    // claiming they exist.
    if (!builder.Environment.IsDevelopment())
    {
        throw new InvalidOperationException(
            "ReceiptStorage:Bucket is not configured. Receipts would be written to the "
            + "container filesystem and lost on the next deploy. Set ReceiptStorage__Bucket, "
            + "ReceiptStorage__ServiceUrl, ReceiptStorage__AccessKeyId and "
            + "ReceiptStorage__SecretAccessKey (see DEPLOYMENT.md).");
    }
    builder.Services.AddScoped<IReceiptStorage, LocalDiskReceiptStorage>();
}
builder.Services.AddScoped<IPushNotificationService, PushNotificationService>();
builder.Services.AddValidatorsFromAssemblyContaining<MessApp.Application.Validation.CreateMealRequestValidator>();

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
builder.Services.AddCors(options => options.AddPolicy("ClientApp", policy =>
{
    if (allowedOrigins.Length > 0) policy.WithOrigins(allowedOrigins);
    policy.AllowAnyHeader().AllowAnyMethod();
}));

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opt =>
    {
        opt.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwt.Issuer,
            ValidAudience = jwt.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key))
        };

        opt.Events = new JwtBearerEvents
        {
            // A JWT is a snapshot of who signed in and when; it cannot know the
            // account was disabled since. Tokens last 24 hours here, so without
            // this check a member removed from the mess keeps full access for the
            // rest of the day. One primary-key lookup per authenticated request
            // buys immediate revocation, which at this scale is the right trade.
            OnTokenValidated = async context =>
            {
                var subject = context.Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (!int.TryParse(subject, out var userId))
                {
                    context.Fail("Token carries no usable subject.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var account = await db.Users.AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => new { u.IsActive, MemberActive = u.Member == null || u.Member.IsActive })
                    .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

                // Deleted, disabled login, or disabled member -- all mean "no".
                if (account is null || !account.IsActive || !account.MemberActive)
                    context.Fail("This account is no longer active.");
            }
        };
    });
builder.Services.AddAuthorization();

// Throttle sign-in attempts. Passwords are bcrypt-hashed at cost 11 (~100ms each),
// so this plus the hashing cost makes an online brute force impractical.
//
// Partitioned by client IP, which is only meaningful because UseForwardedHeaders
// runs before the limiter and replaces the proxy's address with the real caller's.
// A whole mess typically shares one NAT address, so the window is sized for several
// people fumbling a password rather than for a single user.
builder.Services.AddRateLimiter(options =>
{
    // A fixed window rather than a sliding one, specifically so Retry-After can be
    // honest: a sliding window returns permits only when the segment they were spent
    // in rolls out, which is up to a full window later than the next segment boundary
    // it reports. Telling a locked-out user the wrong number is worse than the small
    // burst a fixed window allows at the boundary.
    options.AddPolicy(RateLimitPolicies.Login, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(5),
                QueueLimit = 0,          // reject immediately; never make a caller wait
            }));

    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        // Tell well-behaved clients when to come back.
        var retryAfter = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var value)
            ? (int)Math.Ceiling(value.TotalSeconds)
            : 60;
        context.HttpContext.Response.Headers.RetryAfter = retryAfter.ToString();

        context.HttpContext.RequestServices
            .GetRequiredService<ILoggerFactory>()
            .CreateLogger("RateLimiter")
            .LogWarning("Sign-in throttled for {ClientIp}", context.HttpContext.Connection.RemoteIpAddress);

        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { message = $"Too many sign-in attempts. Try again in {retryAfter} seconds." },
            cancellationToken);
    };
});

builder.Services.AddControllers(options => options.Filters.Add<FluentValidationActionFilter>());
builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer((document, _, _) =>
    {
        var components = document.Components ??= new OpenApiComponents();
        components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
        components.SecuritySchemes["Bearer"] = new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.Http,
            Scheme = "bearer",
            BearerFormat = "JWT",
            Description = "Paste a Manager JWT returned by POST /api/auth/login."
        };
        return Task.CompletedTask;
    });
    options.AddOperationTransformer<BearerSecurityOperationTransformer>();
});

// Cloudflare and Fly both terminate TLS and forward plain HTTP into the container,
// so without this the app thinks every request is insecure and logs the proxy's IP.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // The proxy addresses are not fixed, and only the platform can reach the container.
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

var app = builder.Build();

app.UseForwardedHeaders();

// Apply pending migrations before accessing tables, then seed the first Manager.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();

    if (!db.Users.Any())
    {
        var seedPassword = builder.Configuration["SeedManager:Password"];
        if (string.IsNullOrWhiteSpace(seedPassword))
        {
            throw new InvalidOperationException(
                "No manager account exists. Configure SeedManager:Password to create the initial manager account.");
        }
        else
        {
            if (seedPassword.Length < 8 || !seedPassword.Any(char.IsUpper) || !seedPassword.Any(char.IsLower)
                || !seedPassword.Any(char.IsDigit) || Encoding.UTF8.GetByteCount(seedPassword) > 72)
                throw new InvalidOperationException("SeedManager:Password must be 8-72 UTF-8 bytes and include uppercase, lowercase, and numeric characters.");

            var seedPhone = builder.Configuration["SeedManager:Phone"] ?? "01700000000";
            var manager = new Member
            {
                Name = builder.Configuration["SeedManager:Name"] ?? "Manager",
                Phone = seedPhone,
                JoinDate = DateOnly.FromDateTime(DateTime.Today),
                IsActive = true
            };
            db.Users.Add(new User
            {
                Phone = seedPhone,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(seedPassword),
                Role = UserRole.Manager,
                Member = manager
            });
            db.SaveChanges();
        }
    }
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    const string swaggerUi = """
        <!doctype html>
        <html>
        <head>
          <meta charset="utf-8" />
          <title>MessApp API - Swagger UI</title>
          <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
        </head>
        <body>
          <div id="swagger-ui"></div>
          <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
          <script>
            SwaggerUIBundle({ url: '/openapi/v1.json', dom_id: '#swagger-ui' });
          </script>
        </body>
        </html>
        """;
    app.MapGet("/swagger", () => Results.Redirect("/swagger/index.html"));
    app.MapGet("/swagger/index.html", () => Results.Content(swaggerUi, "text/html"));
}

// One summary line per request, with the fields you actually search on.
// Placed before the exception middleware so it still records requests that blow
// up, and after forwarded headers so the client IP is the real one.
app.UseSerilogRequestLogging(options =>
{
    options.MessageTemplate =
        "{RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0.0} ms";

    // Fly.io health-checks every few seconds. At Information that is the only
    // thing you would ever see, so successful probes drop to Verbose.
    options.GetLevel = (httpContext, elapsed, exception) =>
    {
        if (exception is not null || httpContext.Response.StatusCode >= 500) return LogEventLevel.Error;
        if (httpContext.Response.StatusCode >= 400) return LogEventLevel.Warning;
        if (httpContext.Request.Path.StartsWithSegments("/health")) return LogEventLevel.Verbose;
        return LogEventLevel.Information;
    };

    options.EnrichDiagnosticContext = (diagnostics, httpContext) =>
    {
        // TraceId is the same value the 500 response hands the user, so a support
        // report of "traceId X" greps straight to the request that failed.
        diagnostics.Set("TraceId", httpContext.TraceIdentifier);
        diagnostics.Set("ClientIp", httpContext.Connection.RemoteIpAddress?.ToString());

        // Who did it. Deliberately ids and role only -- never the token, and
        // never the phone number, which is the login name.
        if (httpContext.User.Identity?.IsAuthenticated == true)
        {
            diagnostics.Set("UserId", httpContext.User.FindFirst(ClaimTypes.NameIdentifier)?.Value);
            diagnostics.Set("MemberId", httpContext.User.FindFirst("memberId")?.Value);
            diagnostics.Set("Role", httpContext.User.FindFirst(ClaimTypes.Role)?.Value);
        }
    };
});

app.UseMiddleware<GlobalExceptionMiddleware>();

// In production Fly serves HTTPS and forwards HTTP inward (force_https in fly.toml),
// so redirecting inside the container would bounce the request forever.
if (app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}
app.UseCors("ClientApp");
app.UseRateLimiter();      // after CORS, so preflight requests are never throttled
app.UseAuthentication();   // must come before UseAuthorization
app.UseAuthorization();
app.MapControllers();

// Fly polls this to decide whether an instance is ready to take traffic.
app.MapGet("/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();

app.Run();

sealed class BearerSecurityOperationTransformer : IOpenApiOperationTransformer
{
    public Task TransformAsync(
        OpenApiOperation operation,
        OpenApiOperationTransformerContext context,
        CancellationToken cancellationToken)
    {
        var requiresAuthorization = context.Description.ActionDescriptor.EndpointMetadata?
            .OfType<IAuthorizeData>()
            .Any() == true;

        if (requiresAuthorization)
        {
            operation.Security ??= new List<OpenApiSecurityRequirement>();
            operation.Security.Add(new OpenApiSecurityRequirement
            {
                [new OpenApiSecuritySchemeReference("Bearer", context.Document, null)] = new List<string>()
            });
        }

        return Task.CompletedTask;
    }
}
