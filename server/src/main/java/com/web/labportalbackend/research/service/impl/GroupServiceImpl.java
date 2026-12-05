package com.web.labportalbackend.research.service.impl;

import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.common.exception.DuplicateMemberException;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.lab.service.LabContextService;
import com.web.labportalbackend.research.dto.request.AddMemberRequest;
import com.web.labportalbackend.research.dto.request.CreateGroupRequest;
import com.web.labportalbackend.research.dto.response.GroupMemberResponse;
import com.web.labportalbackend.research.dto.response.GroupResponse;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.entity.GroupMemberEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.ResearchTopicEntity;
import com.web.labportalbackend.research.enums.GroupRole;
import com.web.labportalbackend.research.enums.GroupStatus;
import com.web.labportalbackend.research.mapper.GroupMapper;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.repository.ResearchTopicRepository;
import com.web.labportalbackend.research.repository.TaskRepository;
import com.web.labportalbackend.research.security.ProjectAccessService;
import com.web.labportalbackend.research.service.GroupService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Research groups live inside one project. The project lead and the secretary manage them; a group member must
 * be a member of the project.
 */
@Service
@RequiredArgsConstructor
public class GroupServiceImpl implements GroupService {

    private final GroupRepository groupRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final ProjectRepository projectRepository;
    private final ResearchTopicRepository topicRepository;
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final AuditLogService auditLogService;
    private final LabContextService labContextService;
    private final ProjectAccessService projectAccessService;
    private final SystemAccessService systemAccessService;

    @Override
    @Transactional
    public GroupResponse createGroup(CreateGroupRequest request) {
        User currentUser = getCurrentUser();
        if (request.getProjectId() == null) {
            throw new IllegalArgumentException("Project ID is required: a group belongs to a project");
        }
        ProjectEntity project = loadProject(request.getProjectId());
        projectAccessService.assertCanManage(currentUser, project);
        assertProjectApproved(project);
        validateProjectGroupMembers(request, project);

        User leader = loadUser(request.getLeaderStudentId());
        GroupEntity group = GroupEntity.builder()
                .lab(project.getLab())
                .topic(project.getTopic())
                .project(project)
                .name(request.getName())
                .description(request.getDescription())
                .objective(request.getObjective())
                .plan(request.getPlan())
                .status(request.getStatus() != null ? request.getStatus() : GroupStatus.ACTIVE)
                .leader(leader)
                .build();
        GroupEntity savedGroup = groupRepository.save(group);

        for (Long memberId : new LinkedHashSet<>(request.getMemberIds())) {
            GroupMemberEntity groupMember = GroupMemberEntity.builder()
                    .group(savedGroup)
                    .user(loadUser(memberId))
                    .role(memberId.equals(request.getLeaderStudentId()) ? GroupRole.LEADER : GroupRole.MEMBER)
                    .joinedAt(Instant.now())
                    .build();
            savedGroup.getMembers().add(groupMemberRepository.save(groupMember));
        }

        audit(currentUser, AuditAction.CREATE_RESEARCH_GROUP, savedGroup,
                displayName(currentUser) + " đã tạo nhóm nghiên cứu " + savedGroup.getName() + ".");
        return GroupMapper.toResponse(savedGroup);
    }

    @Override
    @Transactional
    public GroupMemberResponse addMember(Long groupId, AddMemberRequest request) {
        User currentUser = getCurrentUser();
        GroupEntity group = loadGroup(groupId);
        ProjectEntity project = requireProject(group);
        projectAccessService.assertCanManage(currentUser, project);

        if (groupMemberRepository.existsByGroupIdAndUserId(groupId, request.getUserId())) {
            throw new DuplicateMemberException(groupId, request.getUserId());
        }

        User user = loadUser(request.getUserId());
        assertProjectMember(user, project);

        GroupMemberEntity member = GroupMemberEntity.builder()
                .group(group)
                .user(user)
                .role(GroupRole.MEMBER)
                .joinedAt(Instant.now())
                .build();
        return GroupMapper.toMemberResponse(groupMemberRepository.save(member));
    }

    @Override
    @Transactional
    public GroupResponse updateResearchGroup(Long groupId, CreateGroupRequest request) {
        GroupEntity group = loadGroup(groupId);
        ProjectEntity project = requireProject(group);
        User currentUser = getCurrentUser();
        projectAccessService.assertCanManage(currentUser, project);
        validateProjectGroupMembers(request, project);

        User leader = loadUser(request.getLeaderStudentId());
        Set<Long> requestedMemberIds = new LinkedHashSet<>(request.getMemberIds());
        Map<Long, GroupMemberEntity> existingMembers = group.getMembers().stream()
                .collect(Collectors.toMap(member -> member.getUser().getId(), Function.identity()));

        for (GroupMemberEntity existingMember : group.getMembers()) {
            if (!requestedMemberIds.contains(existingMember.getUser().getId())) {
                existingMember.setActive(false);
            }
        }

        for (Long memberId : requestedMemberIds) {
            GroupMemberEntity member = existingMembers.get(memberId);
            if (member == null) {
                member = GroupMemberEntity.builder()
                        .group(group)
                        .user(loadUser(memberId))
                        .joinedAt(Instant.now())
                        .build();
                group.getMembers().add(member);
            }
            member.setActive(true);
            member.setDeleted(false);
            member.setRole(memberId.equals(request.getLeaderStudentId()) ? GroupRole.LEADER : GroupRole.MEMBER);
        }

        group.setName(request.getName());
        group.setObjective(request.getObjective());
        group.setPlan(request.getPlan());
        group.setStatus(request.getStatus() != null ? request.getStatus() : GroupStatus.ACTIVE);
        group.setLeader(leader);

        groupMemberRepository.saveAll(group.getMembers());
        GroupEntity saved = groupRepository.save(group);
        audit(currentUser, AuditAction.UPDATE_RESEARCH_GROUP, saved,
                displayName(currentUser) + " đã cập nhật nhóm nghiên cứu " + saved.getName() + ".");
        return GroupMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public GroupResponse replaceLeader(Long groupId, Long newLeaderUserId) {
        User currentUser = getCurrentUser();
        GroupEntity group = loadGroup(groupId);
        ProjectEntity project = requireProject(group);
        projectAccessService.assertCanManage(currentUser, project);

        User newLeader = loadUser(newLeaderUserId);
        if (group.getLeader() != null && group.getLeader().getId().equals(newLeader.getId())) {
            throw new IllegalArgumentException("The user is already the leader of this group");
        }
        assertProjectMember(newLeader, project);

        for (GroupMemberEntity member : group.getMembers()) {
            if (isActive(member) && member.getRole() == GroupRole.LEADER) {
                member.setRole(GroupRole.MEMBER);
            }
        }
        takeGroupSeat(group, newLeader, GroupRole.LEADER);
        group.setLeader(newLeader);

        groupMemberRepository.saveAll(group.getMembers());
        GroupEntity saved = groupRepository.save(group);
        audit(currentUser, AuditAction.UPDATE_RESEARCH_GROUP, saved,
                displayName(currentUser) + " đã đổi trưởng nhóm " + saved.getName() + " sang "
                        + displayName(newLeader) + ".");
        return GroupMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public GroupResponse removeMember(Long groupId, Long userId, Long successorUserId) {
        User currentUser = getCurrentUser();
        GroupEntity group = loadGroup(groupId);
        ProjectEntity project = requireProject(group);
        projectAccessService.assertCanManage(currentUser, project);

        if (successorUserId == null || successorUserId.equals(userId)) {
            throw new IllegalArgumentException("A different successor is required when removing a member");
        }
        GroupMemberEntity removed = group.getMembers().stream()
                .filter(member -> isActive(member) && member.getUser().getId().equals(userId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Group member", userId));
        User successor = loadUser(successorUserId);
        assertProjectMember(successor, project);

        GroupRole inheritedRole = removed.getRole();
        removed.setActive(false);
        takeGroupSeat(group, successor, inheritedRole);
        if (inheritedRole == GroupRole.LEADER) {
            group.setLeader(successor);
        }
        groupMemberRepository.saveAll(group.getMembers());
        GroupEntity saved = groupRepository.save(group);
        taskRepository.reassignOpenTasks(groupId, userId, successorUserId);

        audit(currentUser, AuditAction.UPDATE_RESEARCH_GROUP, saved,
                displayName(currentUser) + " đã gỡ " + displayName(removed.getUser()) + " khỏi nhóm "
                        + saved.getName() + ", người kế thừa: " + displayName(successor) + ".");
        return GroupMapper.toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<GroupResponse> getByLab(Long labId) {
        assertAlelaNetwork(labId);
        User currentUser = getCurrentUser();
        return groupRepository.findByLabIdAndDeletedFalseAndActiveTrue(labId).stream()
                .filter(group -> group.getProject() != null && projectAccessService.canView(currentUser, group.getProject()))
                .map(group -> GroupMapper.toResponse(
                        group,
                        projectRepository.countByGroupIdAndDeletedFalseAndActiveTrue(group.getId())
                ))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<GroupResponse> getByTopic(Long topicId) {
        ResearchTopicEntity topic = topicRepository.findByIdAndDeletedFalseAndActiveTrue(topicId)
                .orElseThrow(() -> new ResourceNotFoundException("Research topic", topicId));
        User currentUser = getCurrentUser();

        return groupRepository.findByTopicIdAndDeletedFalseAndActiveTrue(topic.getId()).stream()
                .filter(group -> group.getProject() != null && projectAccessService.canView(currentUser, group.getProject()))
                .map(group -> GroupMapper.toResponse(
                        group,
                        projectRepository.countByGroupIdAndDeletedFalseAndActiveTrue(group.getId())
                ))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<GroupResponse> getByProject(Long projectId) {
        ProjectEntity project = loadProject(projectId);
        User currentUser = getCurrentUser();
        projectAccessService.assertCanView(currentUser, project);

        boolean seesAllGroups = projectAccessService.canManage(currentUser, project)
                || systemAccessService.isAdmin(currentUser);
        return groupRepository.findByProjectIdAndDeletedFalseAndActiveTrue(projectId).stream()
                .filter(group -> seesAllGroups || isMemberOfGroup(group, currentUser))
                .map(group -> GroupMapper.toResponse(
                        group,
                        projectRepository.countByGroupIdAndDeletedFalseAndActiveTrue(group.getId())
                ))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<GroupResponse> getMyGroupsByLab(Long labId) {
        assertAlelaNetwork(labId);
        User currentUser = getCurrentUser();

        return groupMemberRepository
                .findByUserIdAndGroupLabIdAndActiveTrueAndDeletedFalseAndGroupActiveTrueAndGroupDeletedFalse(
                        currentUser.getId(),
                        labId
                )
                .stream()
                .map(GroupMemberEntity::getGroup)
                .map(group -> GroupMapper.toResponse(
                        group,
                        projectRepository.countByGroupIdAndDeletedFalseAndActiveTrue(group.getId()),
                        currentUser.getId()
                ))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public GroupResponse getDetail(Long groupId) {
        GroupEntity group = loadGroup(groupId);
        User currentUser = getCurrentUser();
        assertCanAccessGroup(currentUser, group);

        return GroupMapper.toResponse(
                group,
                projectRepository.countByGroupIdAndDeletedFalseAndActiveTrue(group.getId()),
                currentUser.getId()
        );
    }

    @Override
    @Transactional(readOnly = true)
    public List<GroupMemberResponse> getMembers(Long groupId) {
        GroupEntity group = loadGroup(groupId);
        assertCanAccessGroup(getCurrentUser(), group);

        if (group.getMembers() == null || group.getMembers().isEmpty()) {
            return List.of();
        }

        return group.getMembers().stream()
                .filter(this::isActive)
                .map(GroupMapper::toMemberResponse)
                .toList();
    }

    private void assertCanAccessGroup(User currentUser, GroupEntity group) {
        if (isMemberOfGroup(group, currentUser)) {
            return;
        }
        ProjectEntity project = group.getProject();
        if (project != null && (projectAccessService.canManage(currentUser, project)
                || systemAccessService.isAdmin(currentUser))) {
            return;
        }
        throw new AccessDeniedException("Cannot access research group detail");
    }

    private boolean isMemberOfGroup(GroupEntity group, User user) {
        return groupMemberRepository.existsByGroupIdAndUserIdAndActiveTrueAndDeletedFalse(group.getId(), user.getId());
    }

    /** Gives the user an active seat with the role, re-using an old row of the same group when there is one. */
    private void takeGroupSeat(GroupEntity group, User user, GroupRole role) {
        GroupMemberEntity seat = group.getMembers().stream()
                .filter(member -> member.getUser().getId().equals(user.getId()))
                .findFirst()
                .orElseGet(() -> {
                    GroupMemberEntity created = GroupMemberEntity.builder()
                            .group(group)
                            .user(user)
                            .joinedAt(Instant.now())
                            .build();
                    group.getMembers().add(created);
                    return created;
                });
        seat.setActive(true);
        seat.setDeleted(false);
        seat.setRole(role);
    }

    private void validateProjectGroupMembers(CreateGroupRequest request, ProjectEntity project) {
        if (request.getLeaderStudentId() == null) {
            throw new IllegalArgumentException("Leader student ID is required");
        }
        if (request.getMemberIds() == null || request.getMemberIds().isEmpty()) {
            throw new IllegalArgumentException("At least one group member is required");
        }

        Set<Long> memberIds = new LinkedHashSet<>(request.getMemberIds());
        if (!memberIds.contains(request.getLeaderStudentId())) {
            throw new IllegalArgumentException("Leader student must be included in member IDs");
        }
        for (Long memberId : memberIds) {
            assertProjectMember(loadUser(memberId), project);
        }
    }

    private void assertProjectMember(User user, ProjectEntity project) {
        if (!projectAccessService.isMember(user, project)) {
            throw new AccessDeniedException("Only members of this project can be added to its groups");
        }
    }

    private void assertProjectApproved(ProjectEntity project) {
        if (project.getApprovedAt() == null) {
            throw new IllegalStateException("The project must be approved before groups can be created");
        }
    }

    private ProjectEntity requireProject(GroupEntity group) {
        if (group.getProject() == null) {
            throw new AccessDeniedException("Research group is not assigned to a project");
        }
        return group.getProject();
    }

    private void assertAlelaNetwork(Long labId) {
        if (!labContextService.getAlelaNetwork().getId().equals(labId)) {
            throw new ResourceNotFoundException("Laboratory", labId);
        }
    }

    private boolean isActive(GroupMemberEntity member) {
        return !Boolean.FALSE.equals(member.getActive()) && !Boolean.TRUE.equals(member.getDeleted());
    }

    private GroupEntity loadGroup(Long groupId) {
        return groupRepository.findByIdAndDeletedFalseAndActiveTrue(groupId)
                .orElseThrow(() -> new ResourceNotFoundException("Research group", groupId));
    }

    private ProjectEntity loadProject(Long projectId) {
        return projectRepository.findByIdAndDeletedFalseAndActiveTrue(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", projectId));
    }

    private User loadUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
    }

    private void audit(User actor, AuditAction action, GroupEntity group, String description) {
        auditLogService.log(actor, action, AuditModule.RESEARCH, "RESEARCH_GROUP", group.getId(), description);
    }

    private User getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Authentication is required");
        }
        return userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new ResourceNotFoundException("User", "username", authentication.getName()));
    }

    private String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank()
                ? user.getUsername()
                : user.getFullName();
    }
}
