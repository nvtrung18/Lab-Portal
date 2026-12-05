package com.web.labportalbackend.lab.service;

import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The system has exactly one laboratory, "ALELA Network" (see V75_1__single_lab_alela_network.sql).
 * Services that used to take a lab from the client or from the lab manager take it from here instead.
 */
@Service
@RequiredArgsConstructor
public class LabContextService {

    private final LaboratoryRepository laboratoryRepository;

    @Transactional(readOnly = true)
    public Laboratory getAlelaNetwork() {
        return laboratoryRepository.findFirstByDeletedFalseOrderByIdAsc()
                .orElseThrow(() -> new IllegalStateException("PTN ALELA Network chưa được khởi tạo."));
    }
}
