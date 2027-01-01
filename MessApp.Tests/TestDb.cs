using MessApp.Domain.Entities;
using MessApp.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MessApp.Tests;

/// <summary>
/// Builds a throwaway AppDbContext per test.
///
/// The in-memory provider is deliberate. These tests are about money arithmetic,
/// and the alternative -- SQLite -- stores decimal as TEXT, so SUM() over it
/// would not give the exact values the assertions depend on. The trade-off is
/// that nothing here proves the LINQ translates to real SQL; that is what
/// running against Postgres covers.
/// </summary>
internal static class TestDb
{
    public static AppDbContext Create()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"messapp-{Guid.NewGuid():N}")
            .Options;
        return new AppDbContext(options);
    }

    public static Member Member(int id, string name, int sortOrder = 0,
        string joinDate = "2026-01-01", string? leaveDate = null, bool isActive = true) => new()
    {
        Id = id,
        Name = name,
        SortOrder = sortOrder,
        JoinDate = DateOnly.Parse(joinDate),
        LeaveDate = leaveDate is null ? null : DateOnly.Parse(leaveDate),
        IsActive = isActive,
    };

    public static MessMonth Month(int id = 1, int year = 2026, int month = 12, bool closed = false) => new()
    {
        Id = id, Year = year, Month = month, IsClosed = closed,
    };

    public static Meal Meal(int id, int memberId, decimal count, int monthId = 1, string date = "2026-12-01") => new()
    {
        Id = id, MessMonthId = monthId, MemberId = memberId, Count = count, Date = DateOnly.Parse(date),
    };

    public static Bazar Bazar(int id, decimal amount, int boughtBy = 1, int monthId = 1, string date = "2026-12-01") => new()
    {
        Id = id, MessMonthId = monthId, Amount = amount, BoughtByMemberId = boughtBy, Date = DateOnly.Parse(date),
    };

    public static Deposit Deposit(int id, int memberId, decimal amount, int monthId = 1, string date = "2026-12-01") => new()
    {
        Id = id, MessMonthId = monthId, MemberId = memberId, Amount = amount, Date = DateOnly.Parse(date),
    };

    public static ExtraCost ExtraCost(int id, decimal amount, MessApp.Domain.Enums.SplitType split,
        int monthId = 1, MessApp.Domain.Enums.CostType type = MessApp.Domain.Enums.CostType.Other) => new()
    {
        Id = id, MessMonthId = monthId, Amount = amount, SplitType = split, Type = type,
    };
}
