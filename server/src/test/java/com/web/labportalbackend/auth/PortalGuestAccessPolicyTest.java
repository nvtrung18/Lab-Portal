package com.web.labportalbackend.auth;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A guest (a user who belongs to no approved project) reaches only the allow-list of SecurityConfig. */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class PortalGuestAccessPolicyTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    @WithMockUser(username = "nobody_in_db", roles = {"STUDENT"})
    void aGuestCanBrowseTheProjectCatalog() throws Exception {
        int httpStatus = mockMvc.perform(get("/research-projects/catalog")).andReturn().getResponse().getStatus();

        // Past the portal gate: the catalog then looks the mock user up in the database and answers 404 for it.
        assertNotEquals(403, httpStatus);
    }

    @Test
    @WithMockUser(username = "nobody_in_db", roles = {"STUDENT"})
    void aGuestIsKeptOutOfProjectWorkAndFacilities() throws Exception {
        mockMvc.perform(get("/research-projects")).andExpect(status().isForbidden());
        mockMvc.perform(get("/research/task-proposals")).andExpect(status().isForbidden());
        mockMvc.perform(get("/slots/1")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "nobody_in_db", roles = {"STUDENT"})
    void aGuestMayReachNotificationsWithoutBeingRejectedByThePortalGate() throws Exception {
        var response = mockMvc.perform(get("/notifications")).andReturn().getResponse();

        // The request got past the portal gate: any 403 here is the controller saying the mock user is not in the DB.
        assertTrue(response.getStatus() != 403 || response.getContentAsString().contains("Authenticated user was not found"));
    }

    @Test
    @WithMockUser(username = "nobody_in_db", roles = {"PROJECT_LEAD"})
    void aProjectLeadPassesThePortalGate() throws Exception {
        assertNotEquals(403, mockMvc.perform(get("/research-projects/catalog")).andReturn().getResponse().getStatus());
        int httpStatus = mockMvc.perform(get("/research-projects")).andReturn().getResponse().getStatus();

        assertNotEquals(403, httpStatus);
    }
}
