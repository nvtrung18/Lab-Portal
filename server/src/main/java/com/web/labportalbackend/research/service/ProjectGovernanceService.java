package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.research.dto.response.ProjectMemberResponse;
import com.web.labportalbackend.research.dto.response.ProjectResponse;

import java.util.List;

/**
 * Admin-side operations on who runs a project: lead, secretary and direct member assignment. Admins never act
 * inside a project (groups, applications, reports); they only decide who is in charge of it.
 */
public interface ProjectGovernanceService {

    /** Gives the project to a new lead; the previous lead stays as a regular member. */
    ProjectResponse replaceLead(Long projectId, Long newLeadUserId);

    /** Chooses, replaces or clears (null) the secretary; the secretary must be a member of the project. */
    ProjectResponse setSecretary(Long projectId, Long secretaryUserId);

    /** Puts a user into an approved project without an application; the user becomes a Member. */
    ProjectMemberResponse assignMember(Long projectId, Long userId);

    List<ProjectMemberResponse> listMembers(Long projectId);

    UserResponse grantProjectLead(Long userId);

    /**
     * Moves the PROJECT_LEAD role and every project led by {@code userId} to the successor. The successor may be
     * omitted when the user leads no approved or submitted project: their unapproved drafts are deleted instead.
     */
    UserResponse revokeProjectLead(Long userId, Long successorUserId);

    /**
     * Root removes PROJECT_LEAD without naming a successor: approved and submitted projects stay without a lead (the
     * previous lead remains a member) until an admin assigns one; unapproved drafts are deleted.
     */
    UserResponse vacateProjectLead(Long userId);

    /** Called when Senior Manager changes: the projects the old holder created move to the new one. */
    void transferApproverProjects(User oldApprover, User newApprover);

    /** Called when Senior Manager is removed without a successor: the projects the old holder created lose their lead. */
    void releaseApproverProjects(User oldApprover);
}
