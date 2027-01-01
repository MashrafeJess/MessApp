using MessApp.Domain.Entities;
using MessApp.Domain.Enums;
using MessApp.Infrastructure.Members;
using static MessApp.Tests.TestDb;

namespace MessApp.Tests;

/// <summary>
/// Deactivating a member has to end their access, not just exclude them from the
/// rent split. The login account is a separate row with its own IsActive flag,
/// and LoginAsync checks that one -- so these tests pin down that both move
/// together.
///
/// The other half of revocation (rejecting tokens already issued) lives in the
/// JwtBearer OnTokenValidated hook in Program.cs and is covered end-to-end
/// against a running API, not here.
/// </summary>
public class MemberDeactivationTests
{
    private static User Login(int id, int memberId, string phone, UserRole role = UserRole.Member) => new()
    {
        Id = id, MemberId = memberId, Phone = phone, PasswordHash = "x", Role = role, IsActive = true,
    };

    [Fact]
    public async Task Deactivating_a_member_also_disables_their_login()
    {
        using var db = Create();
        db.Members.Add(Member(1, "Ana"));
        db.Users.Add(Login(1, 1, "0170000001"));
        await db.SaveChangesAsync();

        var (success, notFound, error) = await new MemberService(db).SetActiveAsync(1, false);

        Assert.True(success);
        Assert.False(notFound);
        Assert.Null(error);
        Assert.False(db.Members.Single().IsActive);
        Assert.False(db.Users.Single().IsActive);     // the part that was missing
    }

    [Fact]
    public async Task Deactivating_records_a_leave_date()
    {
        using var db = Create();
        db.Members.Add(Member(1, "Ana"));
        await db.SaveChangesAsync();

        await new MemberService(db).SetActiveAsync(1, false);

        Assert.Equal(DateOnly.FromDateTime(DateTime.Today), db.Members.Single().LeaveDate);
    }

    [Fact]
    public async Task Reactivating_restores_the_login_and_clears_the_leave_date()
    {
        using var db = Create();
        db.Members.Add(Member(1, "Ana", leaveDate: "2026-06-30", isActive: false));
        db.Users.Add(new() { Id = 1, MemberId = 1, Phone = "0170000001", PasswordHash = "x", IsActive = false });
        await db.SaveChangesAsync();

        var (success, _, _) = await new MemberService(db).SetActiveAsync(1, true);

        Assert.True(success);
        Assert.True(db.Members.Single().IsActive);
        Assert.Null(db.Members.Single().LeaveDate);
        Assert.True(db.Users.Single().IsActive);
    }

    [Fact]
    public async Task Every_login_belonging_to_the_member_is_disabled()
    {
        using var db = Create();
        db.Members.Add(Member(1, "Ana"));
        db.Users.AddRange(Login(1, 1, "0170000001"), Login(2, 1, "0170000002"));
        await db.SaveChangesAsync();

        await new MemberService(db).SetActiveAsync(1, false);

        Assert.All(db.Users.ToList(), u => Assert.False(u.IsActive));
    }

    [Fact]
    public async Task A_member_without_a_login_can_still_be_deactivated()
    {
        using var db = Create();
        db.Members.Add(Member(1, "NoLogin"));
        await db.SaveChangesAsync();

        var (success, notFound, _) = await new MemberService(db).SetActiveAsync(1, false);

        Assert.True(success);
        Assert.False(notFound);
        Assert.False(db.Members.Single().IsActive);
    }

    [Fact]
    public async Task An_unknown_member_reports_not_found()
    {
        using var db = Create();
        var (success, notFound, _) = await new MemberService(db).SetActiveAsync(999, false);

        Assert.False(success);
        Assert.True(notFound);
    }

    // ---------- the lockout guard ----------

    [Fact]
    public async Task The_last_manager_who_can_sign_in_cannot_be_deactivated()
    {
        // Disabling the login is new behaviour, so deactivating yourself would
        // otherwise leave the mess with no one able to administer it.
        using var db = Create();
        db.Members.AddRange(Member(1, "Boss"), Member(2, "Ana", 2));
        db.Users.AddRange(
            Login(1, 1, "0170000001", UserRole.Manager),
            Login(2, 2, "0170000002"));
        await db.SaveChangesAsync();

        var (success, notFound, error) = await new MemberService(db).SetActiveAsync(1, false);

        Assert.False(success);
        Assert.False(notFound);
        Assert.Contains("only manager", error);
        Assert.True(db.Members.Single(m => m.Id == 1).IsActive);   // nothing was written
        Assert.True(db.Users.Single(u => u.Id == 1).IsActive);
    }

    [Fact]
    public async Task A_manager_can_be_deactivated_while_another_active_manager_remains()
    {
        using var db = Create();
        db.Members.AddRange(Member(1, "Boss"), Member(2, "CoBoss", 2));
        db.Users.AddRange(
            Login(1, 1, "0170000001", UserRole.Manager),
            Login(2, 2, "0170000002", UserRole.Manager));
        await db.SaveChangesAsync();

        var (success, _, _) = await new MemberService(db).SetActiveAsync(1, false);

        Assert.True(success);
        Assert.False(db.Users.Single(u => u.Id == 1).IsActive);
        Assert.True(db.Users.Single(u => u.Id == 2).IsActive);
    }

    [Fact]
    public async Task An_already_disabled_second_manager_does_not_count_as_a_spare()
    {
        using var db = Create();
        db.Members.AddRange(Member(1, "Boss"), Member(2, "RetiredBoss", 2));
        db.Users.AddRange(
            Login(1, 1, "0170000001", UserRole.Manager),
            new() { Id = 2, MemberId = 2, Phone = "0170000002", PasswordHash = "x", Role = UserRole.Manager, IsActive = false });
        await db.SaveChangesAsync();

        var (success, _, error) = await new MemberService(db).SetActiveAsync(1, false);

        Assert.False(success);
        Assert.Contains("only manager", error);
    }

    [Fact]
    public async Task Deactivating_an_ordinary_member_is_never_blocked_by_the_guard()
    {
        using var db = Create();
        db.Members.AddRange(Member(1, "Boss"), Member(2, "Ana", 2));
        db.Users.AddRange(
            Login(1, 1, "0170000001", UserRole.Manager),
            Login(2, 2, "0170000002"));
        await db.SaveChangesAsync();

        var (success, _, _) = await new MemberService(db).SetActiveAsync(2, false);

        Assert.True(success);
        Assert.False(db.Users.Single(u => u.Id == 2).IsActive);
    }
}
