using MessApp.Domain.Enums;
using MessApp.Infrastructure.Months;
using static MessApp.Tests.TestDb;

namespace MessApp.Tests;

/// <summary>
/// CalculationService decides what every member owes at month-end. It is the one
/// piece of this application where a wrong answer costs someone real money, so
/// the cases below pin down the arithmetic, the rounding, and who is counted.
/// </summary>
public class CalculationServiceTests
{
    // ---------- the basics ----------

    [Fact]
    public async Task Returns_null_when_the_month_does_not_exist()
    {
        using var db = Create();
        var summary = await new CalculationService(db).GetSummaryAsync(404);
        Assert.Null(summary);
    }

    [Fact]
    public async Task Meal_rate_is_total_bazar_divided_by_total_meals()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana"), Member(2, "Bo"));
        db.Bazars.Add(Bazar(1, 3000m));
        db.Meals.AddRange(Meal(1, 1, 30m), Meal(2, 2, 20m));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.NotNull(s);
        Assert.Equal(3000m, s!.TotalBazar);
        Assert.Equal(50m, s.TotalMeals);
        Assert.Equal(60m, s.MealRate);                         // 3000 / 50
        Assert.Equal(1800m, s.Members.Single(m => m.MemberId == 1).MealCost);
        Assert.Equal(1200m, s.Members.Single(m => m.MemberId == 2).MealCost);
    }

    [Fact]
    public async Task Half_meals_are_counted()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.Add(Member(1, "Ana"));
        db.Bazars.Add(Bazar(1, 150m));
        db.Meals.AddRange(Meal(1, 1, 0.5m), Meal(2, 1, 1.5m, date: "2026-12-02"));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(2m, s!.TotalMeals);
        Assert.Equal(75m, s.MealRate);
        Assert.Equal(150m, s.Members.Single().MealCost);
    }

    [Fact]
    public async Task No_meals_gives_a_zero_rate_rather_than_dividing_by_zero()
    {
        // A month that has been created but not yet used. Getting this wrong is a
        // crash on the very first screen of a new month.
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.Add(Member(1, "Ana"));
        db.Bazars.Add(Bazar(1, 500m));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(0m, s!.TotalMeals);
        Assert.Equal(0m, s.MealRate);
        Assert.Equal(0m, s.Members.Single().MealCost);
        Assert.Equal(500m, s.RestBalance);       // nothing consumed, all of it unspent
    }

    [Fact]
    public async Task A_month_with_no_bazar_and_no_meals_is_all_zeroes()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.Add(Member(1, "Ana"));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(0m, s!.TotalBazar);
        Assert.Equal(0m, s.MealRate);
        Assert.Equal(0m, s.RestBalance);
        Assert.Equal(0m, s.Members.Single().FinalBalance);
    }

    [Fact]
    public async Task A_member_with_no_meals_and_no_deposit_still_appears()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana"), Member(2, "Bo", sortOrder: 2));
        db.Bazars.Add(Bazar(1, 100m));
        db.Meals.Add(Meal(1, 1, 10m));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        var bo = s!.Members.Single(m => m.MemberId == 2);
        Assert.Equal(0m, bo.TotalMeals);
        Assert.Equal(0m, bo.MealCost);
        Assert.Equal(0m, bo.FinalBalance);
    }

    // ---------- balances ----------

    [Fact]
    public async Task Give_take_is_deposit_minus_meal_cost_and_final_balance_subtracts_shared_cost()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.Add(Member(1, "Ana"));
        db.Bazars.Add(Bazar(1, 1000m));
        db.Meals.Add(Meal(1, 1, 10m));                  // rate 100, meal cost 1000
        db.Deposits.Add(Deposit(1, 1, 1500m));
        db.ExtraCosts.Add(ExtraCost(1, 200m, SplitType.FixedPerMember));
        await db.SaveChangesAsync();

        var row = (await new CalculationService(db).GetSummaryAsync(1))!.Members.Single();

        Assert.Equal(1000m, row.MealCost);
        Assert.Equal(1500m, row.TotalDeposit);
        Assert.Equal(200m, row.SharedCost);
        Assert.Equal(500m, row.GiveTake);        // 1500 - 1000
        Assert.Equal(300m, row.FinalBalance);    // 500 - 200
    }

    [Fact]
    public async Task A_member_who_under_deposits_ends_up_negative()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.Add(Member(1, "Ana"));
        db.Bazars.Add(Bazar(1, 1000m));
        db.Meals.Add(Meal(1, 1, 10m));
        db.Deposits.Add(Deposit(1, 1, 400m));
        await db.SaveChangesAsync();

        var row = (await new CalculationService(db).GetSummaryAsync(1))!.Members.Single();
        Assert.Equal(-600m, row.FinalBalance);
    }

    [Fact]
    public async Task Multiple_deposits_by_one_member_are_summed()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.Add(Member(1, "Ana"));
        db.Deposits.AddRange(Deposit(1, 1, 500m), Deposit(2, 1, 250m), Deposit(3, 1, 125m));
        await db.SaveChangesAsync();

        var row = (await new CalculationService(db).GetSummaryAsync(1))!.Members.Single();
        Assert.Equal(875m, row.TotalDeposit);
    }

    [Fact]
    public async Task Rest_balance_is_bazar_left_over_after_meal_costs()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana"), Member(2, "Bo"));
        db.Bazars.AddRange(Bazar(1, 600m), Bazar(2, 400m));
        db.Meals.AddRange(Meal(1, 1, 30m), Meal(2, 2, 10m));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(1000m, s!.TotalBazar);
        Assert.Equal(25m, s.MealRate);                                 // 1000 / 40
        Assert.Equal(0m, s.RestBalance);                               // 750 + 250 consumed
        Assert.Equal(1000m, s.Members.Sum(m => m.MealCost));
    }

    // ---------- other months must not leak in ----------

    [Fact]
    public async Task Only_the_requested_months_data_is_counted()
    {
        using var db = Create();
        db.MessMonths.AddRange(Month(1, month: 12), Month(2, month: 11));
        db.Members.Add(Member(1, "Ana"));
        db.Bazars.AddRange(Bazar(1, 100m, monthId: 1), Bazar(2, 9999m, monthId: 2));
        db.Meals.AddRange(Meal(1, 1, 10m, monthId: 1), Meal(2, 1, 50m, monthId: 2));
        db.Deposits.AddRange(Deposit(1, 1, 50m, monthId: 1), Deposit(2, 1, 7777m, monthId: 2));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(100m, s!.TotalBazar);
        Assert.Equal(10m, s.TotalMeals);
        Assert.Equal(50m, s.Members.Single().TotalDeposit);
    }

    // ---------- extra costs: fixed per member ----------

    [Fact]
    public async Task Fixed_per_member_charges_every_active_member_the_full_amount()
    {
        // Amount is per head, not a total to divide.
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana"), Member(2, "Bo"), Member(3, "Cy"));
        db.ExtraCosts.Add(ExtraCost(1, 500m, SplitType.FixedPerMember, type: CostType.Khala));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.All(s!.Members, m => Assert.Equal(500m, m.SharedCost));
        Assert.Equal(1500m, s.Members.Sum(m => m.SharedCost));
    }

    [Fact]
    public async Task Several_extra_costs_accumulate_on_each_member()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana"), Member(2, "Bo"));
        db.ExtraCosts.AddRange(
            ExtraCost(1, 300m, SplitType.FixedPerMember, type: CostType.Wifi),
            ExtraCost(2, 1000m, SplitType.Equal, type: CostType.HouseRent));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.All(s!.Members, m => Assert.Equal(800m, m.SharedCost));   // 300 + 500
    }

    // ---------- extra costs: equal split and its rounding ----------

    [Fact]
    public async Task Equal_split_divides_the_total_between_active_members()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana"), Member(2, "Bo"), Member(3, "Cy"), Member(4, "Di"));
        db.ExtraCosts.Add(ExtraCost(1, 1200m, SplitType.Equal, type: CostType.HouseRent));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.All(s!.Members, m => Assert.Equal(300m, m.SharedCost));
    }

    [Theory]
    [InlineData(1000, 3)]
    [InlineData(100, 3)]
    [InlineData(0.05, 3)]
    [InlineData(1000, 7)]
    [InlineData(2500.55, 6)]
    public async Task Equal_split_never_loses_or_invents_money(decimal amount, int memberCount)
    {
        // The invariant that matters: whatever the rounding does to individual
        // shares, they must still add up to exactly what was spent.
        using var db = Create();
        db.MessMonths.Add(Month());
        for (var i = 1; i <= memberCount; i++) db.Members.Add(Member(i, $"M{i}", sortOrder: i));
        db.ExtraCosts.Add(ExtraCost(1, amount, SplitType.Equal));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(amount, s!.Members.Sum(m => m.SharedCost));
    }

    [Fact]
    public async Task Equal_split_puts_the_rounding_remainder_on_the_last_member()
    {
        // 1000 / 3 = 333.33 each, and the third member absorbs the leftover cent.
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana", 1), Member(2, "Bo", 2), Member(3, "Cy", 3));
        db.ExtraCosts.Add(ExtraCost(1, 1000m, SplitType.Equal));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(333.33m, s!.Members.Single(m => m.MemberId == 1).SharedCost);
        Assert.Equal(333.33m, s.Members.Single(m => m.MemberId == 2).SharedCost);
        Assert.Equal(333.34m, s.Members.Single(m => m.MemberId == 3).SharedCost);
    }

    [Fact]
    public async Task Equal_split_with_nobody_active_does_not_throw()
    {
        // Every member left before this month started.
        using var db = Create();
        db.MessMonths.Add(Month(year: 2026, month: 12));
        db.Members.Add(Member(1, "Ana", joinDate: "2026-01-01", leaveDate: "2026-06-30"));
        db.ExtraCosts.Add(ExtraCost(1, 900m, SplitType.Equal));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(0m, s!.Members.Single().SharedCost);
    }

    // ---------- who counts as active ----------

    [Fact]
    public async Task Members_who_left_before_the_month_pay_no_shared_cost()
    {
        using var db = Create();
        db.MessMonths.Add(Month(year: 2026, month: 12));
        db.Members.AddRange(
            Member(1, "Stayed", 1),
            Member(2, "Left", 2, leaveDate: "2026-11-30"));
        db.ExtraCosts.Add(ExtraCost(1, 1000m, SplitType.Equal));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(1000m, s!.Members.Single(m => m.MemberId == 1).SharedCost);
        Assert.Equal(0m, s.Members.Single(m => m.MemberId == 2).SharedCost);
    }

    [Fact]
    public async Task A_member_who_leaves_mid_month_still_pays_the_full_share()
    {
        // Leaving on the 15th still counts as present for the month: the split is
        // per member, not pro-rated by days.
        using var db = Create();
        db.MessMonths.Add(Month(year: 2026, month: 12));
        db.Members.AddRange(
            Member(1, "Stayed", 1),
            Member(2, "LeftMidMonth", 2, leaveDate: "2026-12-15"));
        db.ExtraCosts.Add(ExtraCost(1, 1000m, SplitType.Equal));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(500m, s!.Members.Single(m => m.MemberId == 1).SharedCost);
        Assert.Equal(500m, s.Members.Single(m => m.MemberId == 2).SharedCost);
    }

    [Fact]
    public async Task Members_who_join_after_the_month_ends_pay_no_shared_cost()
    {
        using var db = Create();
        db.MessMonths.Add(Month(year: 2026, month: 12));
        db.Members.AddRange(
            Member(1, "Here", 1, joinDate: "2026-01-01"),
            Member(2, "NotYet", 2, joinDate: "2027-02-01"));
        db.ExtraCosts.Add(ExtraCost(1, 1000m, SplitType.Equal));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(1000m, s!.Members.Single(m => m.MemberId == 1).SharedCost);
        Assert.Equal(0m, s.Members.Single(m => m.MemberId == 2).SharedCost);
    }

    [Fact]
    public async Task IsActive_false_does_NOT_exclude_a_member_from_the_split()
    {
        // Documents current behaviour, which contradicts the comment on
        // Member.IsActive ("inactive = excluded from Equal split"). Only JoinDate
        // and LeaveDate are consulted. See the note in the PR/summary.
        using var db = Create();
        db.MessMonths.Add(Month(year: 2026, month: 12));
        db.Members.AddRange(
            Member(1, "Active", 1),
            Member(2, "Deactivated", 2, isActive: false));
        db.ExtraCosts.Add(ExtraCost(1, 1000m, SplitType.Equal));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(500m, s!.Members.Single(m => m.MemberId == 2).SharedCost);
    }

    // ---------- ordering ----------

    [Fact]
    public async Task Members_come_back_in_sheet_order_then_by_name()
    {
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(
            Member(1, "Zara", sortOrder: 2),
            Member(2, "Abir", sortOrder: 1),
            Member(3, "Bilal", sortOrder: 2));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(new[] { "Abir", "Bilal", "Zara" }, s!.Members.Select(m => m.MemberName));
    }

    // ---------- closed months ----------

    [Fact]
    public async Task A_closed_month_is_read_from_the_saved_snapshot_not_recomputed()
    {
        // The whole point of closing: the numbers stop moving. Live rows here are
        // deliberately inconsistent with the snapshot, and the snapshot must win.
        using var db = Create();
        db.MessMonths.Add(Month(closed: true));
        db.Members.Add(Member(1, "Ana"));
        db.Bazars.Add(Bazar(1, 1000m));
        db.Meals.Add(Meal(1, 1, 999m));            // would give a very different rate
        db.Deposits.Add(Deposit(1, 1, 12345m));
        db.MemberMonthSummaries.Add(new()
        {
            Id = 1, MessMonthId = 1, MemberId = 1,
            TotalMeals = 20m, MealRate = 50m, MealCost = 1000m,
            TotalDeposit = 1200m, SharedCost = 100m, GiveTake = 200m, FinalBalance = 100m,
        });
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.True(s!.IsClosed);
        Assert.Equal(20m, s.TotalMeals);
        Assert.Equal(50m, s.MealRate);
        var row = s.Members.Single();
        Assert.Equal(1000m, row.MealCost);
        Assert.Equal(1200m, row.TotalDeposit);
        Assert.Equal(100m, row.SharedCost);
        Assert.Equal(100m, row.FinalBalance);
    }

    [Fact]
    public async Task A_closed_month_rest_balance_is_bazar_minus_the_saved_meal_costs()
    {
        using var db = Create();
        db.MessMonths.Add(Month(closed: true));
        db.Members.AddRange(Member(1, "Ana", 1), Member(2, "Bo", 2));
        db.Bazars.Add(Bazar(1, 1000m));
        db.MemberMonthSummaries.AddRange(
            new() { Id = 1, MessMonthId = 1, MemberId = 1, TotalMeals = 10m, MealRate = 40m, MealCost = 400m },
            new() { Id = 2, MessMonthId = 1, MemberId = 2, TotalMeals = 10m, MealRate = 40m, MealCost = 400m });
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(1000m, s!.TotalBazar);
        Assert.Equal(200m, s.RestBalance);      // 1000 - (400 + 400)
        Assert.Equal(20m, s.TotalMeals);
    }

    [Fact]
    public async Task A_closed_month_with_no_snapshot_rows_reports_zeroes_rather_than_throwing()
    {
        using var db = Create();
        db.MessMonths.Add(Month(closed: true));
        db.Bazars.Add(Bazar(1, 750m));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.True(s!.IsClosed);
        Assert.Empty(s.Members);
        Assert.Equal(0m, s.MealRate);
        Assert.Equal(750m, s.RestBalance);
    }

    // ---------- rounding of the rate itself ----------

    [Fact]
    public async Task Meal_rate_is_rounded_to_four_decimal_places_away_from_zero()
    {
        // 1000 / 7 = 142.857142... -> 142.8571
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.Add(Member(1, "Ana"));
        db.Bazars.Add(Bazar(1, 1000m));
        db.Meals.Add(Meal(1, 1, 7m));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.Equal(142.8571m, s!.MealRate);
        Assert.Equal(1000.00m, s.Members.Single().MealCost);   // 7 * 142.8571 = 999.9997 -> 1000.00
    }

    [Fact]
    public async Task Rate_rounding_leaves_a_small_residue_in_rest_balance()
    {
        // Rate is rounded to 4dp and each member's cost to 2dp, so the sum of the
        // parts need not equal the whole. RestBalance is where that shows up, and
        // it should stay tiny rather than drift.
        using var db = Create();
        db.MessMonths.Add(Month());
        db.Members.AddRange(Member(1, "Ana", 1), Member(2, "Bo", 2), Member(3, "Cy", 3));
        db.Bazars.Add(Bazar(1, 1000m));
        db.Meals.AddRange(Meal(1, 1, 7m), Meal(2, 2, 7m), Meal(3, 3, 7m));
        await db.SaveChangesAsync();

        var s = await new CalculationService(db).GetSummaryAsync(1);

        Assert.True(Math.Abs(s!.RestBalance) < 0.05m,
            $"rounding residue should be negligible but was {s.RestBalance}");
    }
}
