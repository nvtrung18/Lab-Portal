package com.web.labportalbackend.auth;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Which endpoint families each hierarchy role may reach, without exercising the business operations. */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class RootAccessPolicyTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    @WithMockUser(roles = {"ADMIN"})
    void admin_cannotUseRootEndpoints() throws Exception {
        mockMvc.perform(post("/root/admins").contentType(MediaType.APPLICATION_JSON).content("{\"userId\":1}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/root/users")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = {"ADMIN", "LAB_HEAD"})
    void labHead_cannotUseRootEndpoints() throws Exception {
        mockMvc.perform(put("/root/lab-head").contentType(MediaType.APPLICATION_JSON).content("{\"userId\":1}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = {"ROOT"})
    void root_cannotUseAdminOrLabHeadEndpoints() throws Exception {
        mockMvc.perform(get("/admin/users")).andExpect(status().isForbidden());
        mockMvc.perform(put("/lab-head/project-approver").contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":1}")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = {"ROOT"})
    void root_isNotAdmittedToOrdinaryPortalEndpoints() throws Exception {
        mockMvc.perform(get("/notifications")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = {"ROOT"})
    void root_canReachRootEndpointsAndValidationRuns() throws Exception {
        mockMvc.perform(post("/root/admins").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(roles = {"ADMIN"})
    void admin_withoutLabHeadRole_cannotAssignProjectApprover() throws Exception {
        mockMvc.perform(put("/lab-head/project-approver").contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":1}")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = {"ADMIN", "LAB_HEAD"})
    void labHead_canReachProjectApproverEndpointAndValidationRuns() throws Exception {
        mockMvc.perform(put("/lab-head/project-approver").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
    }
}
