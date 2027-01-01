namespace MessApp.Application.Members;

public interface IMemberService
{
    Task<List<MemberDto>> GetAllAsync(bool activeOnly);
    Task<MemberDto?> GetByIdAsync(int id);
    Task<(MemberDto? Member, string? Error)> CreateAsync(CreateMemberRequest request);
    Task<(MemberDto? Member, string? Error)> UpdateAsync(int id, UpdateMemberRequest request);
    /// <summary>
    /// Activates or deactivates a member AND their login account. Returns
    /// NotFound=true when no such member exists.
    /// </summary>
    Task<(bool Success, bool NotFound, string? Error)> SetActiveAsync(int id, bool isActive);
}