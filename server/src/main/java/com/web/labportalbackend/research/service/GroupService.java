package com.web.labportalbackend.research.service;

import com.web.labportalbackend.research.dto.request.AddMemberRequest;
import com.web.labportalbackend.research.dto.request.CreateGroupRequest;
import com.web.labportalbackend.research.dto.response.GroupMemberResponse;
import com.web.labportalbackend.research.dto.response.GroupResponse;

import java.util.List;

public interface GroupService {
    /** Creates a group inside an approved project; only the project lead or secretary may do it. */
    GroupResponse createGroup(CreateGroupRequest request);

    GroupMemberResponse addMember(Long groupId, AddMemberRequest request);

    GroupResponse updateResearchGroup(Long groupId, CreateGroupRequest request);

    /** The new leader must belong to the project; the previous leader stays as a regular member. */
    GroupResponse replaceLeader(Long groupId, Long newLeaderUserId);

    /**
     * Removes a member and hands everything they were handling (their group role and unfinished tasks) to the
     * successor, in the same transaction.
     */
    GroupResponse removeMember(Long groupId, Long userId, Long successorUserId);

    List<GroupResponse> getByLab(Long labId);

    List<GroupResponse> getByTopic(Long topicId);

    List<GroupResponse> getByProject(Long projectId);

    List<GroupResponse> getMyGroupsByLab(Long labId);

    GroupResponse getDetail(Long groupId);

    List<GroupMemberResponse> getMembers(Long groupId);
}
