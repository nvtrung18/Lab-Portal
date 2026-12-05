package com.web.labportalbackend.admin.systemconfig.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.admin.systemconfig.entity.SystemConfigEntity;
import com.web.labportalbackend.admin.systemconfig.dto.SystemConfigRequest;
import com.web.labportalbackend.admin.systemconfig.repository.SystemConfigRepository;
import com.web.labportalbackend.admin.systemconfig.service.impl.SystemConfigServiceImpl;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SystemConfigServiceImplTest {

    @Mock SystemConfigRepository systemConfigRepository;
    @Mock UserRepository userRepository;
    @Mock AuditLogService auditLogService;

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void malformedPersistedConfigUsesSecureApprovedReportDefault() {
        SystemConfigEntity entity = new SystemConfigEntity();
        entity.setConfigKey("GLOBAL_SYSTEM_CONFIG");
        entity.setConfigValueJson("{malformed");
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.of(entity));
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, new ObjectMapper(), auditLogService);

        var config = service.getConfig();

        assertTrue(config.research().requireApprovedReportBeforeTaskDone());
    }

    @Test
    void absentPersistedConfigUsesSecureApprovedReportDefault() {
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.empty());
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, new ObjectMapper(), auditLogService);

        var config = service.getConfig();

        assertTrue(config.research().requireApprovedReportBeforeTaskDone());
    }

    @Test
    void nullOrIncompletePersistedConfigUsesSecureApprovedReportDefault() {
        SystemConfigEntity entity = new SystemConfigEntity();
        entity.setConfigKey("GLOBAL_SYSTEM_CONFIG");
        entity.setConfigValueJson("null");
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.of(entity));
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, new ObjectMapper(), auditLogService);

        var config = service.getConfig();

        assertTrue(config.research().requireApprovedReportBeforeTaskDone());
    }

    @Test
    void persistedConfigWithMissingOrNullResearchSectionUsesSecureDefault() {
        SystemConfigEntity entity = new SystemConfigEntity();
        entity.setConfigKey("GLOBAL_SYSTEM_CONFIG");
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.of(entity));
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, new ObjectMapper(), auditLogService);

        for (String malformedShape : new String[]{"{}", "{\"research\":null}"}) {
            entity.setConfigValueJson(malformedShape);

            var config = service.getConfig();

            assertTrue(config.research().requireApprovedReportBeforeTaskDone(), malformedShape);
        }
    }

    @Test
    void statusAuthorizationReadUsesDedicatedLockingRepositoryAndFailsClosedForUnusableJson() {
        SystemConfigEntity entity = new SystemConfigEntity();
        entity.setConfigKey("GLOBAL_SYSTEM_CONFIG");
        when(systemConfigRepository
                .findByConfigKeyForStatusAuthorization("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.of(entity));
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, new ObjectMapper(), auditLogService);

        for (String unusableJson :
                new String[]{null, "{malformed", "null", "{}", "{\"research\":null}"}) {
            entity.setConfigValueJson(unusableJson);

            var config = service.getConfigForStatusAuthorization();

            assertTrue(
                    config.research().requireApprovedReportBeforeTaskDone(),
                    String.valueOf(unusableJson));
        }
        verify(systemConfigRepository, times(5))
                .findByConfigKeyForStatusAuthorization("GLOBAL_SYSTEM_CONFIG");
        verify(systemConfigRepository, never())
                .findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG");
    }

    @Test
    void legacyPersistedConfigKeepsExistingSectionsAndAddsOperationalDefaults() {
        SystemConfigEntity entity = new SystemConfigEntity();
        entity.setConfigKey("GLOBAL_SYSTEM_CONFIG");
        entity.setConfigValueJson("""
                {"account":{"requireEmailVerification":true,"defaultRegisterRole":"STUDENT","maxLoginAttempts":7},
                 "lab":{"oneManagerOneLab":true,"hideInactiveLabsFromStudent":true,"disableApplyForInactiveLab":true,"disableBookingForInactiveLab":true},
                 "booking":{"checkinWindowMinutes":15,"cancelBeforeMinutes":30,"hidePastSlots":true,"hideCancelledSlots":true},
                 "upload":{"reportMaxSizeMb":10,"productMaxSizeMb":50,"reportAllowedTypes":["pdf"],"productAllowedTypes":["zip"]},
                 "research":{"evaluationMaxScore":10,"requireApprovedReportBeforeTaskDone":true,"requireLeaderReviewBeforeManagerReview":true,"allowMemberPersonalProductUpload":true}}
                """);
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.of(entity));
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, new ObjectMapper(), auditLogService);

        var config = service.getConfig();

        assertEquals(7, config.account().maxLoginAttempts());
        assertEquals(100, config.notification().maxPageSize());
        assertEquals(365, config.retention().auditLogDays());
    }

    @Test
    void rejectsUnknownSecretEditInsteadOfSilentlyPersistingIt() throws Exception {
        ObjectMapper objectMapper = new ObjectMapper();
        SystemConfigRequest request = objectMapper.readValue(
                validRequestJson().replace("\"maxContextTokens\":8192",
                        "\"maxContextTokens\":8192,\"apiSecret\":\"must-not-persist\""),
                SystemConfigRequest.class);
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, objectMapper, auditLogService);

        assertThrows(IllegalArgumentException.class, () -> service.updateConfig(request));
        verify(systemConfigRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void rejectsInvalidThresholdQuotaAndRetentionValues() throws Exception {
        ObjectMapper objectMapper = new ObjectMapper();
        String invalid = validRequestJson()
                .replace("\"maxRequestsPerDay\":100", "\"maxRequestsPerDay\":0")
                .replace("\"confidenceThreshold\":0.8", "\"confidenceThreshold\":1.2")
                .replace("\"notificationDays\":90", "\"notificationDays\":0");
        SystemConfigRequest request = objectMapper.readValue(invalid, SystemConfigRequest.class);
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, objectMapper, auditLogService);

        assertThrows(IllegalArgumentException.class, () -> service.updateConfig(request));
        verify(systemConfigRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void persistedConfigWithoutCustomPoliciesKeepsAdminValuesAndReturnsEmptyList() {
        SystemConfigEntity entity = new SystemConfigEntity();
        entity.setConfigKey("GLOBAL_SYSTEM_CONFIG");
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.of(entity));
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, new ObjectMapper(), auditLogService);

        // Bản lưu cũ (thiếu trường) và bản có "customPolicies": null đều phải giữ nguyên các giá trị admin đã chỉnh.
        for (String json : new String[]{
                validRequestJson().replace("\"maxLoginAttempts\":5", "\"maxLoginAttempts\":9"),
                withCustomPolicies("null").replace("\"maxLoginAttempts\":5", "\"maxLoginAttempts\":9")}) {
            entity.setConfigValueJson(json);

            var config = service.getConfig();

            assertEquals(9, config.account().maxLoginAttempts(), json);
            assertTrue(config.customPolicies().isEmpty(), json);
        }
    }

    @Test
    void savesCustomPoliciesAndReadsThemBackWithoutTouchingOtherSettings() throws Exception {
        ObjectMapper objectMapper = new ObjectMapper();
        SystemConfigRequest request = objectMapper.readValue(withCustomPolicies("""
                [{"id":"p-1","section":"booking","name":" Giới hạn mới ","valueType":"number","value":" 12.5 ","unit":"giờ","description":"Mô tả"},
                 {"id":"p-2","section":"ai","name":"Bật thử","valueType":"BOOLEAN","value":"TRUE"},
                 {"id":"p-3","section":"qrFallback","name":"Ghi chú","valueType":"TEXT","value":""}]
                """), SystemConfigRequest.class);
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, objectMapper, auditLogService);
        asAdmin();
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.empty());

        service.updateConfig(request);

        ArgumentCaptor<SystemConfigEntity> saved = ArgumentCaptor.forClass(SystemConfigEntity.class);
        verify(systemConfigRepository).save(saved.capture());
        when(systemConfigRepository.findByConfigKeyAndDeletedFalse("GLOBAL_SYSTEM_CONFIG"))
                .thenReturn(Optional.of(saved.getValue()));
        var config = service.getConfig();

        assertEquals(3, config.customPolicies().size());
        var first = config.customPolicies().get(0);
        assertEquals("Giới hạn mới", first.name());
        assertEquals("NUMBER", first.valueType());
        assertEquals("12.5", first.value());
        assertEquals("giờ", first.unit());
        assertEquals("true", config.customPolicies().get(1).value());
        assertEquals("", config.customPolicies().get(2).value());
        assertEquals(10, config.booking().checkinWindowMinutes());
        assertEquals(100, config.ai().maxRequestsPerDay());
    }

    @Test
    void rejectsInvalidCustomPolicies() throws Exception {
        ObjectMapper objectMapper = new ObjectMapper();
        SystemConfigServiceImpl service = new SystemConfigServiceImpl(
                systemConfigRepository, userRepository, objectMapper, auditLogService);
        String tooMany = "[" + String.join(",", java.util.Collections.nCopies(51, """
                {"id":"x","section":"lab","name":"n","valueType":"TEXT","value":"v"}""")) + "]";
        String[] invalidLists = {
                "[{\"id\":\"a\",\"section\":\"unknown\",\"name\":\"n\",\"valueType\":\"TEXT\",\"value\":\"v\"}]",
                "[{\"id\":\"a\",\"section\":\"lab\",\"name\":\"  \",\"valueType\":\"TEXT\",\"value\":\"v\"}]",
                "[{\"id\":\"a\",\"section\":\"lab\",\"name\":\"n\",\"valueType\":\"NUMBER\",\"value\":\"abc\"}]",
                "[{\"id\":\"a\",\"section\":\"lab\",\"name\":\"n\",\"valueType\":\"NUMBER\",\"value\":\"\"}]",
                "[{\"id\":\"a\",\"section\":\"lab\",\"name\":\"n\",\"valueType\":\"BOOLEAN\",\"value\":\"yes\"}]",
                "[{\"id\":\"a\",\"section\":\"lab\",\"name\":\"n\",\"valueType\":\"DATE\",\"value\":\"v\"}]",
                "[{\"id\":\"bad id!\",\"section\":\"lab\",\"name\":\"n\",\"valueType\":\"TEXT\",\"value\":\"v\"}]",
                "[{\"id\":\"a\",\"section\":\"lab\",\"name\":\"n\",\"valueType\":\"TEXT\",\"value\":\"v\"},"
                        + "{\"id\":\"a\",\"section\":\"ai\",\"name\":\"m\",\"valueType\":\"TEXT\",\"value\":\"v\"}]",
                "[{\"id\":\"a\",\"section\":\"lab\",\"name\":\"n\",\"valueType\":\"TEXT\",\"value\":\"v\",\"secret\":\"x\"}]",
                tooMany};

        for (String list : invalidLists) {
            SystemConfigRequest request = objectMapper.readValue(withCustomPolicies(list), SystemConfigRequest.class);
            assertThrows(IllegalArgumentException.class, () -> service.updateConfig(request), list);
        }
        verify(systemConfigRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    private void asAdmin() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("admin", null));
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(new User()));
    }

    private String withCustomPolicies(String arrayJson) {
        return validRequestJson().replaceFirst("\\}\\s*$", ",\"customPolicies\":" + arrayJson.trim() + "}");
    }

    private String validRequestJson() {
        return """
                {"account":{"requireEmailVerification":true,"defaultRegisterRole":"STUDENT","maxLoginAttempts":5},
                 "lab":{"oneManagerOneLab":true,"hideInactiveLabsFromStudent":true,"disableApplyForInactiveLab":true,"disableBookingForInactiveLab":true},
                 "booking":{"checkinWindowMinutes":10,"cancelBeforeMinutes":30,"hidePastSlots":true,"hideCancelledSlots":true},
                 "upload":{"reportMaxSizeMb":10,"productMaxSizeMb":50,"reportAllowedTypes":["pdf"],"productAllowedTypes":["zip"]},
                 "research":{"evaluationMaxScore":10,"requireApprovedReportBeforeTaskDone":true,"requireLeaderReviewBeforeManagerReview":true,"allowMemberPersonalProductUpload":true},
                 "ai":{"enabled":true,"maxRequestsPerDay":100,"maxContextTokens":8192},
                 "face":{"enabled":true,"confidenceThreshold":0.8,"livenessThreshold":0.8},
                 "qrFallback":{"enabled":true,"tokenTtlSeconds":300},
                 "notification":{"enabled":true,"maxPageSize":100},
                 "retention":{"notificationDays":90,"aiUsageLogDays":180,"faceCheckinLogDays":180,"auditLogDays":365},
                 "operational":{"maxPageSize":100,"includeFailureReasonCodes":true}}
                """;
    }
}
