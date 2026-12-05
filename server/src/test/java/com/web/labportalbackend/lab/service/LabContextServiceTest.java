package com.web.labportalbackend.lab.service;

import com.web.labportalbackend.common.enums.LabStatus;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class LabContextServiceTest {

    @Autowired
    private LabContextService labContextService;
    @Autowired
    private LaboratoryRepository laboratoryRepository;

    @Test
    void getAlelaNetwork_failsWhenNoLaboratoryExists() {
        laboratoryRepository.deleteAll();
        laboratoryRepository.flush();

        assertThrows(IllegalStateException.class, () -> labContextService.getAlelaNetwork());
    }

    @Test
    void getAlelaNetwork_returnsTheLowestIdLaboratoryThatIsNotDeleted() {
        laboratoryRepository.deleteAll();
        laboratoryRepository.flush();
        Laboratory deleted = save("Deleted Lab");
        deleted.setDeleted(true);
        laboratoryRepository.saveAndFlush(deleted);
        Laboratory alela = save("ALELA Network");
        save("Another Lab");

        assertEquals(alela.getId(), labContextService.getAlelaNetwork().getId());
    }

    private Laboratory save(String name) {
        Laboratory lab = new Laboratory();
        lab.setLabName(name);
        lab.setLocation("Campus");
        lab.setCapacity(10);
        lab.setStatus(LabStatus.AVAILABLE);
        return laboratoryRepository.saveAndFlush(lab);
    }
}
