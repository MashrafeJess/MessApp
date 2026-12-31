using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace MessApp.Infrastructure.Data;

/// <summary>
/// Lets "dotnet ef" build the model without starting the API, so migrations can be
/// created and scripted offline. The connection string is only used when a command
/// actually touches a database (update/drop); add/script never connect.
/// </summary>
public sealed class AppDbContextDesignTimeFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var connectionString =
            Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
            ?? Environment.GetEnvironmentVariable("DATABASE_URL")
            ?? "Host=localhost;Database=messapp;Username=postgres;Password=postgres";

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.MigrationsAssembly("MessApp.Infrastructure"))
            .Options;

        return new AppDbContext(options);
    }
}
